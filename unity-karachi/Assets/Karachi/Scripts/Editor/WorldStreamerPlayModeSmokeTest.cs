using System;
using System.Collections.Generic;
using System.Globalization;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>
    /// Isolated Play Mode sector lifecycle test. Creates a temporary additive scene, moves
    /// a test player across sector boundaries, validates tier-owned collider/detail groups,
    /// removes a runtime binding, and checks that all streamer instances are disposed.
    /// </summary>
    [InitializeOnLoad]
    public static class WorldStreamerPlayModeSmokeTest
    {
        private const string ActiveKey = "Karachi.Buildings.StreamSmoke.Active";
        private const string StepKey = "Karachi.Buildings.StreamSmoke.Step";
        private const string TimeKey = "Karachi.Buildings.StreamSmoke.Time";
        private const string ResultKey = "Karachi.Buildings.StreamSmoke.Result";
        private const string PreviousSceneHandleKey = "Karachi.Buildings.StreamSmoke.PreviousSceneHandle";
        private const string TestSceneHandleKey = "Karachi.Buildings.StreamSmoke.TestSceneHandle";
        private const string RootName = "__Karachi_StreamSmoke_Root";
        private const string PlayerName = "__Karachi_StreamSmoke_Player";
        private const string TemplateName = "__Karachi_StreamSmoke_Template";
        private const string ReplacementTemplateName = "__Karachi_StreamSmoke_ReplacementTemplate";

        static WorldStreamerPlayModeSmokeTest()
        {
            EditorApplication.update -= Tick;
            EditorApplication.update += Tick;
            EditorApplication.playModeStateChanged -= OnPlayModeChanged;
            EditorApplication.playModeStateChanged += OnPlayModeChanged;
        }

        [MenuItem("Tools/Karachi/9. Run Sector Streaming Cycle Test (Play Mode)")]
        public static void StartTest()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog("Karachi Stream Test",
                    "Exit Play Mode before starting the isolated streaming test.", "OK");
                return;
            }
            if (EditorPrefs.GetBool(ActiveKey, false))
            {
                EditorUtility.DisplayDialog("Karachi Stream Test",
                    "A streaming smoke test is already active.", "OK");
                return;
            }

            Scene previousScene = EditorSceneManager.GetActiveScene();
            EditorPrefs.SetString(PreviousSceneHandleKey,
                previousScene.handle.GetRawData().ToString(CultureInfo.InvariantCulture));
            EditorPrefs.SetString(ResultKey, string.Empty);
            EditorPrefs.SetInt(StepKey, 0);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);

            Scene testScene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
            EditorPrefs.SetString(TestSceneHandleKey,
                testScene.handle.GetRawData().ToString(CultureInfo.InvariantCulture));
            EditorSceneManager.SetActiveScene(testScene);

            var template = new GameObject(TemplateName);
            var detailProps = new GameObject("DetailProps");
            detailProps.transform.SetParent(template.transform, false);
            var detail = GameObject.CreatePrimitive(PrimitiveType.Cube);
            detail.name = "DetailFixture";
            detail.transform.SetParent(detailProps.transform, false);
            var detailRenderer = detail.GetComponent<MeshRenderer>();
            if (detailRenderer != null) detailRenderer.enabled = false;

            var colliders = new GameObject("BuildingColliders");
            colliders.transform.SetParent(template.transform, false);
            var colliderFixture = GameObject.CreatePrimitive(PrimitiveType.Cube);
            colliderFixture.name = "ColliderFixture";
            colliderFixture.transform.SetParent(colliders.transform, false);
            var colliderRenderer = colliderFixture.GetComponent<MeshRenderer>();
            if (colliderRenderer != null) colliderRenderer.enabled = false;
            template.SetActive(false);

            var replacementTemplate = new GameObject(ReplacementTemplateName);
            var replacementMarker = new GameObject("ReplacementMarker");
            replacementMarker.transform.SetParent(replacementTemplate.transform, false);
            replacementTemplate.SetActive(false);

            var player = new GameObject(PlayerName);
            player.transform.position = Vector3.zero;

            var root = new GameObject(RootName);
            root.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
            root.transform.localScale = Vector3.one;
            var streamer = root.AddComponent<WorldStreamer>();
            streamer.playerTransform = player.transform;
            streamer.sectorsRoot = root.transform;
            streamer.nearRadiusSectors = 1;
            streamer.midRadiusSectors = 2;
            streamer.farRadiusSectors = 3;
            streamer.maxSectorChangesPerFrame = 16;

            var entries = new List<WorldStreamer.SectorPrefabEntry>();
            for (int x = -3; x <= 4; x++)
            {
                entries.Add(new WorldStreamer.SectorPrefabEntry
                {
                    coord = new Vector2Int(x, 0),
                    prefab = template
                });
            }
            streamer.sectorPrefabs = entries;
            // Awake already ran on AddComponent; explicitly bind the newly assigned test entries.
            streamer.RebuildPrefabMap();

            EditorPrefs.SetBool(ActiveKey, true);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
            Debug.Log("[Karachi Stream Test] Starting isolated Play Mode test across eight sector coordinates.");
            EditorApplication.EnterPlaymode();
        }

        private static void Tick()
        {
            if (!EditorApplication.isPlaying || !EditorPrefs.GetBool(ActiveKey, false)) return;

            double now = EditorApplication.timeSinceStartup;
            int step = EditorPrefs.GetInt(StepKey, 0);
            double started = EditorPrefs.GetFloat(TimeKey, 0f);
            if (now - started < 0.75) return;

            try
            {
                GameObject root = GameObject.Find(RootName);
                GameObject player = GameObject.Find(PlayerName);
                if (root == null || player == null)
                {
                    Record("FAIL: temporary streamer root or player disappeared during Play Mode.");
                    ExitPlayMode();
                    return;
                }

                if (step == 0)
                {
                    Check(FindSector(root, "Sector_0_0") != null, "center sector loaded");
                    Check(FindSector(root, "Sector_2_0") != null, "Mid sector loaded");
                    Check(FindSector(root, "Sector_3_0") != null, "Far sector loaded");
                    Check(FindSector(root, "Sector_4_0") == null, "outside-radius sector remains unloaded");
                    Check(GroupActive(root, "Sector_0_0", "BuildingColliders"), "Near building colliders enabled");
                    Check(GroupActive(root, "Sector_0_0", "DetailProps"), "Near details enabled");
                    Check(GroupActive(root, "Sector_2_0", "BuildingColliders"), "Mid building colliders enabled");
                    Check(!GroupActive(root, "Sector_2_0", "DetailProps"), "Mid details disabled");
                    Check(GroupActive(root, "Sector_3_0", "BuildingColliders"), "Far building colliders remain enabled");
                    Check(CountSectorRoots(root) == 7, "exactly the expected seven sector instances loaded");
                    player.transform.position = new Vector3(1000f, 0f, 0f);
                    Advance(1);
                    return;
                }

                if (step == 1)
                {
                    Check(FindSector(root, "Sector_4_0") != null, "sector loads after crossing the edge");
                    Check(FindSector(root, "Sector_-3_0") == null, "distant sector unloads after crossing");
                    CheckUniqueSectorNames(root, "first boundary crossing");
                    player.transform.position = Vector3.zero;
                    Advance(2);
                    return;
                }

                if (step == 2)
                {
                    Check(FindSector(root, "Sector_-3_0") != null, "return crossing reloads prior sector");
                    Check(FindSector(root, "Sector_4_0") == null, "return crossing unloads distant sector");
                    CheckUniqueSectorNames(root, "return boundary crossing");

                    GameObject replacementTemplate = FindSceneObjectIncludingInactive(ReplacementTemplateName);
                    Check(replacementTemplate != null, "replacement prefab fixture remains available after entering Play Mode");
                    if (replacementTemplate == null)
                    {
                        ExitPlayMode();
                        return;
                    }

                    var streamer = root.GetComponent<WorldStreamer>();
                    if (streamer != null)
                    {
                        for (int i = streamer.sectorPrefabs.Count - 1; i >= 0; i--)
                        {
                            var entry = streamer.sectorPrefabs[i];
                            if (entry.coord == new Vector2Int(-3, 0))
                                streamer.sectorPrefabs.RemoveAt(i);
                            else if (entry.coord == new Vector2Int(1, 0))
                            {
                                entry.prefab = replacementTemplate;
                                streamer.sectorPrefabs[i] = entry;
                            }
                        }
                        streamer.RebuildPrefabMap();
                    }
                    Advance(3);
                    return;
                }

                if (step == 3)
                {
                    Check(FindSector(root, "Sector_-3_0") == null, "runtime rebind removes retired sector instance");
                    var replacementSector = FindSector(root, "Sector_1_0");
                    Check(replacementSector != null &&
                        replacementSector.transform.Find("ReplacementMarker") != null,
                        "runtime rebind replaces an existing sector prefab at the same coordinate");
                    var streamer = root.GetComponent<WorldStreamer>();
                    if (streamer != null) UnityEngine.Object.Destroy(streamer);
                    Advance(4);
                    return;
                }

                if (step == 4)
                {
                    Check(CountSectorRoots(root) == 0, "streamer teardown destroys all owned sector instances");
                    Record("Completed load, tier, boundary crossing, unload, rebind and teardown cycle.");
                    ExitPlayMode();
                }
            }
            catch (Exception exception)
            {
                Record("FAIL: exception during sector streaming test: " + exception);
                ExitPlayMode();
            }
        }

        private static void Check(bool condition, string label)
        {
            Record((condition ? "PASS: " : "FAIL: ") + label);
        }

        private static void CheckUniqueSectorNames(GameObject root, string phase)
        {
            var names = new HashSet<string>();
            bool unique = true;
            for (int i = 0; i < root.transform.childCount; i++)
            {
                string name = root.transform.GetChild(i).name;
                if (name.StartsWith("Sector_", StringComparison.Ordinal) && !names.Add(name))
                    unique = false;
            }
            Check(unique, "no duplicate sector roots during " + phase);
        }

        private static int CountSectorRoots(GameObject root)
        {
            int count = 0;
            for (int i = 0; i < root.transform.childCount; i++)
                if (root.transform.GetChild(i).name.StartsWith("Sector_", StringComparison.Ordinal))
                    count++;
            return count;
        }

        private static GameObject FindSector(GameObject root, string name)
        {
            Transform child = root.transform.Find(name);
            return child != null ? child.gameObject : null;
        }

        private static bool GroupActive(GameObject root, string sectorName, string groupName)
        {
            GameObject sector = FindSector(root, sectorName);
            if (sector == null) return false;
            Transform group = sector.transform.Find(groupName);
            return group != null && group.gameObject.activeSelf;
        }

        private static GameObject FindSceneObjectIncludingInactive(string objectName)
        {
            GameObject[] candidates = Resources.FindObjectsOfTypeAll<GameObject>();
            for (int index = 0; index < candidates.Length; index++)
            {
                GameObject candidate = candidates[index];
                if (candidate != null && candidate.name == objectName &&
                    candidate.scene.IsValid() && candidate.scene.isLoaded)
                {
                    return candidate;
                }
            }
            return null;
        }

        private static void Advance(int nextStep)
        {
            EditorPrefs.SetInt(StepKey, nextStep);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
        }

        private static void Record(string line)
        {
            string current = EditorPrefs.GetString(ResultKey, string.Empty);
            EditorPrefs.SetString(ResultKey, string.IsNullOrEmpty(current) ? line : current + "\n" + line);
            Debug.Log("[Karachi Stream Test] " + line);
        }

        private static void ExitPlayMode()
        {
            EditorPrefs.SetInt(StepKey, 99);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
            EditorApplication.ExitPlaymode();
        }

        private static void OnPlayModeChanged(PlayModeStateChange state)
        {
            if (state != PlayModeStateChange.EnteredEditMode ||
                !EditorPrefs.GetBool(ActiveKey, false))
                return;

            bool hasPreviousHandle = ulong.TryParse(
                EditorPrefs.GetString(PreviousSceneHandleKey, string.Empty),
                NumberStyles.None, CultureInfo.InvariantCulture, out ulong previousRawHandle);
            bool hasTestHandle = ulong.TryParse(
                EditorPrefs.GetString(TestSceneHandleKey, string.Empty),
                NumberStyles.None, CultureInfo.InvariantCulture, out ulong testRawHandle);
            SceneHandle previousHandle = hasPreviousHandle
                ? SceneHandle.FromRawData(previousRawHandle)
                : default;
            SceneHandle testHandle = hasTestHandle
                ? SceneHandle.FromRawData(testRawHandle)
                : default;
            Scene previous = default;
            Scene testScene = default;
            for (int i = 0; i < SceneManager.sceneCount; i++)
            {
                Scene candidate = SceneManager.GetSceneAt(i);
                if (hasPreviousHandle && candidate.handle == previousHandle) previous = candidate;
                if (hasTestHandle && candidate.handle == testHandle) testScene = candidate;
            }

            if (previous.IsValid() && previous.isLoaded)
                EditorSceneManager.SetActiveScene(previous);
            if (testScene.IsValid() && testScene.isLoaded)
                EditorSceneManager.CloseScene(testScene, true);

            string result = EditorPrefs.GetString(ResultKey,
                "FAIL: Play Mode exited before the streaming cycle completed.");
            EditorPrefs.SetBool(ActiveKey, false);
            EditorPrefs.DeleteKey(StepKey);
            EditorPrefs.DeleteKey(TimeKey);
            EditorPrefs.DeleteKey(PreviousSceneHandleKey);
            EditorPrefs.DeleteKey(TestSceneHandleKey);

            Debug.Log("[Karachi Stream Test] Final result:\n" + result);
            EditorUtility.DisplayDialog("Karachi Sector Streaming Test", result, "OK");
        }
    }
}
