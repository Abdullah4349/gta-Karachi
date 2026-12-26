using System;
using System.Collections.Generic;
using System.IO;
using Karachi.Core;
using UnityEngine;

namespace Karachi.GeoOsm
{
    /// <summary>
    /// Helper to load baked OSM manifest &amp; sector JSON files at runtime or inside Unity Editor.
    /// Converts pre-projected Three.js sector coordinates (+Z South) to Unity (+Z North) via OsmPoint2D.ToUnity().
    /// </summary>
    public static class GeoJsonLoader
    {
        [Serializable]
        private sealed class RoadSectorData
        {
            public List<OsmRoad> roads = new List<OsmRoad>();
        }

        public static string DefaultOsmRoot => Path.Combine(Application.dataPath, "Karachi", "Data", "Osm");

        public static OsmManifest LoadManifest(string osmRoot = null)
        {
            string root = string.IsNullOrEmpty(osmRoot) ? DefaultOsmRoot : osmRoot;
            string path = Path.Combine(root, "manifest.json");
            if (!File.Exists(path))
            {
                Debug.LogError($"[GeoJsonLoader] Missing OSM manifest at {path}");
                return null;
            }
            return JsonUtility.FromJson<OsmManifest>(File.ReadAllText(path));
        }

        public static OsmSectorFile LoadSector(OsmManifestSectorEntry entry, string osmRoot = null)
        {
            if (entry == null) return null;
            string root = string.IsNullOrEmpty(osmRoot) ? DefaultOsmRoot : osmRoot;
            string fileName = $"{entry.sx}_{entry.sz}.json";
            string path = Path.Combine(root, "sectors", fileName);
            if (!File.Exists(path))
            {
                Debug.LogWarning($"[GeoJsonLoader] Sector file not found: {path}");
                return null;
            }
            return JsonUtility.FromJson<OsmSectorFile>(File.ReadAllText(path));
        }

        /// <summary>
        /// Loads only the roads array from a sector JSON. JsonUtility ignores the other
        /// large arrays, avoiding parsing buildings, POIs and land-use during route setup.
        /// </summary>
        public static List<OsmRoad> LoadRoads(OsmManifestSectorEntry entry, string osmRoot = null)
        {
            if (entry == null) return new List<OsmRoad>();
            string root = string.IsNullOrEmpty(osmRoot) ? DefaultOsmRoot : osmRoot;
            string fileName = $"{entry.sx}_{entry.sz}.json";
            string path = Path.Combine(root, "sectors", fileName);
            if (!File.Exists(path))
            {
                Debug.LogWarning($"[GeoJsonLoader] Road sector file not found: {path}");
                return new List<OsmRoad>();
            }

            var data = JsonUtility.FromJson<RoadSectorData>(File.ReadAllText(path));
            return data?.roads ?? new List<OsmRoad>();
        }

        public static List<OsmSectorFile> LoadAllSectors(string osmRoot = null)
        {
            var manifest = LoadManifest(osmRoot);
            var list = new List<OsmSectorFile>();
            if (manifest?.sectors == null) return list;
            foreach (var entry in manifest.sectors)
            {
                var sector = LoadSector(entry, osmRoot);
                if (sector != null) list.Add(sector);
            }
            return list;
        }
    }
}
