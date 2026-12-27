using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Karachi.Core
{
    [Serializable]
    public class GraphicsScalabilitySettings
    {
        public ShadowPreset shadows = ShadowPreset.Low;
        public ViewDistancePreset viewDistance = ViewDistancePreset.Medium;
        public bool antiAliasing = false;
        public bool postProcessing = false;
        public EffectsPreset effects = EffectsPreset.Medium;
        public float resolutionScale = 0.85f;
        public int targetFps = 60;

        public GraphicsScalabilitySettings Clone() => new GraphicsScalabilitySettings
        {
            shadows = shadows,
            viewDistance = viewDistance,
            antiAliasing = antiAliasing,
            postProcessing = postProcessing,
            effects = effects,
            resolutionScale = resolutionScale,
            targetFps = targetFps
        };

        public static GraphicsScalabilitySettings FromPreset(GraphicsQuality quality) => quality switch
        {
            GraphicsQuality.Low => new GraphicsScalabilitySettings
            {
                shadows = ShadowPreset.Off,
                viewDistance = ViewDistancePreset.Near,
                antiAliasing = false,
                postProcessing = false,
                effects = EffectsPreset.Low,
                resolutionScale = 0.65f,
                targetFps = 30
            },
            GraphicsQuality.Medium => new GraphicsScalabilitySettings
            {
                shadows = ShadowPreset.Low,
                viewDistance = ViewDistancePreset.Medium,
                antiAliasing = false,
                postProcessing = false,
                effects = EffectsPreset.Medium,
                resolutionScale = 0.85f,
                targetFps = 60
            },
            GraphicsQuality.High => new GraphicsScalabilitySettings
            {
                shadows = ShadowPreset.Medium,
                viewDistance = ViewDistancePreset.Far,
                antiAliasing = true,
                postProcessing = true,
                effects = EffectsPreset.High,
                resolutionScale = 1.0f,
                targetFps = 60
            },
            GraphicsQuality.Ultra => new GraphicsScalabilitySettings
            {
                shadows = ShadowPreset.High,
                viewDistance = ViewDistancePreset.Ultra,
                antiAliasing = true,
                postProcessing = true,
                effects = EffectsPreset.High,
                resolutionScale = 1.0f,
                targetFps = 0
            },
            _ => FromPreset(GraphicsQuality.Medium)
        };
    }

    public static class ScalabilityManager
    {
        public static float GetViewDistanceMeters(ViewDistancePreset preset) => preset switch
        {
            ViewDistancePreset.Near => 350f,
            ViewDistancePreset.Medium => 650f,
            ViewDistancePreset.Far => 1100f,
            ViewDistancePreset.Ultra => 1800f,
            _ => 650f
        };

        public static float GetShadowDistanceMeters(ShadowPreset preset) => preset switch
        {
            ShadowPreset.Off => 0f,
            ShadowPreset.Low => 45f,
            ShadowPreset.Medium => 85f,
            ShadowPreset.High => 140f,
            _ => 45f
        };

        public static int GetUnityQualityIndex(GraphicsQuality quality)
        {
            string qualityName = quality switch
            {
                GraphicsQuality.Low => "Low",
                GraphicsQuality.Medium => "Medium",
                GraphicsQuality.High => "High",
                GraphicsQuality.Ultra => "Ultra",
                _ => "Medium"
            };
            return Array.IndexOf(QualitySettings.names, qualityName);
        }

        public static void ApplyToUnity(GraphicsQuality quality, GraphicsScalabilitySettings settings, Camera mainCamera = null)
        {
            var s = settings ?? GraphicsScalabilitySettings.FromPreset(quality);
            int qualityIndex = GetUnityQualityIndex(quality);
            if (qualityIndex < 0)
                qualityIndex = Mathf.Clamp((int)quality, 0, Mathf.Max(0, QualitySettings.names.Length - 1));

            QualitySettings.SetQualityLevel(qualityIndex, true);
            QualitySettings.shadowDistance = GetShadowDistanceMeters(s.shadows) * GeoProjection.WorldGeoScale;
            QualitySettings.shadows = s.shadows == ShadowPreset.Off
                ? UnityEngine.ShadowQuality.Disable
                : UnityEngine.ShadowQuality.All;
            QualitySettings.shadowResolution = s.shadows switch
            {
                ShadowPreset.Off => UnityEngine.ShadowResolution.Low,
                ShadowPreset.Low => UnityEngine.ShadowResolution.Low,
                ShadowPreset.Medium => UnityEngine.ShadowResolution.Medium,
                ShadowPreset.High => UnityEngine.ShadowResolution.High,
                _ => UnityEngine.ShadowResolution.Low
            };
            QualitySettings.shadowCascades = s.shadows == ShadowPreset.High ? 2 : 1;
            QualitySettings.antiAliasing = s.antiAliasing ? 2 : 0;
            QualitySettings.softParticles = s.effects != EffectsPreset.Low;
            QualitySettings.particleRaycastBudget = s.effects switch
            {
                EffectsPreset.Low => 16,
                EffectsPreset.Medium => 64,
                EffectsPreset.High => 256,
                _ => 64
            };
            QualitySettings.lodBias = s.viewDistance switch
            {
                ViewDistancePreset.Near => 0.55f,
                ViewDistancePreset.Medium => 0.8f,
                ViewDistancePreset.Far => 1.0f,
                ViewDistancePreset.Ultra => 1.5f,
                _ => 0.8f
            };
            int targetFrameRate = s.targetFps > 0 ? s.targetFps : -1;
            if (Application.isMobilePlatform && targetFrameRate > 30)
                targetFrameRate = 30;
            Application.targetFrameRate = targetFrameRate;
            QualitySettings.vSyncCount = 0;

            float resolutionScale = Mathf.Clamp(s.resolutionScale, 0.55f, 1f);
            UniversalRenderPipelineAsset urpAsset =
                GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;

            if (urpAsset != null)
            {
                // URP renderScale owns the resolution budget. Do not multiply it by
                // ScalableBufferManager a second time.
                urpAsset.renderScale = resolutionScale;
                urpAsset.shadowDistance = GetShadowDistanceMeters(s.shadows) * GeoProjection.WorldGeoScale;
                urpAsset.shadowCascadeCount = s.shadows == ShadowPreset.High ? 2 : 1;
                urpAsset.msaaSampleCount = !s.antiAliasing ? 1 : quality == GraphicsQuality.Ultra ? 4 : 2;
                ScalableBufferManager.ResizeBuffers(1f, 1f);
            }
            else
            {
                // Preserve the Built-in Render Pipeline fallback.
                ScalableBufferManager.ResizeBuffers(resolutionScale, resolutionScale);
            }

            if (mainCamera != null)
            {
                mainCamera.allowDynamicResolution = urpAsset == null && resolutionScale < 0.999f;
                mainCamera.farClipPlane =
                    GetViewDistanceMeters(s.viewDistance) * GeoProjection.WorldGeoScale + 100f;
            }
        }
    }

    [Serializable]
    public class VehicleColorEntry
    {
        public string vehicleKey;
        public string hexColor;
    }

    [Serializable]
    public class SaveData
    {
        public const int CurrentVersion = 5;

        public int version = CurrentVersion;
        public int money = 3500;
        public List<string> unlockedVehicles = new List<string> { "khyber_800", "three_wheel_rickshaw", "harbour_speedboat" };
        public string selectedVehicle = "khyber_800";
        public List<VehicleColorEntry> vehicleColors = new List<VehicleColorEntry>();
        public bool muted = false;
        [Range(0f, 1f)] public float masterVolume = 1f;
        public bool autoCycle = true;
        public TimePreset timePreset = TimePreset.Golden;
        public WeatherMode weather = WeatherMode.Clear;
        public GraphicsQuality graphicsQuality = GraphicsQuality.Medium;
        public GraphicsScalabilitySettings graphicsSettings = GraphicsScalabilitySettings.FromPreset(GraphicsQuality.Medium);
        public MobileSteerMode mobileSteerMode = MobileSteerMode.Buttons;
        public float mouseSensitivity = 1.0f;
        public bool invertMouseY = false;
        public int highestWantedSurvived = 0;
        public RadioStationId radioStation = RadioStationId.Synthwave;

        public void Sanitize()
        {
            version = CurrentVersion;
            money = Mathf.Max(0, money);
            if (unlockedVehicles == null) unlockedVehicles = new List<string>();

            // Migrate legacy real-brand keys to the project's fictional vehicle names.
            for (int i = 0; i < unlockedVehicles.Count; i++)
            {
                if (KarachiIdExtensions.TryParseVehicleId(unlockedVehicles[i], out VehicleId parsed))
                    unlockedVehicles[i] = parsed.ToKey();
            }
            var uniqueVehicles = new HashSet<string>();
            for (int i = unlockedVehicles.Count - 1; i >= 0; i--)
            {
                string key = unlockedVehicles[i];
                if (string.IsNullOrEmpty(key) || !uniqueVehicles.Add(key))
                    unlockedVehicles.RemoveAt(i);
            }

            EnsureUnlocked("khyber_800");
            EnsureUnlocked("three_wheel_rickshaw");
            EnsureUnlocked("harbour_speedboat");

            selectedVehicle = KarachiIdExtensions.TryParseVehicleId(selectedVehicle, out VehicleId selectedId)
                ? selectedId.ToKey()
                : "khyber_800";

            vehicleColors ??= new List<VehicleColorEntry>();
            for (int i = 0; i < vehicleColors.Count; i++)
            {
                VehicleColorEntry entry = vehicleColors[i];
                if (entry != null && KarachiIdExtensions.TryParseVehicleId(entry.vehicleKey, out VehicleId colorId))
                    entry.vehicleKey = colorId.ToKey();
            }

            graphicsSettings ??= GraphicsScalabilitySettings.FromPreset(graphicsQuality);
            masterVolume = Mathf.Clamp01(masterVolume);
            mouseSensitivity = Mathf.Clamp(mouseSensitivity, 0.4f, 2.2f);
            highestWantedSurvived = Mathf.Clamp(highestWantedSurvived, 0, 5);
        }

        private void EnsureUnlocked(string key)
        {
            if (!unlockedVehicles.Contains(key)) unlockedVehicles.Add(key);
        }

        public string GetVehicleColorHex(VehicleId id, string fallbackHex)
        {
            var k = id.ToKey();
            foreach (var entry in vehicleColors)
            {
                if (entry.vehicleKey == k && !string.IsNullOrEmpty(entry.hexColor)) return entry.hexColor;
            }
            return fallbackHex;
        }

        public void SetVehicleColorHex(VehicleId id, string hex)
        {
            var k = id.ToKey();
            for (int i = 0; i < vehicleColors.Count; i++)
            {
                if (vehicleColors[i].vehicleKey == k)
                {
                    vehicleColors[i].hexColor = hex;
                    return;
                }
            }
            vehicleColors.Add(new VehicleColorEntry { vehicleKey = k, hexColor = hex });
        }


    }

    public static class SaveSystem
    {
        private const string FileName = "karachi_save_v2.json";
        public static string SavePath => Path.Combine(Application.persistentDataPath, FileName);

        public static SaveData Load()
        {
            try
            {
                if (!File.Exists(SavePath))
                {
                    var fresh = new SaveData();
                    fresh.graphicsQuality = Application.isMobilePlatform ? GraphicsQuality.Medium : GraphicsQuality.High;
                    fresh.graphicsSettings = GraphicsScalabilitySettings.FromPreset(fresh.graphicsQuality);
                    if (Application.isMobilePlatform)
                    {
                        fresh.graphicsSettings.targetFps = 30;
                        fresh.graphicsSettings.resolutionScale = Mathf.Min(
                            fresh.graphicsSettings.resolutionScale, 0.80f);
                    }
                    fresh.Sanitize();
                    return fresh;
                }
                string json = File.ReadAllText(SavePath);
                var data = JsonUtility.FromJson<SaveData>(json) ?? new SaveData();
                int loadedVersion = data.version;
                if (loadedVersion < 5)
                    data.masterVolume = 1f;
                data.Sanitize();
                return data;
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[SaveSystem] Failed to load save, using defaults: {ex.Message}");
                var fresh = new SaveData();
                fresh.Sanitize();
                return fresh;
            }
        }

        public static void Save(SaveData data)
        {
            if (data == null) return;
            try
            {
                data.Sanitize();
                string tmpPath = SavePath + ".tmp";
                File.WriteAllText(tmpPath, JsonUtility.ToJson(data, true));
                if (File.Exists(SavePath)) File.Delete(SavePath);
                File.Move(tmpPath, SavePath);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[SaveSystem] Failed to persist save: {ex.Message}");
            }
        }

        public static SaveData Clear()
        {
            try
            {
                if (File.Exists(SavePath)) File.Delete(SavePath);
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[SaveSystem] Failed to clear save: {ex.Message}");
            }
            var fresh = new SaveData();
            fresh.Sanitize();
            return fresh;
        }
    }
}
