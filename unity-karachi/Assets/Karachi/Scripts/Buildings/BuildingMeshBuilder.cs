using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Karachi.Buildings
{
    /// <summary>Builds closed, consistently wound building meshes from sanitized OSM polygon topology.</summary>
    public static class BuildingMeshBuilder
    {
        private struct RoofProfile
        {
            public bool Enabled;
            public bool Hipped;
            public bool Gabled;
            public Vector2 AxisU;
            public Vector2 AxisV;
            public float MinU;
            public float MaxU;
            public float CenterU;
            public float CenterV;
            public float HalfU;
            public float HalfV;
            public float Height;
        }

        private sealed class VertexData
        {
            public readonly List<Vector3> Vertices = new List<Vector3>();
            public readonly List<Vector2> Uvs = new List<Vector2>();
            public readonly List<int> Triangles = new List<int>();
        }

        public static Mesh BuildRenderMesh(BuildingGeometry geometry, string meshName, BuildingBuildReport report = null)
        {
            return BuildClosedMesh(geometry, meshName, report);
        }

        public static Mesh BuildCollisionMesh(BuildingGeometry geometry, string meshName, BuildingBuildReport report = null)
        {
            return BuildClosedCollisionMesh(geometry, meshName, report);
        }

        public static Mesh BuildLegacyPolygon(IList<Karachi.GeoOsm.OsmPoint2D> polygon, float height, float baseY, string meshName)
        {
            var geometry = new BuildingGeometry
            {
                Id = meshName,
                Height = height,
                BaseY = baseY,
                Category = BuildingCategory.Residential,
                RoofType = BuildingRoofType.Flat
            };
            var part = new BuildingPolygonPart();
            if (polygon != null)
                for (int i = 0; i < polygon.Count; i++)
                    if (polygon[i] != null) part.Outer.Add(new Vector2(polygon[i].x, -polygon[i].z));
            geometry.Parts.Add(part);
            if (!BuildingPolygonSanitizer.TrySanitize(geometry, out var clean)) return new Mesh { name = meshName };
            return BuildRenderMesh(clean, meshName);
        }

        /// <summary>
        /// Lower-vertex far-distance representation. It deliberately flattens roof details but
        /// retains exact OSM exterior/hole/multipart topology and full building height.
        /// Wall vertices are separated from cap vertices to preserve hard facade normals.
        /// </summary>
        public static Mesh BuildLowDetailMesh(BuildingGeometry input, string meshName)
        {
            if (!BuildingPolygonSanitizer.TrySanitize(input, out var geometry))
                return new Mesh { name = meshName };

            var vertices = new List<Vector3>();
            var uvs = new List<Vector2>();
            var triangles = new List<int>();
            float bottomY = geometry.BaseY + Mathf.Clamp(
                geometry.MinHeight, 0f, Mathf.Max(0f, geometry.Height - 0.05f));
            float topY = geometry.BaseY + geometry.Height;

            foreach (var part in geometry.Parts)
            {
                if (!TryTriangulate(part, out var polygon, out var capTriangles))
                    return new Mesh { name = meshName };

                var capIndices = new Dictionary<Vector2, int>(polygon.Count);
                for (int i = 0; i < polygon.Count; i++)
                {
                    Vector2 point = polygon[i];
                    if (capIndices.ContainsKey(point)) continue;

                    int topIndex = vertices.Count;
                    vertices.Add(new Vector3(point.x, topY, point.y));
                    vertices.Add(new Vector3(point.x, bottomY, point.y));
                    uvs.Add(new Vector2(point.x * 0.12f, point.y * 0.12f));
                    uvs.Add(new Vector2(point.x * 0.12f, point.y * 0.12f));
                    capIndices.Add(point, topIndex);
                }

                for (int t = 0; t < capTriangles.Count; t += 3)
                {
                    int a = capIndices[polygon[capTriangles[t]]];
                    int b = capIndices[polygon[capTriangles[t + 1]]];
                    int c = capIndices[polygon[capTriangles[t + 2]]];
                    triangles.Add(a);
                    triangles.Add(b);
                    triangles.Add(c);
                    triangles.Add(c + 1);
                    triangles.Add(b + 1);
                    triangles.Add(a + 1);
                }

                AddLowDetailWalls(part.Outer, bottomY, topY, vertices, uvs, triangles);
                for (int h = 0; h < part.Holes.Count; h++)
                    AddLowDetailWalls(part.Holes[h], bottomY, topY, vertices, uvs, triangles);
            }

            var mesh = new Mesh
            {
                name = meshName,
                indexFormat = vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16
            };
            if (vertices.Count == 0) return mesh;
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(triangles, 0, true);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static void AddLowDetailWalls(
            IList<Vector2> ring,
            float bottomY,
            float topY,
            List<Vector3> vertices,
            List<Vector2> uvs,
            List<int> triangles)
        {
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[(i + 1) % ring.Count];
                float edgeLength = Vector2.Distance(a, b);
                if (edgeLength <= 0.0001f) continue;

                int start = vertices.Count;
                vertices.Add(new Vector3(a.x, bottomY, a.y));
                vertices.Add(new Vector3(b.x, bottomY, b.y));
                vertices.Add(new Vector3(a.x, topY, a.y));
                vertices.Add(new Vector3(b.x, topY, b.y));

                uvs.Add(new Vector2(0f, 0f));
                uvs.Add(new Vector2(edgeLength * 0.12f, 0f));
                uvs.Add(new Vector2(0f, (topY - bottomY) * 0.12f));
                uvs.Add(new Vector2(edgeLength * 0.12f, (topY - bottomY) * 0.12f));

                triangles.Add(start);
                triangles.Add(start + 1);
                triangles.Add(start + 2);
                triangles.Add(start + 1);
                triangles.Add(start + 3);
                triangles.Add(start + 2);
            }
        }

        private static Mesh BuildClosedCollisionMesh(BuildingGeometry input, string meshName, BuildingBuildReport report)
        {
            if (!BuildingPolygonSanitizer.TrySanitize(input, out var geometry, report))
                return new Mesh { name = meshName };

            var vertices = new List<Vector3>();
            var triangles = new List<int>();
            float baseY = geometry.BaseY;
            float bottomY = baseY + Mathf.Clamp(geometry.MinHeight, 0f, Mathf.Max(0f, geometry.Height - 0.05f));

            foreach (var part in geometry.Parts)
            {
                RoofProfile roof = CreateRoofProfile(geometry, part.Outer);
                float eaveY = baseY + geometry.Height - (roof.Enabled ? roof.Height : 0f);
                if (!TryTriangulate(part, out var roofPolygon, out var roofTriangles))
                {
                    report?.Add(new BuildingDiagnostic(geometry.Id, "COLLIDER_TRIANGULATION_FAILED",
                        "Could not triangulate a multipart building component; the entire collision feature was rejected.",
                        BuildingDiagnosticSeverity.Error));
                    return new Mesh { name = meshName };
                }

                // Bottom cap is triangulated once; the upper surface is split along
                // roof ridge lines so inserted ridge vertices form actual sloped planes.
                int bottomStart = vertices.Count;
                for (int i = 0; i < roofPolygon.Count; i++)
                {
                    Vector2 point = roofPolygon[i];
                    vertices.Add(new Vector3(point.x, bottomY, point.y));
                }
                for (int t = 0; t < roofTriangles.Count; t += 3)
                {
                    int a = roofTriangles[t];
                    int b = roofTriangles[t + 1];
                    int c = roofTriangles[t + 2];
                    triangles.Add(bottomStart + c);
                    triangles.Add(bottomStart + b);
                    triangles.Add(bottomStart + a);
                    AddRoofCollisionTriangle(roofPolygon[a], roofPolygon[b], roofPolygon[c],
                        roof, eaveY, vertices, triangles);
                }

                if (roof.Gabled)
                    AddGableCollisionFaces(part.Outer, roof, eaveY, vertices, triangles);
                AddCollisionWalls(part.Outer, bottomY, eaveY, roof, vertices, triangles);
                for (int h = 0; h < part.Holes.Count; h++)
                    AddCollisionWalls(part.Holes[h], bottomY, eaveY, roof, vertices, triangles);
            }

            var mesh = new Mesh
            {
                name = meshName,
                indexFormat = vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16
            };
            if (vertices.Count == 0) return mesh;
            mesh.SetVertices(vertices);
            mesh.SetTriangles(triangles, 0, true);
            mesh.RecalculateBounds();
            if (report != null) report.CollisionVertices += mesh.vertexCount;
            return mesh;
        }

        private static RoofProfile CreateRoofProfile(BuildingGeometry geometry, IList<Vector2> outer)
        {
            var profile = new RoofProfile();
            if (geometry == null || outer == null || outer.Count < 3 ||
                geometry.RoofHeight <= 0.02f ||
                (geometry.RoofType != BuildingRoofType.Gabled &&
                 geometry.RoofType != BuildingRoofType.Pitched &&
                 geometry.RoofType != BuildingRoofType.Hipped))
                return profile;

            float longest = 0f;
            Vector2 axis = Vector2.right;
            for (int i = 0; i < outer.Count; i++)
            {
                Vector2 edge = outer[(i + 1) % outer.Count] - outer[i];
                if (edge.sqrMagnitude > longest)
                {
                    longest = edge.sqrMagnitude;
                    axis = edge.normalized;
                }
            }
            Vector2 crossAxis = new Vector2(-axis.y, axis.x);
            float minU = float.PositiveInfinity, maxU = float.NegativeInfinity;
            float minV = float.PositiveInfinity, maxV = float.NegativeInfinity;
            for (int i = 0; i < outer.Count; i++)
            {
                float u = Vector2.Dot(outer[i], axis);
                float v = Vector2.Dot(outer[i], crossAxis);
                minU = Mathf.Min(minU, u); maxU = Mathf.Max(maxU, u);
                minV = Mathf.Min(minV, v); maxV = Mathf.Max(maxV, v);
            }

            float halfU = (maxU - minU) * 0.5f;
            float halfV = (maxV - minV) * 0.5f;
            if (halfU <= 0.05f || halfV <= 0.05f) return profile;
            profile.Enabled = true;
            profile.Gabled = geometry.RoofType == BuildingRoofType.Gabled ||
                geometry.RoofType == BuildingRoofType.Pitched;
            profile.Hipped = geometry.RoofType == BuildingRoofType.Hipped;
            profile.AxisU = axis;
            profile.AxisV = crossAxis;
            profile.MinU = minU;
            profile.MaxU = maxU;
            profile.CenterU = (minU + maxU) * 0.5f;
            profile.CenterV = (minV + maxV) * 0.5f;
            profile.HalfU = halfU;
            profile.HalfV = halfV;
            profile.Height = geometry.RoofHeight;

            // A gabled roof is closed only when the footprint has a supporting edge at
            // each end of the ridge axis. Irregular footprints without both end edges
            // deliberately fall back to a flat roof rather than emitting an open shell.
            if (profile.Gabled)
            {
                bool hasMinEnd = false;
                bool hasMaxEnd = false;
                float tolerance = Mathf.Max(0.15f, profile.HalfU * 0.01f);
                for (int i = 0; i < outer.Count; i++)
                {
                    Vector2 a = outer[i];
                    Vector2 b = outer[(i + 1) % outer.Count];
                    float ua = Vector2.Dot(a, profile.AxisU);
                    float ub = Vector2.Dot(b, profile.AxisU);
                    float va = Vector2.Dot(a, profile.AxisV);
                    float vb = Vector2.Dot(b, profile.AxisV);
                    if (Mathf.Abs(ua - ub) > tolerance ||
                        Mathf.Min(va, vb) > profile.CenterV ||
                        Mathf.Max(va, vb) < profile.CenterV)
                        continue;
                    if (Mathf.Abs(ua - profile.MinU) <= tolerance) hasMinEnd = true;
                    if (Mathf.Abs(ua - profile.MaxU) <= tolerance) hasMaxEnd = true;
                }
                if (!hasMinEnd || !hasMaxEnd) return new RoofProfile();
            }
            return profile;
        }

        private static Vector3 RoofVertex(Vector2 point, float eaveY, RoofProfile roof)
        {
            if (!roof.Enabled) return new Vector3(point.x, eaveY, point.y);
            float v = Vector2.Dot(point, roof.AxisV);
            float acrossFactor = Mathf.Clamp01(1f - Mathf.Abs(v - roof.CenterV) / roof.HalfV);
            float roofFactor = acrossFactor;
            if (roof.Hipped)
            {
                float u = Vector2.Dot(point, roof.AxisU);
                float alongFactor = Mathf.Clamp01(1f - Mathf.Abs(u - roof.CenterU) / roof.HalfU);
                roofFactor *= alongFactor;
            }
            return new Vector3(point.x, eaveY + roof.Height * roofFactor, point.y);
        }

        private static void AddRoofRenderTriangle(VertexData data, Vector2 a, Vector2 b, Vector2 c, RoofProfile roof, float topY)
        {
            var sections = SplitRoofTriangle(a, b, c, roof);
            for (int section = 0; section < sections.Count; section++)
            {
                List<Vector2> polygon = sections[section];
                for (int i = 1; i < polygon.Count - 1; i++)
                {
                    Vector2 p0 = polygon[0], p1 = polygon[i], p2 = polygon[i + 1];
                    if (Mathf.Abs(Cross(p1 - p0, p2 - p0)) < 0.00001f) continue;
                    AddTriangle(data, RoofVertex(p0, topY, roof), RoofVertex(p1, topY, roof),
                        RoofVertex(p2, topY, roof), topY);
                }
            }
        }

        private static void AddRoofCollisionTriangle(Vector2 a, Vector2 b, Vector2 c,
            RoofProfile roof, float topY, List<Vector3> vertices, List<int> triangles)
        {
            var sections = SplitRoofTriangle(a, b, c, roof);
            for (int section = 0; section < sections.Count; section++)
            {
                List<Vector2> polygon = sections[section];
                for (int i = 1; i < polygon.Count - 1; i++)
                {
                    Vector2 p0 = polygon[0], p1 = polygon[i], p2 = polygon[i + 1];
                    if (Mathf.Abs(Cross(p1 - p0, p2 - p0)) < 0.00001f) continue;
                    int start = vertices.Count;
                    vertices.Add(RoofVertex(p0, topY, roof));
                    vertices.Add(RoofVertex(p1, topY, roof));
                    vertices.Add(RoofVertex(p2, topY, roof));
                    triangles.Add(start); triangles.Add(start + 1); triangles.Add(start + 2);
                }
            }
        }

        // Split each triangulated footprint triangle where the roof ridge plane(s) cross it.
        private static List<List<Vector2>> SplitRoofTriangle(Vector2 a, Vector2 b, Vector2 c, RoofProfile roof)
        {
            var result = new List<List<Vector2>>(4);
            var triangle = new List<Vector2>(3) { a, b, c };
            if (roof.Gabled)
            {
                AddRoofSection(result, ClipPolygonToAxis(triangle, roof.AxisV, roof.CenterV, false));
                AddRoofSection(result, ClipPolygonToAxis(triangle, roof.AxisV, roof.CenterV, true));
                return result;
            }
            if (roof.Hipped)
            {
                for (int uSide = 0; uSide < 2; uSide++)
                {
                    var uClipped = ClipPolygonToAxis(triangle, roof.AxisU, roof.CenterU, uSide == 1);
                    if (uClipped.Count < 3) continue;
                    for (int vSide = 0; vSide < 2; vSide++)
                        AddRoofSection(result, ClipPolygonToAxis(uClipped, roof.AxisV, roof.CenterV, vSide == 1));
                }
                return result;
            }
            result.Add(triangle);
            return result;
        }

        private static void AddRoofSection(List<List<Vector2>> output, List<Vector2> polygon)
        {
            if (polygon != null && polygon.Count >= 3 &&
                Mathf.Abs(BuildingPolygonSanitizer.SignedArea(polygon)) > 0.00001f)
                output.Add(polygon);
        }

        private static List<Vector2> ClipPolygonToAxis(IList<Vector2> polygon, Vector2 axis, float boundary, bool keepGreater)
        {
            var output = new List<Vector2>(polygon.Count + 2);
            if (polygon == null || polygon.Count < 3) return output;
            Vector2 previous = polygon[polygon.Count - 1];
            float previousDistance = Vector2.Dot(previous, axis) - boundary;
            bool previousInside = keepGreater ? previousDistance >= -0.00001f : previousDistance <= 0.00001f;
            for (int i = 0; i < polygon.Count; i++)
            {
                Vector2 current = polygon[i];
                float currentDistance = Vector2.Dot(current, axis) - boundary;
                bool currentInside = keepGreater ? currentDistance >= -0.00001f : currentDistance <= 0.00001f;
                if (currentInside != previousInside)
                {
                    float denominator = previousDistance - currentDistance;
                    if (Mathf.Abs(denominator) > 0.000001f)
                        AddUnique(output, Vector2.Lerp(previous, current, Mathf.Clamp01(previousDistance / denominator)));
                }
                if (currentInside) AddUnique(output, current);
                previous = current;
                previousDistance = currentDistance;
                previousInside = currentInside;
            }
            if (output.Count > 1 && (output[0] - output[output.Count - 1]).sqrMagnitude < 0.000001f)
                output.RemoveAt(output.Count - 1);
            return output;
        }

        private static void AddUnique(List<Vector2> points, Vector2 point)
        {
            if (points.Count == 0 || (points[points.Count - 1] - point).sqrMagnitude > 0.000001f)
                points.Add(point);
        }

        private static void AddGableRenderFaces(VertexData data, IList<Vector2> outer, RoofProfile roof, float eaveY)
        {
            Vector2 center = Vector2.zero;
            for (int i = 0; i < outer.Count; i++) center += outer[i];
            center /= outer.Count;
            float tolerance = Mathf.Max(0.15f, roof.HalfU * 0.01f);

            for (int i = 0; i < outer.Count; i++)
            {
                Vector2 a = outer[i];
                Vector2 b = outer[(i + 1) % outer.Count];
                float ua = Vector2.Dot(a, roof.AxisU);
                float ub = Vector2.Dot(b, roof.AxisU);
                float va = Vector2.Dot(a, roof.AxisV);
                float vb = Vector2.Dot(b, roof.AxisV);
                if (Mathf.Abs(ua - ub) > tolerance ||
                    Mathf.Min(va, vb) > roof.CenterV ||
                    Mathf.Max(va, vb) < roof.CenterV)
                    continue;
                if (Mathf.Abs(ua - roof.MinU) > tolerance &&
                    Mathf.Abs(ua - roof.MaxU) > tolerance)
                    continue;

                Vector2 ridge = roof.AxisU * ua + roof.AxisV * roof.CenterV;
                AddGableTriangle(data,
                    new Vector3(a.x, eaveY, a.y),
                    new Vector3(b.x, eaveY, b.y),
                    new Vector3(ridge.x, eaveY + roof.Height, ridge.y),
                    center);
            }
        }

        private static void AddGableTriangle(VertexData data, Vector3 a, Vector3 b, Vector3 c, Vector2 polygonCenter)
        {
            Vector3 faceCenter = (a + b + c) / 3f;
            Vector3 outward = new Vector3(faceCenter.x - polygonCenter.x, 0f,
                faceCenter.z - polygonCenter.y).normalized;
            if (Vector3.Dot(Vector3.Cross(b - a, c - a), outward) < 0f)
            {
                Vector3 temp = b;
                b = c;
                c = temp;
            }
            AddTriangle(data, a, b, c, 0f, a.y);
        }

        private static void AddGableCollisionFaces(
            IList<Vector2> outer, RoofProfile roof, float eaveY,
            List<Vector3> vertices, List<int> triangles)
        {
            Vector2 center = Vector2.zero;
            for (int i = 0; i < outer.Count; i++) center += outer[i];
            center /= outer.Count;
            float tolerance = Mathf.Max(0.15f, roof.HalfU * 0.01f);

            for (int i = 0; i < outer.Count; i++)
            {
                Vector2 a = outer[i];
                Vector2 b = outer[(i + 1) % outer.Count];
                float ua = Vector2.Dot(a, roof.AxisU);
                float ub = Vector2.Dot(b, roof.AxisU);
                float va = Vector2.Dot(a, roof.AxisV);
                float vb = Vector2.Dot(b, roof.AxisV);
                if (Mathf.Abs(ua - ub) > tolerance ||
                    Mathf.Min(va, vb) > roof.CenterV ||
                    Mathf.Max(va, vb) < roof.CenterV)
                    continue;
                if (Mathf.Abs(ua - roof.MinU) > tolerance &&
                    Mathf.Abs(ua - roof.MaxU) > tolerance)
                    continue;

                Vector2 ridge = roof.AxisU * ua + roof.AxisV * roof.CenterV;
                Vector3 va3 = new Vector3(a.x, eaveY, a.y);
                Vector3 vb3 = new Vector3(b.x, eaveY, b.y);
                Vector3 vr3 = new Vector3(ridge.x, eaveY + roof.Height, ridge.y);
                Vector3 faceCenter = (va3 + vb3 + vr3) / 3f;
                Vector3 outward = new Vector3(faceCenter.x - center.x, 0f,
                    faceCenter.z - center.y).normalized;
                if (Vector3.Dot(Vector3.Cross(vb3 - va3, vr3 - va3), outward) < 0f)
                {
                    Vector3 temp = vb3;
                    vb3 = vr3;
                    vr3 = temp;
                }

                int start = vertices.Count;
                vertices.Add(va3);
                vertices.Add(vb3);
                vertices.Add(vr3);
                triangles.Add(start);
                triangles.Add(start + 1);
                triangles.Add(start + 2);
            }
        }

        private static void AddCollisionWalls(
            IList<Vector2> ring,
            float bottomY,
            float topY,
            RoofProfile roof,
            List<Vector3> vertices,
            List<int> triangles)
        {
            int start = vertices.Count;
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 point = ring[i];
                vertices.Add(new Vector3(point.x, bottomY, point.y));
                vertices.Add(RoofVertex(point, topY, roof));
            }

            for (int i = 0; i < ring.Count; i++)
            {
                int next = (i + 1) % ring.Count;
                int a0 = start + i * 2;
                int a1 = a0 + 1;
                int b0 = start + next * 2;
                int b1 = b0 + 1;
                triangles.Add(a0); triangles.Add(b0); triangles.Add(a1);
                triangles.Add(b0); triangles.Add(b1); triangles.Add(a1);
            }
        }

        private static Mesh BuildClosedMesh(BuildingGeometry input, string meshName, BuildingBuildReport report)
        {
            if (!BuildingPolygonSanitizer.TrySanitize(input, out var geometry, report))
                return new Mesh { name = meshName };

            var data = new VertexData();
            float baseY = geometry.BaseY;
            float bottomY = baseY + Mathf.Clamp(geometry.MinHeight, 0f, Mathf.Max(0f, geometry.Height - 0.05f));
            foreach (var part in geometry.Parts)
            {
                RoofProfile roof = CreateRoofProfile(geometry, part.Outer);
                float eaveY = baseY + geometry.Height - (roof.Enabled ? roof.Height : 0f);
                if (!TryTriangulate(part, out var roofPolygon, out var roofTriangles))
                {
                    report?.Add(new BuildingDiagnostic(geometry.Id, "MESH_TRIANGULATION_FAILED",
                        "Could not triangulate a multipart building component; the entire render feature was rejected.",
                        BuildingDiagnosticSeverity.Error));
                    if (report != null) report.RejectedFeatures++;
                    return new Mesh { name = meshName };
                }

                for (int t = 0; t < roofTriangles.Count; t += 3)
                {
                    Vector2 a = roofPolygon[roofTriangles[t]];
                    Vector2 b = roofPolygon[roofTriangles[t + 1]];
                    Vector2 c = roofPolygon[roofTriangles[t + 2]];
                    if (roof.Enabled)
                        AddRoofRenderTriangle(data, a, b, c, roof, eaveY);
                    else
                        AddTriangle(data, new Vector3(a.x, eaveY, a.y), new Vector3(b.x, eaveY, b.y), new Vector3(c.x, eaveY, c.y), eaveY);
                    AddTriangle(data, new Vector3(c.x, bottomY, c.y), new Vector3(b.x, bottomY, b.y), new Vector3(a.x, bottomY, a.y), baseY);
                }

                if (roof.Gabled) AddGableRenderFaces(data, part.Outer, roof, eaveY);
                AddWalls(data, part.Outer, bottomY, eaveY, roof);
                for (int h = 0; h < part.Holes.Count; h++)
                    AddWalls(data, part.Holes[h], bottomY, eaveY, roof);
            }

            var mesh = new Mesh
            {
                name = meshName,
                indexFormat = data.Vertices.Count > 65535 ? IndexFormat.UInt32 : IndexFormat.UInt16
            };
            if (data.Vertices.Count == 0)
            {
                if (report != null) report.RejectedFeatures++;
                return mesh;
            }
            mesh.SetVertices(data.Vertices);
            mesh.SetUVs(0, data.Uvs);
            mesh.SetTriangles(data.Triangles, 0, true);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            if (report != null)
            {
                report.RenderVertices += mesh.vertexCount;
                report.AcceptedFeatures++;
            }
            return mesh;
        }

        private static void AddWalls(VertexData data, IList<Vector2> ring, float bottomY, float topY, RoofProfile roof)
        {
            float distance = 0f;
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[(i + 1) % ring.Count];
                float edgeLength = Vector2.Distance(a, b);
                if (edgeLength <= 0.0001f) continue;
                Vector3 a0 = new Vector3(a.x, bottomY, a.y);
                Vector3 b0 = new Vector3(b.x, bottomY, b.y);
                Vector3 a1 = RoofVertex(a, topY, roof);
                Vector3 b1 = RoofVertex(b, topY, roof);

                // Exterior and courtyard rings use opposite normalized winding.
                AddTriangle(data, a0, b0, a1, distance, 0f);
                AddTriangle(data, b0, b1, a1, distance + edgeLength, topY - bottomY);
                distance += edgeLength;
            }
        }

        private static void AddTriangle(VertexData data, Vector3 a, Vector3 b, Vector3 c, float v)
        {
            AddTriangle(data, a, b, c, 0f, v);
        }

        private static void AddTriangle(VertexData data, Vector3 a, Vector3 b, Vector3 c, float u, float v)
        {
            int start = data.Vertices.Count;
            data.Vertices.Add(a);
            data.Vertices.Add(b);
            data.Vertices.Add(c);
            data.Uvs.Add(new Vector2(a.x * 0.12f + u, a.y * 0.12f + v));
            data.Uvs.Add(new Vector2(b.x * 0.12f + u, b.y * 0.12f + v));
            data.Uvs.Add(new Vector2(c.x * 0.12f + u, c.y * 0.12f + v));
            data.Triangles.Add(start);
            data.Triangles.Add(start + 1);
            data.Triangles.Add(start + 2);
        }

        private static bool TryTriangulate(BuildingPolygonPart part, out List<Vector2> polygon, out List<int> triangles)
        {
            polygon = new List<Vector2>();
            triangles = new List<int>();
            if (part == null || part.Outer.Count < 3) return false;

            polygon.AddRange(part.Outer);
            var holes = new List<List<Vector2>>(part.Holes);
            holes.Sort((a, b) => RightmostX(b).CompareTo(RightmostX(a)));
            for (int h = 0; h < holes.Count; h++)
            {
                if (!TryBridgeHole(polygon, holes, h, out var bridged)) return false;
                polygon = bridged;
            }
            return EarClip(polygon, triangles);
        }

        private static bool TryBridgeHole(List<Vector2> outer, List<List<Vector2>> allHoles, int holeIndex, out List<Vector2> merged)
        {
            merged = outer;
            List<Vector2> hole = allHoles[holeIndex];
            int hi = 0;
            for (int i = 1; i < hole.Count; i++)
                if (hole[i].x > hole[hi].x || (Mathf.Approximately(hole[i].x, hole[hi].x) && hole[i].y < hole[hi].y))
                    hi = i;

            int bestOuter = -1;
            float bestDistance = float.MaxValue;
            for (int oi = 0; oi < outer.Count; oi++)
            {
                Vector2 candidate = outer[oi];
                float distance = (candidate - hole[hi]).sqrMagnitude;
                if (distance >= bestDistance) continue;
                if (!BridgeVisible(hole[hi], candidate, outer, hole, allHoles)) continue;
                bestDistance = distance;
                bestOuter = oi;
            }
            if (bestOuter < 0) return false;

            merged = new List<Vector2>(outer.Count + hole.Count + 2);
            for (int i = 0; i <= bestOuter; i++) merged.Add(outer[i]);
            merged.Add(hole[hi]);
            for (int step = 1; step < hole.Count; step++)
                merged.Add(hole[(hi + step) % hole.Count]);
            merged.Add(hole[hi]);
            merged.Add(outer[bestOuter]);
            for (int i = bestOuter + 1; i < outer.Count; i++) merged.Add(outer[i]);
            return true;
        }

        private static bool BridgeVisible(Vector2 h, Vector2 o, IList<Vector2> outer, IList<Vector2> hole, IList<List<Vector2>> allHoles)
        {
            if ((h - o).sqrMagnitude < 0.0001f) return false;
            if (BridgeCrossesRing(h, o, outer) || BridgeCrossesRing(h, o, hole)) return false;
            for (int i = 0; i < allHoles.Count; i++)
                if (!ReferenceEquals(allHoles[i], hole) && BridgeCrossesRing(h, o, allHoles[i])) return false;

            Vector2 midpoint = (h + o) * 0.5f;
            if (!BuildingPolygonSanitizer.PointInRing(midpoint, outer)) return false;
            for (int i = 0; i < allHoles.Count; i++)
                if (BuildingPolygonSanitizer.PointInRing(midpoint, allHoles[i])) return false;
            return true;
        }

        private static bool BridgeCrossesRing(Vector2 a, Vector2 b, IList<Vector2> ring)
        {
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 c = ring[i];
                Vector2 d = ring[(i + 1) % ring.Count];
                if ((c - a).sqrMagnitude < 0.0001f || (d - a).sqrMagnitude < 0.0001f ||
                    (c - b).sqrMagnitude < 0.0001f || (d - b).sqrMagnitude < 0.0001f) continue;
                if (BuildingPolygonSanitizer.SegmentIntersects(a, b, c, d)) return true;
            }
            return false;
        }

        private static bool EarClip(List<Vector2> points, List<int> triangles)
        {
            if (points.Count < 3) return false;
            var indices = new List<int>(points.Count);
            for (int i = 0; i < points.Count; i++) indices.Add(i);
            int guard = points.Count * points.Count * 2;
            while (indices.Count > 3 && guard-- > 0)
            {
                bool clipped = false;
                for (int i = 0; i < indices.Count; i++)
                {
                    int prev = indices[(i + indices.Count - 1) % indices.Count];
                    int curr = indices[i];
                    int next = indices[(i + 1) % indices.Count];
                    Vector2 a = points[prev], b = points[curr], c = points[next];
                    if (Cross(b - a, c - b) >= -0.00001f) continue;

                    bool contains = false;
                    for (int j = 0; j < indices.Count; j++)
                    {
                        int candidate = indices[j];
                        if (candidate == prev || candidate == curr || candidate == next) continue;
                        Vector2 p = points[candidate];
                        if ((p - a).sqrMagnitude < 0.000001f ||
                            (p - b).sqrMagnitude < 0.000001f ||
                            (p - c).sqrMagnitude < 0.000001f) continue;
                        if (PointInTriangleStrict(p, a, b, c))
                        {
                            contains = true;
                            break;
                        }
                    }
                    if (contains) continue;

                    triangles.Add(prev);
                    triangles.Add(curr);
                    triangles.Add(next);
                    indices.RemoveAt(i);
                    clipped = true;
                    break;
                }

                if (!clipped)
                {
                    // Weakly-simple bridge polygons can have a zero-area bridge corner.
                    bool removed = false;
                    for (int i = 0; i < indices.Count; i++)
                    {
                        Vector2 a = points[indices[(i + indices.Count - 1) % indices.Count]];
                        Vector2 b = points[indices[i]];
                        Vector2 c = points[indices[(i + 1) % indices.Count]];
                        if ((a - b).sqrMagnitude < 0.000001f || (b - c).sqrMagnitude < 0.000001f ||
                            Mathf.Abs(Cross(b - a, c - b)) < 0.00001f)
                        {
                            indices.RemoveAt(i);
                            removed = true;
                            break;
                        }
                    }
                    if (!removed) return false;
                }
            }
            if (indices.Count != 3) return false;
            Vector2 p0 = points[indices[0]], p1 = points[indices[1]], p2 = points[indices[2]];
            if (Mathf.Abs(Cross(p1 - p0, p2 - p1)) < 0.00001f) return false;
            triangles.Add(indices[0]);
            triangles.Add(indices[1]);
            triangles.Add(indices[2]);
            return true;
        }

        private static bool PointInTriangleStrict(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
        {
            float c1 = Cross(b - a, p - a);
            float c2 = Cross(c - b, p - b);
            float c3 = Cross(a - c, p - c);
            const float eps = 0.00001f;
            return c1 < -eps && c2 < -eps && c3 < -eps;
        }

        private static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
        private static float RightmostX(IList<Vector2> ring)
        {
            float result = float.NegativeInfinity;
            for (int i = 0; i < ring.Count; i++) result = Mathf.Max(result, ring[i].x);
            return result;
        }
    }
}
