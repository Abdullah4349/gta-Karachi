using System.IO;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// One-click menu utilities to configure Unity 6 physics layers/timestep and generate all
    /// ScriptableObject assets (9 Vehicles, 7 Districts, 6 Missions, 1 CityDatabase).
    /// </summary>
    public static class KarachiSetupMenus
    {
        private static readonly string[] RequiredLayers =
        {
            "Ground", "Buildings", "Water", "Vehicles", "Traffic", "Police", "Player", "NPC", "Props"
        };

        [MenuItem("Tools/Karachi/1. Configure URP & Physics Layers")]
        public static void ConfigureProjectSettings()
        {
            Time.fixedDeltaTime = 0.02f; // 50 Hz physics step matching browser engine
            Time.maximumDeltaTime = 0.06f;

            var tagAsset = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/TagManager.asset");
            if (tagAsset != null && tagAsset.Length > 0)
            {
                var so = new SerializedObject(tagAsset[0]);
                var layers = so.FindProperty("layers");
                int slot = 8;
                foreach (var name in RequiredLayers)
                {
                    bool exists = false;
                    for (int i = 0; i < layers.arraySize; i++)
                    {
                        if (layers.GetArrayElementAtIndex(i).stringValue == name) { exists = true; break; }
                    }
                    if (exists) continue;
                    while (slot < layers.arraySize && !string.IsNullOrEmpty(layers.GetArrayElementAtIndex(slot).stringValue)) slot++;
                    if (slot < layers.arraySize)
                    {
                        layers.GetArrayElementAtIndex(slot).stringValue = name;
                    }
                }
                so.ApplyModifiedProperties();
            }

            Debug.Log("[KarachiSetup] Configured Fixed Timestep (0.02s) and Karachi physics layers.");
        }

        [MenuItem("Tools/Karachi/2. Generate Default ScriptableObject Assets")]
        public static void GenerateDefaultAssets()
        {
            const string soRoot = "Assets/Karachi/ScriptableObjects";
            Directory.CreateDirectory($"{soRoot}/Vehicles");
            Directory.CreateDirectory($"{soRoot}/Districts");
            Directory.CreateDirectory($"{soRoot}/Missions");

            // 9 VehicleProfileSO assets
            foreach (var vid in KarachiVehicleDefaults.VehicleOrder)
            {
                string path = $"{soRoot}/Vehicles/Vehicle_{vid}.asset";
                var asset = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(path);
                if (asset == null)
                {
                    asset = ScriptableObject.CreateInstance<VehicleProfileSO>();
                    AssetDatabase.CreateAsset(asset, path);
                }
                KarachiVehicleDefaults.PopulateProfile(asset, vid);
                EditorUtility.SetDirty(asset);
            }

            // CityDatabaseSO
            string dbPath = $"{soRoot}/KarachiCityDatabase.asset";
            var db = AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(dbPath);
            if (db == null)
            {
                db = ScriptableObject.CreateInstance<CityDatabaseSO>();
                AssetDatabase.CreateAsset(db, dbPath);
            }
            db.districts.Clear();
            db.missions.Clear();

            // 7 DistrictConfigSO assets
            foreach (var seed in KarachiCityDataDefaults.GetDistrictSeeds())
            {
                string path = $"{soRoot}/Districts/District_{seed.id}.asset";
                var d = AssetDatabase.LoadAssetAtPath<DistrictConfigSO>(path);
                if (d == null)
                {
                    d = ScriptableObject.CreateInstance<DistrictConfigSO>();
                    AssetDatabase.CreateAsset(d, path);
                }
                d.id = seed.id;
                d.displayName = seed.name;
                d.urduName = seed.urdu;
                d.spawnLat = seed.lat;
                d.spawnLng = seed.lng;
                d.spawnPosition = GeoProjection.Wgs84ToUnity(seed.lat, seed.lng);
                d.spawnHeadingRad = seed.headingRad;
                d.description = seed.description;
                Vector3 min = d.spawnPosition + new Vector3(seed.minOffset.x, -5f, seed.minOffset.y);
                Vector3 max = d.spawnPosition + new Vector3(seed.maxOffset.x, 80f, seed.maxOffset.y);
                d.bounds = new Bounds((min + max) * 0.5f, max - min);
                EditorUtility.SetDirty(d);
                db.districts.Add(d);
            }

            // 6 MissionSO assets
            foreach (var ms in KarachiCityDataDefaults.GetMissionSeeds())
            {
                string path = $"{soRoot}/Missions/Mission_{ms.id}.asset";
                var m = AssetDatabase.LoadAssetAtPath<MissionSO>(path);
                if (m == null)
                {
                    m = ScriptableObject.CreateInstance<MissionSO>();
                    AssetDatabase.CreateAsset(m, path);
                }
                m.id = ms.id;
                m.title = ms.title;
                m.category = ms.category;
                m.district = ms.district;
                m.reward = ms.reward;
                m.timeLimitSeconds = ms.timeLimit;
                m.recommendedVehicle = ms.recommendedVehicle;
                m.description = ms.description;
                m.checkpoints = ms.checkpoints;
                EditorUtility.SetDirty(m);
                db.missions.Add(m);
            }

            db.neighborhoods = KarachiCityDataDefaults.GetNeighborhoods();
            db.npcContacts = KarachiCityDataDefaults.GetNpcContacts();
            db.cashPickups = KarachiCityDataDefaults.GetCashPickups();
            db.landmarks = KarachiCityDataDefaults.GetLandmarks();
            db.stuntJumps = KarachiCityDataDefaults.GetStuntJumps();
            db.speedTraps = KarachiCityDataDefaults.GetSpeedTraps();
            db.hospitalRespawns = KarachiCityDataDefaults.GetHospitalRespawns();
            db.thanaRespawns = KarachiCityDataDefaults.GetThanaRespawns();
            EditorUtility.SetDirty(db);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[KarachiSetup] Generated 9 VehicleProfileSO, 7 DistrictConfigSO, 6 MissionSO, and KarachiCityDatabase assets.");
        }
    }

    /// <summary>
    /// Automatically applies ASTC 6x6/5x5 compression on Android and BC7 on Windows for Karachi PBR textures.
    /// </summary>
    public sealed class KarachiTextureImportPostprocessor : AssetPostprocessor
    {
        private void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Karachi/Textures/")) return;
            var importer = (TextureImporter)assetImporter;
            importer.anisoLevel = 4;
            importer.mipmapEnabled = true;

            bool isNormal = assetPath.ToLowerInvariant().Contains("normal");
            importer.textureType = isNormal ? TextureImporterType.NormalMap : TextureImporterType.Default;

            var android = importer.GetPlatformTextureSettings("Android");
            android.overridden = true;
            android.maxTextureSize = isNormal ? 1024 : 1024;
            android.format = isNormal ? TextureImporterFormat.ASTC_5x5 : TextureImporterFormat.ASTC_6x6;
            importer.SetPlatformTextureSettings(android);

            var win = importer.GetPlatformTextureSettings("Standalone");
            win.overridden = true;
            win.maxTextureSize = 2048;
            win.format = isNormal ? TextureImporterFormat.BC5 : TextureImporterFormat.BC7;
            importer.SetPlatformTextureSettings(win);
        }
    }
}
