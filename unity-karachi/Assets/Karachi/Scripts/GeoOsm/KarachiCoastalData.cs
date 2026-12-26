using System;
using System.Collections.Generic;
using System.Linq;
using Karachi.Core;
using UnityEngine;
using Unity.Scripting.LifecycleManagement;

namespace Karachi.GeoOsm
{
    public sealed class CoastalWaterBody
    {
        public string id;
        public string name;
        public float depth;
        public Vector2[] polygonXZ;
        public float minX, maxX, minZ, maxZ;
    }

    /// <summary>
    /// Real Arabian Sea coastline spline and 6 harbour/creek water polygons in Unity world space (+Z North).
    /// South of the coastline (z &lt;= GetCoastlineZ(x)) is the Arabian Sea.
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class KarachiCoastalData
    {
        public const float WaterSurfaceY = -0.35f;

        private static readonly (double lat, double lng)[] CoastlineWgs84 =
        {
            (24.8260, 66.9350), (24.8170, 66.9680), (24.8105, 66.9760), (24.8155, 66.9870),
            (24.8210, 66.9990), (24.8135, 67.0085), (24.8065, 67.0175), (24.7975, 67.0285),
            (24.7905, 67.0385), (24.7830, 67.0490), (24.7765, 67.0595), (24.7695, 67.0790),
            (24.7680, 67.1080), (24.7740, 67.1520), (24.7620, 67.2250), (24.7560, 67.3050)
        };

        public static readonly Vector2[] CoastlineUnityXZ;
        public static readonly CoastalWaterBody[] WaterBodies;

        static KarachiCoastalData()
        {
            CoastlineUnityXZ = CoastlineWgs84
                .Select(c =>
                {
                    var p = GeoProjection.Wgs84ToUnity(c.lat, c.lng);
                    return new Vector2(p.x, p.z);
                })
                .OrderBy(p => p.x)
                .ToArray();

            WaterBodies = new[]
            {
                Build("water_karachi_harbour", "Karachi Harbour & Manora Channel", 1.8f, new[] {
                    (24.8435, 66.9760), (24.8415, 66.9895), (24.8325, 66.9845), (24.8225, 66.9772),
                    (24.8125, 66.9742), (24.8050, 66.9705), (24.8065, 66.9600), (24.8205, 66.9595), (24.8345, 66.9655)
                }),
                Build("water_chinna_creek", "Chinna Creek Lagoon", 1.2f, new[] {
                    (24.8332, 66.9965), (24.8312, 67.0110), (24.8285, 67.0205), (24.8225, 67.0185),
                    (24.8235, 67.0070), (24.8215, 66.9985), (24.8275, 66.9945)
                }),
                Build("water_boat_basin", "Boat Basin Marina", 1.1f, new[] {
                    (24.8218, 67.0138), (24.8222, 67.0226), (24.8158, 67.0228), (24.8142, 67.0142)
                }),
                Build("water_lyari_estuary", "Lyari River Estuary", 0.9f, new[] {
                    (24.8635, 66.9858), (24.8535, 66.9852), (24.8442, 66.9835),
                    (24.8442, 66.9778), (24.8545, 66.9795), (24.8635, 66.9802)
                }),
                Build("water_gizri_creek", "Gizri Creek & DHA Marina Basin", 1.5f, new[] {
                    (24.8260, 67.0715), (24.8240, 67.0920), (24.8050, 67.0965), (24.7810, 67.0885),
                    (24.7690, 67.0840), (24.7695, 67.0735), (24.7860, 67.0730), (24.8045, 67.0695), (24.8185, 67.0685)
                }),
                Build("water_korangi_creek", "Korangi & Ibrahim Hyderi Creek", 1.6f, new[] {
                    (24.8160, 67.1140), (24.8120, 67.1560), (24.7920, 67.1680), (24.7710, 67.1520),
                    (24.7675, 67.1120), (24.7880, 67.1085), (24.8045, 67.1105)
                })
            };
        }

        private static CoastalWaterBody Build(string id, string name, float depth, (double lat, double lng)[] coords)
        {
            var poly = new Vector2[coords.Length];
            float minX = float.MaxValue, maxX = float.MinValue, minZ = float.MaxValue, maxZ = float.MinValue;
            for (int i = 0; i < coords.Length; i++)
            {
                var p = GeoProjection.Wgs84ToUnity(coords[i].lat, coords[i].lng);
                poly[i] = new Vector2(p.x, p.z);
                if (p.x < minX) minX = p.x;
                if (p.x > maxX) maxX = p.x;
                if (p.z < minZ) minZ = p.z;
                if (p.z > maxZ) maxZ = p.z;
            }
            return new CoastalWaterBody { id = id, name = name, depth = depth, polygonXZ = poly, minX = minX, maxX = maxX, minZ = minZ, maxZ = maxZ };
        }

        /// <summary>Returns coastline Z at world X. In Unity (+Z North), positions with z &lt;= coastZ are in the Arabian Sea.</summary>
        public static float GetCoastlineZ(float x)
        {
            if (x <= CoastlineUnityXZ[0].x) return CoastlineUnityXZ[0].y;
            var last = CoastlineUnityXZ[CoastlineUnityXZ.Length - 1];
            if (x >= last.x) return last.y;
            for (int i = 0; i < CoastlineUnityXZ.Length - 1; i++)
            {
                var a = CoastlineUnityXZ[i];
                var b = CoastlineUnityXZ[i + 1];
                if (x >= a.x && x <= b.x)
                {
                    float t = (x - a.x) / Mathf.Max(0.001f, b.x - a.x);
                    return Mathf.Lerp(a.y, b.y, t);
                }
            }
            return last.y;
        }

        public static bool PointInPolygonXZ(float x, float z, Vector2[] poly)
        {
            bool inside = false;
            for (int i = 0, j = poly.Length - 1; i < poly.Length; j = i++)
            {
                float xi = poly[i].x, zi = poly[i].y;
                float xj = poly[j].x, zj = poly[j].y;
                if ((zi > z) != (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-6f) + xi)
                {
                    inside = !inside;
                }
            }
            return inside;
        }

        public static bool IsPointInCoastalWater(float x, float z, float margin = 0f)
        {
            // South of coastline (lower Z in Unity) = Arabian Sea
            if (z <= GetCoastlineZ(x) + margin) return true;
            foreach (var wb in WaterBodies)
            {
                if (x < wb.minX - margin || x > wb.maxX + margin || z < wb.minZ - margin || z > wb.maxZ + margin) continue;
                if (PointInPolygonXZ(x, z, wb.polygonXZ)) return true;
                if (margin > 0f &&
                    (PointInPolygonXZ(x + margin, z, wb.polygonXZ) ||
                     PointInPolygonXZ(x - margin, z, wb.polygonXZ) ||
                     PointInPolygonXZ(x, z + margin, wb.polygonXZ) ||
                     PointInPolygonXZ(x, z - margin, wb.polygonXZ)))
                {
                    return true;
                }
            }
            return false;
        }

        public static float GetWaterDepthAt(float x, float z)
        {
            float oceanDist = GetCoastlineZ(x) - z;
            float depth = oceanDist > 0f ? Mathf.Min(2.2f, 0.25f + oceanDist * 0.045f) : 0f;
            foreach (var wb in WaterBodies)
            {
                if (x < wb.minX || x > wb.maxX || z < wb.minZ || z > wb.maxZ) continue;
                if (PointInPolygonXZ(x, z, wb.polygonXZ)) depth = Mathf.Max(depth, wb.depth);
            }
            return depth;
        }
    }
}
