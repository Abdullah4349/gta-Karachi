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
                            AddWindow(data, center, tangent, outward, facadeWindowWidth, windowHeight, bottom,
                                profile.enableWindowFrames, profile.windowFrameThickness * scale);

                            if (shopfront && profile.enableShopfrontAwnings &&
                                ((windowSeed + floor * 19) & 3) != 0)
                            {
                                AddShopfrontAwning(data, center, tangent, outward, facadeWindowWidth,
                                    bottom + windowHeight, profile.shopfrontAwningProjection * scale,
                                    profile.shopfrontAwningHeight * scale);
                            }

                            if (profile.enableFacadeAcUnits && geometry.Category == BuildingCategory.Residential &&
                                floor > 0 && ((windowSeed + floor * 23) & 15) == 0)
                            {
                                Vector2 acCenter = center + tangent * (facadeWindowWidth * 0.72f) +
                                    outward * (0.12f * scale);
                                AddOrientedBox(data, acCenter, tangent, outward,
                                    bottom + windowHeight * 0.48f, 0.22f * scale, 0.18f * scale,
                                    0.18f * scale);
                            }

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

                if (profile.enableRooftopEquipment && geometry.RoofType == BuildingRoofType.Flat &&
                    geometry.RoofHeight <= 0.05f * scale &&
                    ((uint)(stable + p * 97) % 1000u) < profile.rooftopEquipmentChance * 1000f &&
                    TryGetInteriorPoint(outer, out Vector2 roofCenter) &&
                    !IsInsideAnyHole(roofCenter, geometry.Parts[p].Holes))
                {
                    float roofY = geometry.BaseY + geometry.Height;
                    float tankWidth = profile.rooftopTankRadius * 1.55f * scale;
                    float tankHeight = profile.rooftopTankHeight * scale;
                    AddOrientedBox(data, roofCenter, Vector2.right, Vector2.up,
                        roofY + tankHeight * 0.5f, tankWidth * 0.5f, tankWidth * 0.5f,
                        tankHeight * 0.5f);
                    // A narrow raised lid and two horizontal bands make the tank read as
                    // a rooftop water tank rather than an unadorned block.
                    AddOrientedBox(data, roofCenter + Vector2.up * (tankWidth * 0.05f),
                        Vector2.right, Vector2.up, roofY + tankHeight + 0.035f * scale,
                        tankWidth * 0.28f, tankWidth * 0.28f, 0.035f * scale);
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
            float width, float height, float bottomY, bool addFrame, float frameThickness)
        {
            Vector2 frontCenter = center + outward * frameThickness * 0.45f;
            float frame = addFrame
                ? Mathf.Clamp(frameThickness, 0.004f, Mathf.Min(width, height) * 0.18f)
                : 0f;
            float halfWidth = width * 0.5f;
            Vector2 left = frontCenter - tangent * halfWidth;
            Vector2 right = frontCenter + tangent * halfWidth;
            Vector3 bottomLeft = new Vector3(left.x, bottomY, left.y);
            Vector3 bottomRight = new Vector3(right.x, bottomY, right.y);
            Vector3 topRight = new Vector3(right.x, bottomY + height, right.y);
            Vector3 topLeft = new Vector3(left.x, bottomY + height, left.y);

            if (frame <= 0.001f)
            {
                AddQuad(data, bottomLeft, bottomRight, topRight, topLeft);
                return;
            }

            Vector2 innerLeft = frontCenter - tangent * (halfWidth - frame);
            Vector2 innerRight = frontCenter + tangent * (halfWidth - frame);
            float innerBottom = bottomY + frame;
            float innerTop = bottomY + height - frame;
            Vector3 innerBottomLeft = new Vector3(innerLeft.x, innerBottom, innerLeft.y);
            Vector3 innerBottomRight = new Vector3(innerRight.x, innerBottom, innerRight.y);
            Vector3 innerTopRight = new Vector3(innerRight.x, innerTop, innerRight.y);
            Vector3 innerTopLeft = new Vector3(innerLeft.x, innerTop, innerLeft.y);

            AddQuad(data, bottomLeft, bottomRight, innerBottomRight, innerBottomLeft);
            AddQuad(data, topLeft, innerTopLeft, innerTopRight, topRight);
            AddQuad(data, bottomLeft, innerBottomLeft, innerTopLeft, topLeft);
            AddQuad(data, innerBottomRight, bottomRight, topRight, innerTopRight);
            AddQuad(data, innerBottomLeft, innerBottomRight, innerTopRight, innerTopLeft);
            // A central mullion adds a visible frame rhythm without adding another renderer.
            if (height > frame * 5f)
            {
                Vector2 mullionBottom = frontCenter + outward * (frameThickness * 0.1f);
                float mullionWidth = frame * 0.45f;
                Vector2 mLeft = mullionBottom - tangent * (mullionWidth * 0.5f);
                Vector2 mRight = mullionBottom + tangent * (mullionWidth * 0.5f);
                AddQuad(data,
                    new Vector3(mLeft.x, innerBottom, mLeft.y),
                    new Vector3(mRight.x, innerBottom, mRight.y),
                    new Vector3(mRight.x, innerTop, mRight.y),
                    new Vector3(mLeft.x, innerTop, mLeft.y));
            }
        }

        private static void AddShopfrontAwning(
            MeshData data, Vector2 center, Vector2 tangent, Vector2 outward,
            float width, float y, float projection, float thickness)
        {
            if (projection <= 0.001f || thickness <= 0.001f) return;
            Vector2 front = center + outward * (0.05f * GeoProjection.WorldGeoScale);
            Vector2 backLeft = front - tangent * (width * 0.5f);
            Vector2 backRight = front + tangent * (width * 0.5f);
            Vector2 outerLeft = backLeft + outward * projection;
            Vector2 outerRight = backRight + outward * projection;
            float frontY = y + thickness * 0.25f;
            float outerY = y - thickness * 0.35f;

            AddQuad(data,
                new Vector3(backLeft.x, frontY, backLeft.y),
                new Vector3(backRight.x, frontY, backRight.y),
                new Vector3(outerRight.x, outerY, outerRight.y),
                new Vector3(outerLeft.x, outerY, outerLeft.y));
            AddQuad(data,
                new Vector3(outerLeft.x, outerY, outerLeft.y),
                new Vector3(outerRight.x, outerY, outerRight.y),
                new Vector3(outerRight.x, outerY - thickness, outerRight.y),
                new Vector3(outerLeft.x, outerY - thickness, outerLeft.y));
        }

        private static void AddOrientedBox(
            MeshData data, Vector2 center, Vector2 tangent, Vector2 outward,
            float centerY, float halfWidth, float halfDepth, float halfHeight)
        {
            Vector2 a = center - tangent * halfWidth - outward * halfDepth;
            Vector2 b = center + tangent * halfWidth - outward * halfDepth;
            Vector2 c = center + tangent * halfWidth + outward * halfDepth;
            Vector2 d = center - tangent * halfWidth + outward * halfDepth;
            Vector3 a0 = new Vector3(a.x, centerY - halfHeight, a.y);
            Vector3 b0 = new Vector3(b.x, centerY - halfHeight, b.y);
            Vector3 c0 = new Vector3(c.x, centerY - halfHeight, c.y);
            Vector3 d0 = new Vector3(d.x, centerY - halfHeight, d.y);
            Vector3 a1 = new Vector3(a.x, centerY + halfHeight, a.y);
            Vector3 b1 = new Vector3(b.x, centerY + halfHeight, b.y);
            Vector3 c1 = new Vector3(c.x, centerY + halfHeight, c.y);
            Vector3 d1 = new Vector3(d.x, centerY + halfHeight, d.y);

            AddQuad(data, a0, b0, c0, d0);
            AddQuad(data, d1, c1, b1, a1);
            AddQuad(data, a0, d0, d1, a1);
            AddQuad(data, b0, b1, c1, c0);
            AddQuad(data, a0, a1, b1, b0);
            AddQuad(data, d0, c0, c1, d1);
        }

        private static bool TryGetInteriorPoint(IList<Vector2> ring, out Vector2 point)
        {
            point = Vector2.zero;
            if (ring == null || ring.Count < 3) return false;
            float areaTwice = 0f;
            Vector2 weighted = Vector2.zero;
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[(i + 1) % ring.Count];
                float cross = a.x * b.y - b.x * a.y;
                areaTwice += cross;
                weighted += (a + b) * cross;
            }
            if (Mathf.Abs(areaTwice) < 0.0001f) return false;
            point = weighted / (3f * areaTwice);
            return PointInRing(point, ring);
        }

        private static bool IsInsideAnyHole(Vector2 point, IList<List<Vector2>> holes)
        {
            if (holes == null) return false;
            for (int i = 0; i < holes.Count; i++)
                if (PointInRing(point, holes[i])) return true;
            return false;
        }

        private static bool PointInRing(Vector2 point, IList<Vector2> ring)
        {
            bool inside = false;
            for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[j];
                bool crosses = ((a.y > point.y) != (b.y > point.y)) &&
                    point.x < (b.x - a.x) * (point.y - a.y) /
                    ((b.y - a.y) == 0f ? 0.000001f : b.y - a.y) + a.x;
                if (crosses) inside = !inside;
            }
            return inside;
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
