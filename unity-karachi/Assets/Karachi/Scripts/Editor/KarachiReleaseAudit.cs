using System.Collections.Generic;
using System.IO;
using System.Linq;
using Karachi.AI;
using Karachi.Core;
using Karachi.Gameplay;
using Karachi.GeoOsm;
using Karachi.UI;
using Karachi.Vehicles;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Karachi.Editor
{
    /// <summary>Local pre-release scene/content audit and explicit Development Build entry points.</summary>
    public static class KarachiReleaseAudit
    {
        private const string MainScenePath = "Assets/Scenes/Karachi_Main.unity";
        private const string BuildRoot = "Builds/Karachi";

        [MenuItem("Tools/Karachi/Stage 6/Run Project Release Audit")]
        public static void RunProjectReleaseAudit()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            if (!File.Exists(MainScenePath))
            {
                Debug.LogError("[Karachi Release Audit] Main scene is missing: " + MainScenePath);
                return;
            }

            EditorSceneManager.OpenScene(MainScenePath, OpenSceneMode.Single);
            int errors = 0;
            int warnings = 0;

            Warn(PlayerSettings.productName == "Karachi Streets",
                "Player product name is set to Karachi Streets.", ref warnings);
            Warn(!string.IsNullOrWhiteSpace(PlayerSettings.companyName) &&
                PlayerSettings.companyName != "DefaultCompany",
                "Player company/developer name is configured.", ref warnings);
            string androidIdentifier = PlayerSettings.GetApplicationIdentifier(NamedBuildTarget.Android);
            Warn(!string.IsNullOrWhiteSpace(androidIdentifier) &&
                !androidIdentifier.StartsWith("com.DefaultCompany", System.StringComparison.OrdinalIgnoreCase),
                "Android application identifier is configured and no longer uses the Unity default.", ref warnings);

            Warn(GraphicsSettings.defaultRenderPipeline is UniversalRenderPipelineAsset,
                "URP default render pipeline asset is assigned.", ref warnings);
            string[] qualityNames = QualitySettings.names;
            for (int qualityIndex = 0; qualityIndex < qualityNames.Length; qualityIndex++)
            {
                RenderPipelineAsset qualityPipeline = QualitySettings.GetRenderPipelineAssetAt(qualityIndex);
                Warn(qualityPipeline is UniversalRenderPipelineAsset,
                    "URP override is assigned for quality level " + qualityNames[qualityIndex] + ".", ref warnings);
                if (qualityPipeline is UniversalRenderPipelineAsset urpPipeline)
                {
                    bool hasDefaultRenderer = HasValidDefaultRendererData(urpPipeline, out string rendererDiagnostic);
                    Warn(hasDefaultRenderer,
                        "URP default renderer is configured for quality level " + qualityNames[qualityIndex] +
                        (hasDefaultRenderer ? "." : ": " + rendererDiagnostic), ref warnings);
                }
            }

            if (GraphicsSettings.defaultRenderPipeline is UniversalRenderPipelineAsset)
                CheckBuiltInMaterialsUnderUrp(ref warnings);

            GameBootstrap[] bootstraps = Object.FindObjectsByType<GameBootstrap>();
            PlayerController[] players = Object.FindObjectsByType<PlayerController>();
            WorldStreamer[] streamers = Object.FindObjectsByType<WorldStreamer>();

            Check(bootstraps.Length == 1, "Exactly one GameBootstrap exists in Karachi_Main.", ref errors);
            Check(players.Length == 1, "Exactly one PlayerController exists in Karachi_Main.", ref errors);
            Check(streamers.Length == 1, "Exactly one WorldStreamer exists in Karachi_Main.", ref errors);

            GameBootstrap bootstrap = bootstraps.Length == 1 ? bootstraps[0] : null;
            PlayerController player = players.Length == 1 ? players[0] : null;
            WorldStreamer streamer = streamers.Length == 1 ? streamers[0] : null;

            if (bootstrap != null)
            {
                Check(bootstrap.playerController == player, "GameBootstrap references the scene PlayerController.", ref errors);
                Check(bootstrap.worldStreamer == streamer, "GameBootstrap references the scene WorldStreamer.", ref errors);
                Check(bootstrap.mainCamera != null, "GameBootstrap has a main camera assigned.", ref errors);
                Warn(bootstrap.skyController != null, "Day/night sky controller is assigned.", ref warnings);
                Warn(bootstrap.audioManager != null, "Audio manager is assigned.", ref warnings);
                // Match GameBootstrap.Awake(): when a serialized reference is empty,
                // the composition root resolves a manager attached to the same GameObject.
                TrafficManager traffic = bootstrap.trafficManager != null
                    ? bootstrap.trafficManager
                    : bootstrap.GetComponent<TrafficManager>();
                Warn(traffic != null,
                    "Traffic manager is assigned or attached to GameBootstrap for runtime auto-wiring.",
                    ref warnings);
                if (traffic != null)
                {
                    Warn(traffic.profile != null, "Traffic manager city-life profile is assigned.", ref warnings);
                    Warn(traffic.trafficPrefabs != null && traffic.trafficPrefabs.Count > 0,
                        "Traffic manager has at least one traffic prefab.", ref warnings);
                    Warn(player != null && traffic.playerTransform == player.transform,
                        "Traffic manager references the scene player.", ref warnings);
                    Warn(streamer != null && traffic.worldStreamer == streamer,
                        "Traffic manager references the scene WorldStreamer.", ref warnings);
                }

                // Match GameBootstrap.Awake() for the pedestrian manager as well.
                PedestrianManager pedestrians = bootstrap.pedestrianManager != null
                    ? bootstrap.pedestrianManager
                    : bootstrap.GetComponent<PedestrianManager>();
                Warn(pedestrians != null,
                    "Pedestrian manager is assigned or attached to GameBootstrap for runtime auto-wiring.",
                    ref warnings);
                if (pedestrians != null)
                {
                    Warn(pedestrians.profile != null, "Pedestrian manager city-life profile is assigned.", ref warnings);
                    Warn(pedestrians.pedestrianPrefabs != null && pedestrians.pedestrianPrefabs.Count > 0,
                        "Pedestrian manager has at least one pedestrian prefab.", ref warnings);
                    Warn(player != null && pedestrians.playerTransform == player.transform,
                        "Pedestrian manager references the scene player.", ref warnings);
                }
                Warn(bootstrap.navMeshStreamer != null, "Runtime NavMesh streamer is assigned.", ref warnings);
                Warn(bootstrap.titleScreenRoot != null, "Title screen root is assigned; otherwise the scene starts directly in free roam.", ref warnings);
            }

            if (streamer != null)
            {
                Warn(player == null || streamer.playerTransform == null || streamer.playerTransform == player.transform,
                    "WorldStreamer player reference is either assigned to the scene player or awaiting bootstrap wiring.", ref warnings);
                Warn(streamer.streamingProfile != null, "World streaming profile is assigned.", ref warnings);
            }

            Check(Mathf.Abs(Time.fixedDeltaTime - 0.02f) < 0.0001f,
                "Physics fixed timestep is 0.02 seconds.", ref errors);
            Check(LayerMask.NameToLayer("Ground") >= 0, "Ground physics layer exists.", ref errors);
            Check(LayerMask.NameToLayer("Buildings") >= 0, "Buildings physics layer exists.", ref errors);
            Check(LayerMask.NameToLayer("Vehicles") >= 0, "Vehicles physics layer exists.", ref errors);
            Warn(LayerMask.NameToLayer("Traffic") >= 0, "Traffic physics layer exists.", ref warnings);
            Warn(LayerMask.NameToLayer("NPC") >= 0, "NPC physics layer exists.", ref warnings);

            foreach (string expected in new[] { "Low", "Medium", "High", "Ultra" })
                Check(qualityNames.Contains(expected), "Quality level '" + expected + "' exists.", ref errors);

            bool inputWasInitialized = KarachiInputService.IsInitialized;
            bool inputValid = KarachiInputService.VerifyActionMaps(out string inputReport);
            Check(inputValid, inputReport, ref errors);
            if (!inputWasInitialized) KarachiInputService.Shutdown();

            OsmManifest manifest = GeoJsonLoader.LoadManifest();
            Check(manifest != null && manifest.sectors != null && manifest.sectors.Count > 0,
                "OSM manifest is present and contains sector entries.", ref errors);
            if (manifest != null && manifest.sectors != null)
                Debug.Log("[Karachi Release Audit] OSM manifest sectors: " + manifest.sectors.Count);

            PlayerMovementProfileSO movementProfileAsset = AssetDatabase.LoadAssetAtPath<PlayerMovementProfileSO>(
                "Assets/Karachi/ScriptableObjects/Player/KarachiPlayerMovementProfile.asset");
            Warn(movementProfileAsset != null,
                "Player movement profile asset exists.", ref warnings);
            Warn(player == null || player.movementProfile == movementProfileAsset,
                "Scene PlayerController references the canonical movement profile asset.", ref warnings);
            Warn(AssetDatabase.LoadAssetAtPath<CityLifeProfileSO>(
                "Assets/Karachi/ScriptableObjects/CityLife/KarachiCityLifeProfile.asset") != null,
                "City-life profile asset exists (run the Stage 5 setup menu if missing).", ref warnings);
            Warn(AssetDatabase.LoadAssetAtPath<WorldStreamingProfileSO>(
                "Assets/Karachi/ScriptableObjects/Streaming/KarachiWorldStreamingProfile.asset") != null,
                "World streaming profile asset exists (run the Stage 6 setup menu if missing).", ref warnings);
            Warn(AssetDatabase.LoadAssetAtPath<KarachiStreetPropLibrarySO>(
                "Assets/Karachi/ScriptableObjects/Environment/KarachiStreetPropLibrary.asset") != null,
                "Street prop library exists (run the Stage 3 prop factory if missing).", ref warnings);

            string[] scenes = EditorBuildSettings.scenes.Where(scene => scene.enabled)
                .Select(scene => scene.path).ToArray();
            Check(scenes.Length > 0, "At least one enabled build scene exists.", ref errors);
            Check(scenes.Length > 0 && scenes[0] == MainScenePath,
                "Karachi_Main is the first enabled build scene.", ref errors);

            Warn(Object.FindAnyObjectByType<KarachiControlRebindingPanel>() != null,
                "Runtime control rebinding panel exists.", ref warnings);
            Warn(Object.FindAnyObjectByType<KarachiRuntimeHudController>() != null,
                "Runtime free-roam HUD exists.", ref warnings);
            Warn(Object.FindAnyObjectByType<KarachiTitleScreenController>() != null,
                "Runtime title-screen controller exists.", ref warnings);

            CheckPrefabFolder("Assets/Karachi/Prefabs/PlayerVehicles", "Player vehicle prefabs", ref warnings);
            CheckPrefabFolder("Assets/Karachi/Prefabs/Characters", "Player avatar prefabs", ref warnings);
            CheckPrefabFolder("Assets/Karachi/Prefabs/Traffic", "Ambient traffic prefabs", ref warnings);
            CheckPrefabFolder("Assets/Karachi/Prefabs/Pedestrians", "Pedestrian prefabs", ref warnings);
            CheckPrefabFolder("Assets/Karachi/Prefabs/Environment/StreetKit", "Street prop prefabs", ref warnings);

            Debug.Log("[Karachi Release Audit] Finished. Errors: " + errors + ", warnings: " + warnings +
                ". This is an Editor configuration audit only; it does not replace Play Mode, build or device tests.");
            EditorUtility.DisplayDialog("Karachi Release Audit",
                "Audit finished.\nErrors: " + errors + "\nWarnings: " + warnings +
                "\n\nThis audit does not compile player builds or verify runtime behavior.",
                errors == 0 ? "Review warnings" : "Fix errors");
        }

        private static bool HasValidDefaultRendererData(
            UniversalRenderPipelineAsset asset,
            out string diagnostic)
        {
            diagnostic = "URP asset is null.";
            if (asset == null) return false;

            var serializedAsset = new SerializedObject(asset);
            SerializedProperty rendererList = serializedAsset.FindProperty("m_RendererDataList");
            SerializedProperty defaultRendererIndex = serializedAsset.FindProperty("m_DefaultRendererIndex");
            if (rendererList == null)
            {
                diagnostic = "Renderer List property is unavailable.";
                return false;
            }

            int selectedIndex = defaultRendererIndex != null ? defaultRendererIndex.intValue : 0;
            if (rendererList.arraySize == 0)
            {
                diagnostic = "Renderer List is empty.";
                return false;
            }
            if (selectedIndex < 0 || selectedIndex >= rendererList.arraySize)
            {
                diagnostic = "Default renderer index " + selectedIndex +
                    " is outside the Renderer List (size " + rendererList.arraySize + ").";
                return false;
            }

            ScriptableRendererData selectedRenderer =
                rendererList.GetArrayElementAtIndex(selectedIndex).objectReferenceValue as ScriptableRendererData;
            if (selectedRenderer == null)
            {
                diagnostic = "Default renderer slot " + selectedIndex + " has no Renderer Data asset.";
                return false;
            }

            diagnostic = selectedRenderer.name + " (slot " + selectedIndex + ").";
            return true;
        }

        private static void CheckBuiltInMaterialsUnderUrp(ref int warnings)
        {
            string[] guids = AssetDatabase.FindAssets("t:Material", new[] { "Assets/Karachi" });
            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
                if (material == null || material.shader == null) continue;
                string shaderName = material.shader.name;
                if (shaderName == "Standard" ||
                    shaderName.StartsWith("Standard (", System.StringComparison.Ordinal) ||
                    shaderName.StartsWith("Legacy Shaders/", System.StringComparison.Ordinal))
                {
                    warnings++;
                    Debug.LogWarning("[Karachi Release Audit] Built-in render-pipeline material remains while URP is assigned: " +
                        path + " (" + shaderName + "). Convert it or document why it is intentionally retained.");
                }
            }
        }

        private static void CheckPrefabFolder(string folder, string label, ref int warnings)
        {
            if (!AssetDatabase.IsValidFolder(folder))
            {
                Debug.LogWarning("[Karachi Release Audit] " + label + " folder is missing: " + folder);
                warnings++;
                return;
            }

            string[] guids = AssetDatabase.FindAssets("t:Prefab", new[] { folder });
            if (guids.Length == 0)
            {
                Debug.LogWarning("[Karachi Release Audit] No " + label.ToLowerInvariant() + " were generated in " + folder);
                warnings++;
            }
            else
            {
                Debug.Log("[Karachi Release Audit] " + label + ": " + guids.Length);
            }
        }

        private static void Check(bool passed, string description, ref int errors)
        {
            if (passed) Debug.Log("[Karachi Release Audit] PASS: " + description);
            else
            {
                Debug.LogError("[Karachi Release Audit] FAIL: " + description);
                errors++;
            }
        }

        private static void Warn(bool passed, string description, ref int warnings)
        {
            if (passed) Debug.Log("[Karachi Release Audit] PASS: " + description);
            else
            {
                Debug.LogWarning("[Karachi Release Audit] WARN: " + description);
                warnings++;
            }
        }

        [MenuItem("Tools/Karachi/Stage 6/Build Windows Development")]
        public static void BuildWindowsDevelopment()
        {
            BuildDevelopmentPlayer(BuildTarget.StandaloneWindows64, BuildRoot + "/Windows/Karachi.exe");
        }

        [MenuItem("Tools/Karachi/Stage 6/Build Android Development")]
        public static void BuildAndroidDevelopment()
        {
            BuildDevelopmentPlayer(BuildTarget.Android, BuildRoot + "/Android/Karachi.apk");
        }

        private static void BuildDevelopmentPlayer(BuildTarget target, string relativeOutput)
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            string[] scenes = EditorBuildSettings.scenes.Where(scene => scene.enabled)
                .Select(scene => scene.path).ToArray();
            if (scenes.Length == 0 || scenes[0] != MainScenePath)
            {
                EditorUtility.DisplayDialog("Karachi Build",
                    "Enable Karachi_Main as the first scene in Build Settings before building.", "OK");
                return;
            }

            string output = Path.GetFullPath(relativeOutput);
            Directory.CreateDirectory(Path.GetDirectoryName(output));
            var options = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = output,
                target = target,
                options = BuildOptions.Development | BuildOptions.AllowDebugging
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result == BuildResult.Succeeded)
                Debug.Log("[Karachi Build] " + target + " Development build succeeded: " +
                    output + " (" + report.summary.totalSize + " bytes).");
            else
                Debug.LogError("[Karachi Build] " + target + " Development build result: " +
                    report.summary.result + ". See the Editor log for details.");
        }
    }
}