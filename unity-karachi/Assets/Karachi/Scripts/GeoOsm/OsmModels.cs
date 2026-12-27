using System;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;

namespace Karachi.GeoOsm
{
    [Serializable]
    public class OsmPoint2D
    {
        public float x;
        public float z;

        /// <summary>Converts pre-projected Three.js point (+Z South) to Unity world XZ (+Z North).</summary>
        public Vector3 ToUnity(float y = 0f) => GeoProjection.FromThreeLocal(x, z, y);
        public Vector2 ToUnityXZ() => new Vector2(x, -z);
    }

    /// <summary>
    /// One closed polygon ring. The first point may be repeated at the end in imported data;
    /// sanitization removes that duplicate before meshing.
    /// </summary>
    [Serializable]
    public class OsmPolygonRing
    {
        public List<OsmPoint2D> points = new List<OsmPoint2D>();
    }

    /// <summary>A single connected building solid: one exterior ring and zero or more courtyards.</summary>
    [Serializable]
    public class OsmBuildingPart
    {
        public List<OsmPoint2D> outer = new List<OsmPoint2D>();
        public List<OsmPolygonRing> holes = new List<OsmPolygonRing>();
    }

    [Serializable]
    public class OsmRoad
    {
        public string id;
        public string name;
        public string highway;
        public float width = 8.5f;
        public int lanes = 2;
        public bool oneway;
        public int onewayDir; // 1 forward, -1 reverse, 0 two-way
        public string surface;
        public bool bridge;
        public bool tunnel;
        public int layer;
        public List<OsmPoint2D> points = new List<OsmPoint2D>();
        public float minX, maxX, minZ, maxZ;
        public string source;
    }

    [Serializable]
    public class OsmLinearFeature
    {
        public string id;
        public string name;
        public string kind;
        public float width;
        public List<OsmPoint2D> points = new List<OsmPoint2D>();
        public float minX, maxX, minZ, maxZ;
        public string source;
    }

    [Serializable]
    public class OsmBuilding
    {
        public string id;
        public float x;
        public float z;
        public float w;
        public float d;
        public float rotationY;

        // Legacy field retained for all already-committed sector JSON files.
        // OSM source height is in metres; new exports also populate heightMeters explicitly.
        public float h = 11f;
        public float heightMeters;
        public float minHeightMeters;
        public float roofHeightMeters;
        public float baseElevationMeters;
        public string roofShape = "flat";

        // Legacy single-ring footprint. Used only when parts is empty.
        public List<OsmPoint2D> polygon = new List<OsmPoint2D>();

        // Preferred representation: multiple disconnected solids with optional courtyard rings.
        public List<OsmBuildingPart> parts = new List<OsmBuildingPart>();

        public string buildingType;
        public string styleHint;
        public string source;

        public Vector3 CenterUnity(float y = 0f) => GeoProjection.FromThreeLocal(x, z, y);
    }

    [Serializable]
    public class OsmPolygonFeature
    {
        public string id;
        public string name;
        public string kind;
        public List<OsmPoint2D> polygon = new List<OsmPoint2D>();
    }

    [Serializable]
    public class OsmPoi
    {
        public string id;
        public string name;
        public string kind;
        public float x;
        public float z;

        public Vector3 PositionUnity(float y = 0f) => GeoProjection.FromThreeLocal(x, z, y);
    }

    [Serializable]
    public class OsmSectorFile
    {
        public int sx;
        public int sz;
        public List<OsmRoad> roads = new List<OsmRoad>();
        public List<OsmBuilding> buildings = new List<OsmBuilding>();
        public List<OsmPolygonFeature> parks = new List<OsmPolygonFeature>();
        public List<OsmPolygonFeature> water = new List<OsmPolygonFeature>();
        public List<OsmPolygonFeature> landuse = new List<OsmPolygonFeature>();
        public List<OsmLinearFeature> railways = new List<OsmLinearFeature>();
        public List<OsmLinearFeature> waterways = new List<OsmLinearFeature>();
        public List<OsmLinearFeature> coastlines = new List<OsmLinearFeature>();
        public List<OsmPoi> pois = new List<OsmPoi>();

        /// <summary>Unity sector Z flips sign because Three.js +Z is south.</summary>
        public Vector2Int UnitySectorCoord => new Vector2Int(sx, -sz);
    }

    /// <summary>Compact road-only sector payload generated for runtime StreamingAssets builds.</summary>
    [Serializable]
    public class OsmRoadSectorData
    {
        public List<OsmRoad> roads = new List<OsmRoad>();
    }

    [Serializable]
    public class OsmManifestSectorEntry
    {
        public string key;
        public int sx;
        public int sz;
        public string path;
        public int roads;
        public int roadFragments;
        public int buildings;
        public int parks;
        public int water;
        public int landuse;
        public int railways;
        public int railwayFragments;
        public int waterways;
        public int waterwayFragments;
        public int coastlines;
        public int coastlineFragments;
        public int pois;
    }

    [Serializable]
    public class OsmManifestTotals
    {
        // Distinct source feature counts.
        public int roads;
        // Clipped sector payload fragment counts, which may exceed distinct source counts.
        public int roadFragments;
        public int railwayFragments;
        public int waterwayFragments;
        public int coastlineFragments;
        public int buildings;
        public int parks;
        public int water;
        public int landuse;
        public int railways;
        public int waterways;
        public int coastlines;
        public int pois;
        public int sectors;
    }

    [Serializable]
    public class OsmManifest
    {
        public int version;
        public string source;
        public string license;
        public string extractedAt;
        public float worldGeoScale;
        public float sectorSize;
        public OsmManifestTotals totals;
        public List<OsmManifestSectorEntry> sectors = new List<OsmManifestSectorEntry>();
    }
}
