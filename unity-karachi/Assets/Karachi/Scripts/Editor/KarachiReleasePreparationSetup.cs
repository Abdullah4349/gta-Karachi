using System;
using System.Collections.Generic;
using System.IO;
using Karachi.AI;
using Karachi.Gameplay;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>
    /// Generates missing release-audit assets and wires optional city-life managers.
    /// Existing scene objects and user-assigned prefab entries are preserved.
    /// </summary>
    public static class KarachiReleasePreparationSetup
    {
        private const string MainScenePath = "Assets/Scenes/Karachi_Main.unity";
        private const string MovementProfilePath =
            "Assets/Karachi/ScriptableObjects/Player/KarachiPlayerMovementProfile.asset";
        private const string CityLifeProfilePath =
            "Assets/Karachi/ScriptableObjects/CityLife/KarachiCityLifeProfile.asset";
        private const string PlayerVehicleFolder = "Assets/Karachi/Prefabs/PlayerVehicles";
        private const string CharacterFolder = "Assets/Karachi/Prefabs/Characters";
        private const string TrafficFolder = "Assets/Karachi/Prefabs/Traffic";
        private const string PedestrianFolder = "Assets/Karachi/Prefabs/Pedestrians";
        private const string StreetKitFolder = "Assets/Karachi/Prefabs/Environment/StreetKit";
        private const string PlayerAvatarPrefabPath = CharacterFolder + "/KarachiPlayer_Avatar.prefab";
        private const string StreetPropLibraryPath =
            "Assets/Karachi/ScriptableObjects/Environment/KarachiStreetPropLibrary.asset";

        [MenuItem("Tools/Karachi/Stage 6/Prepare Missing Release Assets")]
        public static void PrepareMissingReleaseAssets()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog("Stop Play Mode",
                    "Release preparation must run while the Editor is not playing.", "OK");
                return;
            }

            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            if (!File.Exists(MainScenePath))
            {
                Debug.LogError("[Karachi Release Preparation] Main scene is missing: " + MainScenePath);
                return;
            }

            if (SceneManager.GetActiveScene().path != MainScenePath)
                EditorSceneManager.OpenScene(MainScenePath, OpenSceneMode.Single);

            PlayerController player = UnityEngine.Object.FindAnyObjectByType<PlayerController>();
            GameBootstrap bootstrap = UnityEngine.Object.FindAnyObjectByType<GameBootstrap>();
            WorldStreamer streamer = UnityEngine.Object.FindAnyObjectByType<WorldStreamer>();
            if (player == null || bootstrap == null)
            {
                Debug.LogError("[Karachi Release Preparation] Karachi_Main must contain exactly one PlayerController and GameBootstrap. No scene setup was applied.");
                return;
            }

            int generated = 0;
            int reused = 0;

            // Preserve an already assigned movement profile when creating the audit's canonical asset.
            PlayerMovementProfileSO movementProfile =
                AssetDatabase.LoadAssetAtPath<PlayerMovementProfileSO>(MovementProfilePath);
            if (movementProfile == null)
            {
                movementProfile = ScriptableObject.CreateInstance<PlayerMovementProfileSO>();
                if (player.movementProfile != null)
                    EditorUtility.CopySerialized(player.movementProfile, movementProfile);
                movementProfile.name = "KarachiPlayerMovementProfile";
                EnsureFolder(Path.GetDirectoryName(MovementProfilePath).Replace("\\", "/"));
                AssetDatabase.CreateAsset(movementProfile, MovementProfilePath);
                generated++;
            }
            player.movementProfile = movementProfile;
            EditorUtility.SetDirty(player);

            // The city-life profile supplies bounded traffic/pedestrian budgets and behavior tuning.
            CityLifeProfileSO cityLifeProfile =
                AssetDatabase.LoadAssetAtPath<CityLifeProfileSO>(CityLifeProfilePath);
            TrafficManager existingTraffic = bootstrap.trafficManager != null
                ? bootstrap.trafficManager
                : UnityEngine.Object.FindAnyObjectByType<TrafficManager>();
            PedestrianManager existingPedestrians = bootstrap.pedestrianManager != null
                ? bootstrap.pedestrianManager
                : UnityEngine.Object.FindAnyObjectByType<PedestrianManager>();

            if (cityLifeProfile == null)
            {
                cityLifeProfile = ScriptableObject.CreateInstance<CityLifeProfileSO>();
                if (existingTraffic != null && existingTraffic.profile != null)
                    EditorUtility.CopySerialized(existingTraffic.profile, cityLifeProfile);
                else if (existingPedestrians != null && existingPedestrians.profile != null)
                    EditorUtility.CopySerialized(existingPedestrians.profile, cityLifeProfile);
                cityLifeProfile.name = "KarachiCityLifeProfile";
                EnsureFolder(Path.GetDirectoryName(CityLifeProfilePath).Replace("\\", "/"));
                AssetDatabase.CreateAsset(cityLifeProfile, CityLifeProfilePath);
                generated++;
            }

            // Reuse the project's own generators only when the corresponding folder has no prefabs.
            if (!HasPrefabs(PlayerVehicleFolder))
            {
                KarachiPlayerVehicleFactory.Generate();
                generated++;
            }
            else reused++;

            EnsureFolder(CharacterFolder);
            if (!AssetDatabase.LoadAssetAtPath<GameObject>(PlayerAvatarPrefabPath))
            {
                Transform avatar = player.transform.Find("KarachiPlayerAvatar");
                if (avatar != null)
                {
                    PrefabUtility.SaveAsPrefabAsset(avatar.gameObject, PlayerAvatarPrefabPath);
                    generated++;
                    Debug.Log("[Karachi Release Preparation] Saved the existing scene avatar as a reusable prefab; the scene avatar was not replaced.");
                }
                else
                {
                    KarachiPlayerAvatarFactory.GenerateAndAttach();
                    generated++;
                }
            }
            else reused++;

            if (!HasPrefabs(TrafficFolder))
            {
                KarachiTrafficVehicleFactory.Generate();
                generated++;
            }
            else reused++;

            if (!HasPrefabs(PedestrianFolder))
            {
                KarachiPedestrianFactory.Generate();
                generated++;
            }
            else reused++;

            if (!HasPrefabs(StreetKitFolder) ||
                AssetDatabase.LoadAssetAtPath<KarachiStreetPropLibrarySO>(StreetPropLibraryPath) == null)
            {
                KarachiOriginalStreetPropFactory.Generate();
                generated++;
            }
            else reused++;

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();

            // Managers are attached to the existing bootstrap object only when no manager already exists.
            TrafficManager traffic = existingTraffic;
            if (traffic == null)
                traffic = Undo.AddComponent<TrafficManager>(bootstrap.gameObject);
            PedestrianManager pedestrians = existingPedestrians;
            if (pedestrians == null)
                pedestrians = Undo.AddComponent<PedestrianManager>(bootstrap.gameObject);

            Undo.RecordObject(bootstrap, "Wire Karachi City Life Managers");
            Undo.RecordObject(traffic, "Configure Karachi Traffic Manager");
            Undo.RecordObject(pedestrians, "Configure Karachi Pedestrian Manager");

            traffic.worldStreamer = streamer != null ? streamer : bootstrap.worldStreamer;
            traffic.playerTransform = player.transform;
            traffic.skyController = bootstrap.skyController;
            traffic.profile = cityLifeProfile;
            traffic.maxVehicles = Mathf.Max(traffic.maxVehicles, cityLifeProfile.desktopTrafficAgents);
            if (traffic.trafficPrefabs == null)
                traffic.trafficPrefabs = new List<GameObject>();
            AddPrefabs(traffic.trafficPrefabs, TrafficFolder);

            pedestrians.playerTransform = player.transform;
            pedestrians.skyController = bootstrap.skyController;
            pedestrians.profile = cityLifeProfile;
            pedestrians.maxPedestrians = Mathf.Max(
                pedestrians.maxPedestrians, cityLifeProfile.desktopPedestrians);
            if (pedestrians.pedestrianPrefabs == null)
                pedestrians.pedestrianPrefabs = new List<GameObject>();
            AddPrefabs(pedestrians.pedestrianPrefabs, PedestrianFolder);

            bootstrap.playerController = player;
            if (bootstrap.worldStreamer == null)
                bootstrap.worldStreamer = streamer;
            bootstrap.trafficManager = traffic;
            bootstrap.pedestrianManager = pedestrians;

            EditorUtility.SetDirty(traffic);
            EditorUtility.SetDirty(pedestrians);
            EditorUtility.SetDirty(bootstrap);
            EditorSceneManager.MarkSceneDirty(bootstrap.gameObject.scene);
            EditorSceneManager.SaveScene(bootstrap.gameObject.scene);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();

            Debug.Log("[Karachi Release Preparation] Completed. Generated/repaired setup groups: " +
                generated + "; existing prefab groups reused: " + reused +
                ". Existing scene avatar and manager components were preserved where present.");
            try
            {
                KarachiUrpPipelineSetup.RepairAssignedRendererData();
            }
            catch (Exception exception)
            {
                Debug.LogError("[Karachi Release Preparation] URP renderer repair could not complete: " + exception);
            }

            KarachiReleaseAudit.RunProjectReleaseAudit();
        }

        private static void AddPrefabs(List<GameObject> target, string folder)
        {
            if (target == null) return;
            string[] guids = AssetDatabase.FindAssets("t:Prefab", new[] { folder });
            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                if (prefab != null && !target.Contains(prefab))
                    target.Add(prefab);
            }
        }

        private static bool HasPrefabs(string folder)
        {
            if (!AssetDatabase.IsValidFolder(folder)) return false;
            return AssetDatabase.FindAssets("t:Prefab", new[] { folder }).Length > 0;
        }

        private static void EnsureFolder(string folder)
        {
            if (string.IsNullOrEmpty(folder) || AssetDatabase.IsValidFolder(folder))
                return;

            string parent = Path.GetDirectoryName(folder).Replace("\\", "/");
            string name = Path.GetFileName(folder);
            EnsureFolder(parent);
            if (!AssetDatabase.IsValidFolder(folder))
                AssetDatabase.CreateFolder(parent, name);
        }
    }
}
