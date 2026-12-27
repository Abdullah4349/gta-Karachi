using System.IO;
using Karachi.Core;
using Karachi.Gameplay;
using Karachi.Vehicles;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// One-click menu utilities to configure Unity 6 physics layers/timestep and generate all
    /// ScriptableObject assets (9 Vehicles, 7 Districts, 1 CityDatabase).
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

            db.neighborhoods = KarachiCityDataDefaults.GetNeighborhoods();
            db.npcContacts = KarachiCityDataDefaults.GetNpcContacts();
            db.landmarks = KarachiCityDataDefaults.GetLandmarks();
            db.hospitalRespawns = KarachiCityDataDefaults.GetHospitalRespawns();
            db.thanaRespawns = KarachiCityDataDefaults.GetThanaRespawns();
            EditorUtility.SetDirty(db);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[KarachiSetup] Generated 9 VehicleProfileSO, 7 DistrictConfigSO, and KarachiCityDatabase assets.");
        }

        [MenuItem("Tools/Karachi/Stage 4/Generate and Assign Player Movement Profile")]
        public static void GenerateAndAssignPlayerMovementProfile()
        {
            const string folder = "Assets/Karachi/ScriptableObjects/Player";
            const string assetPath = folder + "/KarachiPlayerMovementProfile.asset";
            const string scenePath = "Assets/Scenes/Karachi_Main.unity";

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            if (!AssetDatabase.IsValidFolder("Assets/Karachi/ScriptableObjects"))
                AssetDatabase.CreateFolder("Assets/Karachi", "ScriptableObjects");
            if (!AssetDatabase.IsValidFolder(folder))
                AssetDatabase.CreateFolder("Assets/Karachi/ScriptableObjects", "Player");

            PlayerMovementProfileSO profile =
                AssetDatabase.LoadAssetAtPath<PlayerMovementProfileSO>(assetPath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<PlayerMovementProfileSO>();
                AssetDatabase.CreateAsset(profile, assetPath);
            }

            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            PlayerController player = UnityEngine.Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogError("[KarachiSetup] No PlayerController was found in " + scenePath +
                    ". The profile asset was created but not assigned.");
                Selection.activeObject = profile;
                return;
            }

            Undo.RecordObject(player, "Assign Karachi Player Movement Profile");
            player.movementProfile = profile;
            EditorUtility.SetDirty(player);
            EditorSceneManager.MarkSceneDirty(player.gameObject.scene);
            EditorSceneManager.SaveScene(player.gameObject.scene);
            AssetDatabase.SaveAssets();
            Selection.activeObject = profile;
            EditorGUIUtility.PingObject(profile);
            Debug.Log("[KarachiSetup] Player movement profile generated and assigned to the main-scene player.");
        }

        [MenuItem("Tools/Karachi/Stage 1/Finalize Legacy Content Cleanup")]
        public static void FinalizeLegacyContentCleanup()
        {
            const string databasePath = "Assets/Karachi/ScriptableObjects/KarachiCityDatabase.asset";
            const string legacyMissionsFolder = "Assets/Karachi/ScriptableObjects/Missions";

            if (!EditorUtility.DisplayDialog(
                    "Finalize Stage 1 Content Cleanup",
                    "This reserializes the city database using the current mission-free schema and removes any remaining legacy Mission ScriptableObject assets. Continue?",
                    "Finalize Cleanup",
                    "Cancel"))
            {
                return;
            }

            CityDatabaseSO database = AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(databasePath);
            if (database == null)
            {
                Debug.LogError($"[KarachiSetup] Could not load the city database at {databasePath}. No assets were deleted.");
                return;
            }

            EditorUtility.SetDirty(database);
            AssetDatabase.SaveAssets();
            AssetDatabase.ForceReserializeAssets(new[] { databasePath });

            bool removedMissionFolder = false;
            if (AssetDatabase.IsValidFolder(legacyMissionsFolder))
            {
                removedMissionFolder = AssetDatabase.DeleteAsset(legacyMissionsFolder);
                if (!removedMissionFolder)
                {
                    Debug.LogError($"[KarachiSetup] Failed to remove legacy folder: {legacyMissionsFolder}");
                }
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);

            Debug.Log(
                "[KarachiSetup] Stage 1 content cleanup finished. City database was reserialized without legacy mission/reward fields. " +
                $"Legacy mission folder removed: {removedMissionFolder || !AssetDatabase.IsValidFolder(legacyMissionsFolder)}.");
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
