using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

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

        public static void ApplyToUnity(GraphicsQuality quality, GraphicsScalabilitySettings settings, Camera mainCamera = null)
        {
            var s = settings ?? GraphicsScalabilitySettings.FromPreset(quality);
            QualitySettings.SetQualityLevel(Mathf.Clamp((int)quality, 0, Mathf.Max(0, QualitySettings.names.Length - 1)), true);
            QualitySettings.shadowDistance = GetShadowDistanceMeters(s.shadows);
            QualitySettings.shadows = s.shadows == ShadowPreset.Off ? ShadowQuality.Disable : ShadowQuality.All;
            Application.targetFrameRate = s.targetFps > 0 ? s.targetFps : -1;
            QualitySettings.vSyncCount = s.targetFps == 0 ? 0 : 0;

            if (mainCamera != null)
            {
                mainCamera.farClipPlane = GetViewDistanceMeters(s.viewDistance) + 400f;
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
    public class StringFloatEntry
    {
        public string key;
        public float value;
    }

    [Serializable]
    public class SaveData
    {
        public const int CurrentVersion = 2;

        public int version = CurrentVersion;
        public int money = 3500;
        public List<string> unlockedVehicles = new List<string> { "mehran", "qingqi", "boat" };
        public string selectedVehicle = "mehran";
        public List<VehicleColorEntry> vehicleColors = new List<VehicleColorEntry>();
        public List<string> completedMissions = new List<string>();
        public List<StringFloatEntry> bestTimes = new List<StringFloatEntry>();
        public List<string> pickupsCollected = new List<string>();
        public bool muted = false;
        public bool autoCycle = true;
        public TimePreset timePreset = TimePreset.Golden;
        public WeatherMode weather = WeatherMode.Clear;
        public GraphicsQuality graphicsQuality = GraphicsQuality.Medium;
        public GraphicsScalabilitySettings graphicsSettings = GraphicsScalabilitySettings.FromPreset(GraphicsQuality.Medium);
        public MobileSteerMode mobileSteerMode = MobileSteerMode.Buttons;
        public float mouseSensitivity = 1.0f;
        public bool invertMouseY = false;
        public List<string> stuntJumpsDone = new List<string>();
        public List<StringFloatEntry> speedTrapRecords = new List<StringFloatEntry>();
        public int highestWantedSurvived = 0;
        public int faresCompleted = 0;
        public RadioStationId radioStation = RadioStationId.Synthwave;

        public void Sanitize()
        {
            version = CurrentVersion;
            money = Mathf.Max(0, money);
            if (unlockedVehicles == null) unlockedVehicles = new List<string>();
            EnsureUnlocked("mehran");
            EnsureUnlocked("qingqi");
            EnsureUnlocked("boat");
            if (string.IsNullOrEmpty(selectedVehicle) || !KarachiIdExtensions.TryParseVehicleId(selectedVehicle, out _))
            {
                selectedVehicle = "mehran";
            }
            completedMissions ??= new List<string>();
            bestTimes ??= new List<StringFloatEntry>();
            pickupsCollected ??= new List<string>();
            vehicleColors ??= new List<VehicleColorEntry>();
            stuntJumpsDone ??= new List<string>();
            speedTrapRecords ??= new List<StringFloatEntry>();
            graphicsSettings ??= GraphicsScalabilitySettings.FromPreset(graphicsQuality);
            mouseSensitivity = Mathf.Clamp(mouseSensitivity, 0.4f, 2.2f);
            highestWantedSurvived = Mathf.Clamp(highestWantedSurvived, 0, 5);
            faresCompleted = Mathf.Max(0, faresCompleted);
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

        public void RecordBestTime(string missionId, float seconds)
        {
            for (int i = 0; i < bestTimes.Count; i++)
            {
                if (bestTimes[i].key == missionId)
                {
                    if (seconds < bestTimes[i].value) bestTimes[i].value = seconds;
                    return;
                }
            }
            bestTimes.Add(new StringFloatEntry { key = missionId, value = seconds });
        }

        public void RecordSpeedTrap(string trapId, float kmh)
        {
            for (int i = 0; i < speedTrapRecords.Count; i++)
            {
                if (speedTrapRecords[i].key == trapId)
                {
                    if (kmh > speedTrapRecords[i].value) speedTrapRecords[i].value = kmh;
                    return;
                }
            }
            speedTrapRecords.Add(new StringFloatEntry { key = trapId, value = kmh });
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
                    fresh.Sanitize();
                    return fresh;
                }
                string json = File.ReadAllText(SavePath);
                var data = JsonUtility.FromJson<SaveData>(json) ?? new SaveData();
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
