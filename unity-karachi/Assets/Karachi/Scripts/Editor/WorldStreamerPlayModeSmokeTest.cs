using System;
using System.Collections.Generic;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>
    /// Runs a sector load/unload/rebind cycle in a temporary additive scene.
    /// It does not modify or save the user's active scene.
    /// </summary>
    [InitializeOnLoad]
    public static class WorldStreamerPlayModeSmokeTest
    {
        private const string ActiveKey = "Karachi.Buildings.StreamTest.Active";
        private const string StepKey = "Karachi.Buildings.StreamTest.Step";
        private const string TimeKey = "Karachi.Buildings.StreamTest.Time";
        private const string ResultKey = "Karachi.Buildings.StreamTest.Result";
        private const string PreviousSceneKey = "Karachi.Buildings.StreamTest.PreviousScene";
        private const string RootName = "__Karachi_StreamTest_Root";
        private const string PlayerName = "__Karachi_StreamTest_Player";

        static WorldStreamerPlayModeSmokeTest()
        {
            EditorApplication.update -= Tick;
            EditorApplication.update += Tick;
            EditorApplication.playModeStateChanged -= OnPlayModeChanged;
            EditorApplication.playModeStateChanged += OnPlayModeChanged;
        }

        [MenuItem("Tools/Karachi/9. Run Sector Streaming Cycle Test (Play Mode)")]
        public static void Run()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog("Karachi Stream Test", "Exit Play Mode before starting this test.", "OK");
                return;
            }
            if (EditorPrefs.GetBool(ActiveKey, false))
            {
                EditorUtility.DisplayDialog("Karachi Stream Test", "A streaming test is already active.", "OK");
                return;
            }

            Scene previous = EditorSceneManager.GetActiveScene();
            EditorPrefs.SetInt(PreviousSceneKey, previous.handle);
            EditorPrefs.SetString(ResultKey, string.Empty);
            EditorPrefs.SetInt(StepKey, 0);

            Scene testScene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Additive);
            EditorSceneManager.SetActiveScene(testScene);

            int buildingLayer = LayerMask.NameToLayer("Buildings");
            var template = new GameObject("__Karachi_StreamTest_Template");
            var details = new GameObject("DetailProps");
            details.transform.SetParent(template.transform, false);
            var detail = GameObject.CreatePrimitive(PrimitiveType.Cube);
            detail.name = "DetailProxy";
            detail.transform.SetParent(details.transform, false);
            var detailRenderer = detail.GetComponent<Renderer>();
            if (detailRenderer != null) detailRenderer.enabled = false;

            var colliders = new GameObject("BuildingColliders");
            colliders.transform.SetParent(template.transform, false);
            var collisionProxy = GameObject.CreatePrimitive(PrimitiveType.Cube);
            collisionProxy.name = "CollisionProxy";
            collisionProxy.transform.SetParent(colliders.transform, false);
            var collisionRenderer = collisionProxy.GetComponent<Renderer>();
            if (collisionRenderer != null) collisionRenderer.enabled = false;
            if (buildingLayer >= 0)
            {
                details.layer = buildingLayer;
                detail.layer = buildingLayer;
                colliders.layer = buildingLayer;
                collisionProxy.layer = buildingLayer;
            }
            template.SetActive(false);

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
                entries.Add(new WorldStreamer.SectorPrefabEntry
                {
                    coord = new Vector2Int(x, 0),
                    prefab = template
                });
            streamer.sectorPrefabs = entries;

            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
            EditorPrefs.SetBool(ActiveKey, true);
            Debug.Log("[Karachi Stream Test] Temporary scene created. Starting Play Mode checks.");
            EditorApplication.EnterPlaymode();
        }

        private static void Tick()
        {
            if (!EditorApplication.isPlaying || !EditorPrefs.GetBool(ActiveKey, false))
                return;

            int step = EditorPrefs.GetInt(StepKey, 0);
            if (EditorApplication.timeSinceStartup - EditorPrefs.GetFloat(TimeKey, 0f) < 0.75)
                return;

            try
            {
                GameObject root = GameObject.Find(RootName);
                GameObject player = GameObject.Find(PlayerName);
                if (root == null || player == null)
                {
                    Add("FAIL: temporary root or player disappeared.");
                    ExitPlayMode();
                    return;
                }

                if (step == 0)
                {
                    Check(FindSector(root, "Sector_0_0") != null, "Near sector loaded");
                    Check(FindSector(root, "Sector_2_0") != null, "Mid sector loaded");
                    Check(FindSector(root, "Sector_3_0") != null, "Far sector loaded");
                    Check(FindSector(root, "Sector_4_0") == null, "outside-radius sector remains unloaded");
                    Check(GroupActive(root, "Sector_0_0", "BuildingColliders"), "Near colliders active");
                    Check(GroupActive(root, "Sector_0_0", "DetailProps"), "Near detail props active");
                    Check(GroupActive(root, "Sector_2_0", "BuildingColliders"), "Mid colliders active");
                    Check(!GroupActive(root, "Sector_2_0", "DetailProps"), "Mid detail props inactive");
                    Check(!GroupActive(root, "Sector_3_0", "BuildingColliders"), "Far colliders inactive");
                    CheckUnique(root, "initial load");
                    player.transform.position = new Vector3(1000f, 0f, 0f);
                    Advance(1);
                    return;
                }

                if (step == 1)
                {
                    Check(FindSector(root, "Sector_4_0") != null, "new sector loads after boundary crossing");
                    Check(FindSector(root, "Sector_-3_0") == null, "distant sector unloads after boundary crossing");
                    CheckUnique(root, "first crossing");
                    player.transform.position = Vector3.zero;
                    Advance(2);
                    return;
                }

                if (step == 2)
                {
                    Check(FindSector(root, "Sector_-3_0") != null, "return crossing reloads previous sector");
                    Check(FindSector(root, "Sector_4_0") == null, "return crossing unloads distant sector");
                    CheckUnique(root, "return crossing");

                    var streamer = root.GetComponent<WorldStreamer>();
                    if (streamer != null)
                    {
                        for (int i = streamer.sectorPrefabs.Count - 1; i >= 0; i--)
                            if (streamer.sectorPrefabs[i].coord == new Vector2Int(-3, 0))
                                streamer.sectorPrefabs.RemoveAt(i);
                        streamer.RebuildPrefabMap();
                    }
                    Advance(3);
                    return;
                }

                if (step == 3)
                {
                    Check(FindSector(root, "Sector_-3_0") == null, "runtime rebind removes unbound sector instance");
                    var streamer = root.GetComponent<WorldStreamer>();
                    if (streamer != null) UnityEngine.Object.Destroy(streamer);
                    Advance(4);
                    return;
                }

                if (step == 4)
                {
                    Check(CountSectorRoots(root) == 0, "streamer teardown destroys all owned sector instances");
                    Add("Completed load, boundary crossing, unload, reload, rebind and teardown.");
                    ExitPlayMode();
                }
            }
            catch (Exception exception)
            {
                Add("FAIL: " + exception);
                ExitPlayMode();
            }
        }

        private static void Check(bool condition, string message)
        {
            Add((condition ? "PASS: " : "FAIL: ") + message);
        }

        private static void CheckUnique(GameObject root, string phase)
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
            Transform result = root.transform.Find(name);
            return result != null ? result.gameObject : null;
        }

        private static bool GroupActive(GameObject root, string sector, string group)
        {
            GameObject instance = FindSector(root, sector);
            if (instance == null) return false;
            Transform child = instance.transform.Find(group);
            return child != null && child.gameObject.activeSelf;
        }

        private static void Advance(int step)
        {
            EditorPrefs.SetInt(StepKey, step);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
        }

        private static void Add(string message)
        {
            string current = EditorPrefs.GetString(ResultKey, string.Empty);
            EditorPrefs.SetString(ResultKey, string.IsNullOrEmpty(current) ? message : current + "\n" + message);
            Debug.Log("[Karachi Stream Test] " + message);
        }

        private static void ExitPlayMode()
        {
            EditorPrefs.SetInt(StepKey, 99);
            EditorPrefs.SetFloat(TimeKey, (float)EditorApplication.timeSinceStartup);
            EditorApplication.ExitPlaymode();
        }

        private static void OnPlayModeChanged(PlayModeStateChange state)
        {
            if (state != PlayModeStateChange.EnteredEditMode || !EditorPrefs.GetBool(ActiveKey, false))
                return;

            int previousHandle = EditorPrefs.GetInt(PreviousSceneKey, -1);
            Scene previous = previousHandle >= 0 ? SceneManager.GetSceneByHandle(previousHandle) : default;
            if (previous.IsValid() && previous.isLoaded)
                EditorSceneManager.SetActiveScene(previous);

            GameObject root = GameObject.Find(RootName);
            if (root != null)
            {
                Scene testScene = root.scene;
                if (testScene.IsValid() && testScene.isLoaded)
                    EditorSceneManager.CloseScene(testScene, true);
            }

            string result = EditorPrefs.GetString(ResultKey, "FAIL: Play Mode exited before the test completed.");
            EditorPrefs.SetBool(ActiveKey, false);
            EditorPrefs.DeleteKey(StepKey);
            EditorPrefs.DeleteKey(TimeKey);
            EditorPrefs.DeleteKey(PreviousSceneKey);
            Debug.Log("[Karachi Stream Test] Final result:\n" + result);
            EditorUtility.DisplayDialog("Karachi Sector Streaming Test", result, "OK");
        }
    }
}