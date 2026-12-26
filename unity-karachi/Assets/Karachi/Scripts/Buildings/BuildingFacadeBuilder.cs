using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using Karachi.Core;

namespace Karachi.Buildings
{
    /// <summary>
    /// Builds lightweight, deterministic exterior facade details as combined meshes.
    /// These details are visual only; static footprint collision remains in BuildingColliderBuilder.
    /// </summary>
    public static class BuildingFacadeBuilder
    {
        private sealed class MeshData
        {
            public readonly List<Vector3> vertices = new List<Vector3>();
            public readonly List<Vector2> uvs = new List<Vector2>();
            public readonly List<int> triangles = new List<int>();
        }

        public static Mesh Build(BuildingGeometry geometry, BuildingStyleProfile profile, string meshName)
        {
            var mesh = new Mesh { name = meshName };
            if (geometry == null || profile == null) return mesh;
            var data = new MeshData();
            int stable = StableHash(geometry.Id);
            float scale = GeoProjection.WorldGeoScale;
            float floorHeight = Mathf.Max(0.3f * scale, profile.floorHeight * scale);
            float windowWidth = profile.windowWidth * scale;
            float windowHeightUnits = profile.windowHeight * scale;
            float windowSpacing = Mathf.Max(1.5f * scale, profile.windowSpacing * scale);
            float windowSill = profile.windowSillHeight * scale;
            float shopfrontHeight = profile.shopfrontHeight * scale;
            float balconyDepth = profile.balconyDepth * scale;
            float balconyRailHeight = profile.balconyRailHeight * scale;
            float parapetHeight = profile.parapetHeight * scale;

            for (int p = 0; p < geometry.Parts.Count; p++)
            {
                var outer = geometry.Parts[p].Outer;
                if (outer == null || outer.Count < 3) continue;

                for (int edgeIndex = 0; edgeIndex < outer.Count; edgeIndex++)
                {
                    Vector2 a = outer[edgeIndex];
                    Vector2 b = outer[(edgeIndex + 1) % outer.Count];
                    Vector2 edge = b - a;
                    float length = edge.magnitude;
                    if (length < 3.5f * scale) continue;

                    Vector2 tangent = edge / length;
                    Vector2 outward = new Vector2(-tangent.y, tangent.x);
                    int windows = Mathf.Max(1, Mathf.FloorToInt((length - 1.2f * scale) / windowSpacing));
                    float spacing = length / (windows + 1);
                    float facadeTop = geometry.BaseY + geometry.Height - geometry.RoofHeight;
                    int floors = Mathf.Clamp(Mathf.FloorToInt((facadeTop - geometry.BaseY - geometry.MinHeight) /
                        floorHeight), 1, 32);

                    for (int window = 0; window < windows; window++)
                    {
                        int windowSeed = stable + edgeIndex * 31 + window * 17;
                        // Stable small variation: omit selected windows to avoid repeated procedural grids.
                        if (!profile.enableWindows || (windowSeed & 7) == 0) continue;
                        float along = spacing * (window + 1);
                        Vector2 center = a + tangent * along + outward * (0.025f * scale);
                        float width = Mathf.Min(windowWidth, spacing * 0.58f);

                        for (int floor = 0; floor < floors; floor++)
                        {
                            float bottom;
                            float windowHeight;
                            float facadeWindowWidth = width;
                            bool shopfront = profile.category == BuildingCategory.Commercial &&
                                floor == 0 && profile.enableShopfronts;
                            if (shopfront)
                            {
                                bottom = geometry.BaseY + geometry.MinHeight + 0.15f * scale;
                                windowHeight = Mathf.Min(shopfrontHeight,
                                    Mathf.Max(0.5f * scale, facadeTop - bottom - 0.15f * scale));
                                facadeWindowWidth = Mathf.Min(width * 1.5f, spacing * 0.8f);
                            }
                            else
                            {
                                bottom = geometry.BaseY + geometry.MinHeight +
                                    floor * floorHeight + windowSill;
                                windowHeight = windowHeightUnits;
                            }

                            if (bottom + windowHeight > facadeTop - 0.08f * scale) continue;
                            AddWindow(data, center, tangent, outward, facadeWindowWidth, windowHeight, bottom);

                            if (!shopfront && profile.enableBalconies && profile.balconyEveryFloors > 0 &&
                                floor > 0 && floor % profile.balconyEveryFloors == 0 &&
                                ((windowSeed + floor * 13) & 3) == 0)
                            {
                                AddBalcony(data, center, tangent, outward, facadeWindowWidth, bottom - 0.08f * scale,
                                    balconyDepth, balconyRailHeight);
                            }
                        }
                    }

                    if (profile.enableParapets && geometry.RoofType == BuildingRoofType.Flat &&
                        parapetHeight > 0.02f * scale)
                    {
                        AddParapet(data, a, b, outward,
                            geometry.BaseY + geometry.Height - parapetHeight,
                            parapetHeight);
                    }
                }
            }

            if (data.vertices.Count == 0) return mesh;
            mesh.indexFormat = data.vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.SetVertices(data.vertices);
            mesh.SetUVs(0, data.uvs);
            mesh.SetTriangles(data.triangles, 0, true);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static void AddWindow(MeshData data, Vector2 center, Vector2 tangent, Vector2 outward,
            float width, float height, float bottomY)
        {
            Vector2 left = center - tangent * (width * 0.5f);
            Vector2 right = center + tangent * (width * 0.5f);
            AddQuad(data,
                new Vector3(left.x, bottomY, left.y),
                new Vector3(right.x, bottomY, right.y),
                new Vector3(right.x, bottomY + height, right.y),
                new Vector3(left.x, bottomY + height, left.y));
        }

        private static void AddBalcony(MeshData data, Vector2 center, Vector2 tangent, Vector2 outward,
            float width, float baseY, float depth, float railHeight)
        {
            if (depth <= 0.02f || railHeight <= 0.02f) return;
            Vector2 left = center - tangent * (width * 0.5f);
            Vector2 right = center + tangent * (width * 0.5f);
            Vector2 outerLeft = left + outward * depth;
            Vector2 outerRight = right + outward * depth;
            float slab = 0.10f * GeoProjection.WorldGeoScale;
            AddQuad(data,
                new Vector3(left.x, baseY, left.y),
                new Vector3(right.x, baseY, right.y),
                new Vector3(outerRight.x, baseY, outerRight.y),
                new Vector3(outerLeft.x, baseY, outerLeft.y));
            AddQuad(data,
                new Vector3(outerLeft.x, baseY + slab, outerLeft.y),
                new Vector3(outerRight.x, baseY + slab, outerRight.y),
                new Vector3(outerRight.x, baseY + slab + railHeight, outerRight.y),
                new Vector3(outerLeft.x, baseY + slab + railHeight, outerLeft.y));
        }

        private static void AddParapet(MeshData data, Vector2 a, Vector2 b, Vector2 outward,
            float baseY, float height)
        {
            Vector2 offset = outward * 0.025f * GeoProjection.WorldGeoScale;
            Vector2 a0 = a + offset;
            Vector2 b0 = b + offset;
            AddQuad(data,
                new Vector3(a0.x, baseY, a0.y),
                new Vector3(b0.x, baseY, b0.y),
                new Vector3(b0.x, baseY + height, b0.y),
                new Vector3(a0.x, baseY + height, a0.y));
        }

        private static void AddQuad(MeshData data, Vector3 a, Vector3 b, Vector3 c, Vector3 d)
        {
            int start = data.vertices.Count;
            data.vertices.Add(a); data.vertices.Add(b); data.vertices.Add(c); data.vertices.Add(d);
            data.uvs.Add(new Vector2(0f, 0f));
            data.uvs.Add(new Vector2(1f, 0f));
            data.uvs.Add(new Vector2(1f, 1f));
            data.uvs.Add(new Vector2(0f, 1f));
            data.triangles.Add(start); data.triangles.Add(start + 1); data.triangles.Add(start + 2);
            data.triangles.Add(start); data.triangles.Add(start + 2); data.triangles.Add(start + 3);
        }

        private static int StableHash(string value)
        {
            unchecked
            {
                int hash = 17;
                string source = value ?? string.Empty;
                for (int i = 0; i < source.Length; i++) hash = hash * 31 + source[i];
                return hash;
            }
        }
    }
}
