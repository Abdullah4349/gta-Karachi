using UnityEngine;

namespace Karachi.Core
{
    /// <summary>
    /// Greater Karachi geographic coordinate projection (Empress Market origin: 24.8615° N, 67.0289° E).
    /// Unity 6 left-handed convention:
    ///   +X = East  (increasing longitude)
    ///   +Y = Up
    ///   +Z = North (increasing latitude)   [browser Three.js used -Z = North, so unityZ = -threeZ]
    /// </summary>
    public static class GeoProjection
    {
        public const double OriginLat = 24.8615;
        public const double OriginLng = 67.0289;
        public const string OriginLabel = "Empress Market, Saddar, Karachi";

        public const double MetresPerDegLat = 110766.0;
        public static readonly double MetresPerDegLng =
            System.Math.Cos(OriginLat * System.Math.PI / 180.0) * 111320.0;

        public const float WorldGeoScale = 0.20f;
        public const float OpenWorldExtent = 3200f;
        // SectorSize is measured in Unity world units, not ground metres.
        // At 0.20 Unity units per metre, 500 Unity units represent 2,500 real metres.
        public const float SectorSize = 500f;

        /// <summary>Converts WGS84 lat/lng to Unity world XZ (+X East, +Z North).</summary>
        public static Vector3 Wgs84ToUnity(double lat, double lng, float y = 0f, float scale = WorldGeoScale)
        {
            float x = (float)((lng - OriginLng) * MetresPerDegLng * scale);
            float z = (float)((lat - OriginLat) * MetresPerDegLat * scale);
            return new Vector3(x, y, z);
        }

        /// <summary>Converts Unity world XZ (+X East, +Z North) back to WGS84 lat/lng.</summary>
        public static GeoCoord UnityToWgs84(Vector3 worldPos, float scale = WorldGeoScale)
        {
            double lat = OriginLat + worldPos.z / (MetresPerDegLat * scale);
            double lng = OriginLng + worldPos.x / (MetresPerDegLng * scale);
            return new GeoCoord(lat, lng);
        }

        /// <summary>Converts pre-projected browser Three.js local coordinates (+Z South) into Unity (+Z North).</summary>
        public static Vector3 FromThreeLocal(float threeX, float threeZ, float y = 0f)
        {
            return new Vector3(threeX, y, -threeZ);
        }

        /// <summary>Converts a Three.js heading (atan2(dx, dz) where +Z=South) to Unity Y-clockwise heading (atan2(dx, dz) where +Z=North).</summary>
        public static float HeadingFromThree(float threeHeadingRad)
        {
            return Mathf.PI - threeHeadingRad;
        }

        /// <summary>Forward unit vector on XZ for Unity Y-clockwise heading h (0 = North/+Z, pi/2 = East/+X).</summary>
        public static Vector3 ForwardFromHeading(float headingRad)
        {
            return new Vector3(Mathf.Sin(headingRad), 0f, Mathf.Cos(headingRad));
        }

        /// <summary>Pakistan left-hand-drive lane normal perpendicular to forward vector (left of travel direction).</summary>
        public static Vector3 LeftFromHeading(float headingRad)
        {
            return new Vector3(-Mathf.Cos(headingRad), 0f, Mathf.Sin(headingRad));
        }

        /// <summary>Right normal perpendicular to forward vector.</summary>
        public static Vector3 RightFromHeading(float headingRad)
        {
            return new Vector3(Mathf.Cos(headingRad), 0f, -Mathf.Sin(headingRad));
        }

        /// <summary>Computes Unity sector coordinates from world position (500 Unity-unit sectors, approximately 2.5km on the ground).</summary>
        public static Vector2Int WorldToSector(Vector3 worldPos)
        {
            int sx = Mathf.FloorToInt((worldPos.x + SectorSize * 0.5f) / SectorSize);
            int sz = Mathf.FloorToInt((worldPos.z + SectorSize * 0.5f) / SectorSize);
            return new Vector2Int(sx, sz);
        }
    }
}
