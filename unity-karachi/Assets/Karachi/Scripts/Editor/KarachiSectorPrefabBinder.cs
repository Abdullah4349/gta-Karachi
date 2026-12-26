using System;
using System.Collections.Generic;
using System.Globalization;
using Karachi.Core;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Creates or configures the scene WorldStreamer and binds every baked sector prefab
    /// using the Unity sector coordinates encoded in its prefab name.
    /// </summary>
    public static class KarachiSectorPrefabBinder
    {
        private const string SectorPrefabFolder = "Assets/Karachi/Prefabs/Sectors";
        private const string CityDatabasePath = "Assets/Karachi/ScriptableObjects/KarachiCityDatabase.asset";

        [MenuItem("Tools/Karachi/6. Create & Bind World Streamer")]
        public static void CreateAndBind()
        {
            var guids = AssetDatabase.FindAssets("t:Prefab", new[] { SectorPrefabFolder });
            var entries = new List<WorldStreamer.SectorPrefabEntry>();
            var seen = new HashSet<Vector2Int>();

            foreach (string guid in guids)
            {
                string assetPath = AssetDatabase.GUIDToAssetPath(guid);
                string assetName = System.IO.Path.GetFileNameWithoutExtension(assetPath);
                if (!TryParseSectorName(assetName, out var coord)) continue;

                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
                if (prefab == null || !seen.Add(coord)) continue;

                entries.Add(new WorldStreamer.SectorPrefabEntry
                {
                    coord = coord,
                    prefab = prefab
                });
            }

            entries.Sort((a, b) =>
            {
                int x = a.coord.x.CompareTo(b.coord.x);
                return x != 0 ? x : a.coord.y.CompareTo(b.coord.y);
            });

            if (entries.Count == 0)
            {
                EditorUtility.DisplayDialog(
                    "Karachi World Streamer",
                    "No Sector_x_z.prefab files were found in " + SectorPrefabFolder +
                    ". Bake the OSM sectors first, then run this command again.",
                    "OK");
                return;
            }

            var streamer = UnityEngine.Object.FindFirstObjectByType<WorldStreamer>();
            GameObject target;
            if (streamer == null)
            {
                target = new GameObject("KarachiWorldStreamer");
                Undo.RegisterCreatedObjectUndo(target, "Create Karachi World Streamer");
                streamer = Undo.AddComponent<WorldStreamer>(target);
            }
            else
            {
                target = streamer.gameObject;
                Undo.RecordObject(streamer, "Bind Karachi Sector Prefabs");
            }

            streamer.sectorPrefabs = entries;
            if (streamer.sectorsRoot == null) streamer.sectorsRoot = target.transform;
            if (streamer.cityDatabase == null)
            {
                streamer.cityDatabase = AssetDatabase.LoadAssetAtPath<CityDatabaseSO>(CityDatabasePath);
            }

            EditorUtility.SetDirty(streamer);
            EditorSceneManager.MarkSceneDirty(target.scene);
            Selection.activeGameObject = target;

            Debug.Log($"[KarachiSectorBinder] Bound {entries.Count} sector prefabs to {target.name}. " +
                      "Assign the player Transform in the WorldStreamer Inspector before Play mode.");
            EditorUtility.DisplayDialog(
                "Karachi World Streamer",
                $"Successfully bound {entries.Count} sector prefabs.\n\n" +
                "Select KarachiWorldStreamer and assign Player Transform in the Inspector before pressing Play.",
                "OK");
        }

        private static bool TryParseSectorName(string assetName, out Vector2Int coord)
        {
            coord = default;
            if (!assetName.StartsWith("Sector_", StringComparison.Ordinal)) return false;

            string[] parts = assetName.Substring("Sector_".Length).Split('_');
            if (parts.Length != 2 ||
                !int.TryParse(parts[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out int x) ||
                !int.TryParse(parts[1], NumberStyles.Integer, CultureInfo.InvariantCulture, out int unityZ))
            {
                return false;
            }

            coord = new Vector2Int(x, unityZ);
            return true;
        }
    }
}
