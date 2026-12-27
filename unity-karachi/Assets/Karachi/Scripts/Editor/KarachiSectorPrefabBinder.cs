using System;
using System.Collections.Generic;
using System.Globalization;
using Karachi.Core;
using Karachi.GeoOsm;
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

        [MenuItem("Tools/Karachi/7. Validate Sector Prefab Coverage")]
        public static void ValidateCoverageMenu()
        {
            string report = BuildCoverageReport(out _, out _, out _, out _, out _);
            Debug.Log("[KarachiSectorBinder] " + report);
            EditorUtility.DisplayDialog("Karachi Sector Coverage", report, "OK");
        }

        [MenuItem("Tools/Karachi/6. Create & Bind World Streamer")]
        public static void CreateAndBind()
        {
            var guids = AssetDatabase.FindAssets("t:Prefab", new[] { SectorPrefabFolder });
            var entries = new List<WorldStreamer.SectorPrefabEntry>();
            var seen = new HashSet<Vector2Int>();
            int duplicateCount = 0;
            int invalidCount = 0;

            foreach (string guid in guids)
            {
                string assetPath = AssetDatabase.GUIDToAssetPath(guid);
                string assetName = System.IO.Path.GetFileNameWithoutExtension(assetPath);
                if (!TryParseSectorName(assetName, out var coord)) continue;

                var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
                if (prefab == null) { invalidCount++; continue; }
                if (!seen.Add(coord)) { duplicateCount++; continue; }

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

            var streamer = UnityEngine.Object.FindAnyObjectByType<WorldStreamer>();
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

            string coverage = BuildCoverageReport(out int expectedCount, out int missingCount,
                out int extraCount, out int manifestDuplicates, out _);
            string summary = "Bound " + entries.Count + " prefabs to " + target.name + ". " +
                coverage + " Duplicate prefab files skipped: " + duplicateCount +
                ". Invalid prefab assets: " + invalidCount +
                ". Duplicate manifest coordinates: " + manifestDuplicates + ".";
            Debug.Log("[KarachiSectorBinder] " + summary +
                " Assign the player Transform in the WorldStreamer Inspector before Play mode.");
            if (missingCount > 0 || extraCount > 0 || duplicateCount > 0 || invalidCount > 0 || manifestDuplicates > 0)
                Debug.LogWarning("[KarachiSectorBinder] Sector prefab coverage is incomplete. Rebake all manifest sectors and validate again.");
            EditorUtility.DisplayDialog(
                "Karachi World Streamer",
                summary + "\n\n" +
                "Select KarachiWorldStreamer and assign Player Transform in the Inspector before pressing Play.",
                "OK");
        }

        private static string BuildCoverageReport(
            out int expectedCount,
            out int missingCount,
            out int extraCount,
            out int manifestDuplicates,
            out int duplicatePrefabs)
        {
            expectedCount = 0;
            missingCount = 0;
            extraCount = 0;
            manifestDuplicates = 0;
            duplicatePrefabs = 0;

            var manifest = GeoJsonLoader.LoadManifest();
            if (manifest?.sectors == null)
                return "OSM manifest is missing; sector coverage cannot be verified.";

            var expected = new HashSet<Vector2Int>();
            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                var entry = manifest.sectors[i];
                var coord = new Vector2Int(entry.sx, -entry.sz);
                if (!expected.Add(coord)) manifestDuplicates++;
            }
            expectedCount = expected.Count;

            var actual = new HashSet<Vector2Int>();
            var extraPrefabDetails = new List<string>();
            var guids = AssetDatabase.FindAssets("t:Prefab", new[] { SectorPrefabFolder });
            for (int i = 0; i < guids.Length; i++)
            {
                string assetPath = AssetDatabase.GUIDToAssetPath(guids[i]);
                string name = System.IO.Path.GetFileNameWithoutExtension(assetPath);
                if (!TryParseSectorName(name, out var coord)) continue;

                if (!actual.Add(coord))
                    duplicatePrefabs++;

                if (!expected.Contains(coord))
                {
                    extraPrefabDetails.Add(
                        name + " (x=" + coord.x + ", z=" + coord.y + ") at " + assetPath);
                }
            }

            foreach (var coord in expected)
                if (!actual.Contains(coord)) missingCount++;
            foreach (var coord in actual)
                if (!expected.Contains(coord)) extraCount++;

            string report = "Manifest sectors: " + expectedCount +
                ". Prefabs found: " + actual.Count +
                ". Missing: " + missingCount +
                ". Extra: " + extraCount +
                ". Duplicate prefab coordinates: " + duplicatePrefabs + ".";

            if (extraPrefabDetails.Count > 0)
                report += "\\nExtra prefab details:\\n - " + string.Join("\\n - ", extraPrefabDetails);

            return report;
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
