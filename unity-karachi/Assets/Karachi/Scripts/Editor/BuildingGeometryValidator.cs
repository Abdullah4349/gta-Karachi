using System;
using System.Reflection;
using System.Collections.Generic;
using Karachi.Buildings;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Deterministic in-memory regression fixtures. Does not modify scene objects or save assets.</summary>
    public static class BuildingGeometryValidator
    {
        private sealed class ValidationTotals
        {
            public int Passed;
            public int Failed;
        }

        [MenuItem("Tools/Karachi/8. Validate Building Geometry Pipeline")]
        public static void RunAll()
        {
            var totals = new ValidationTotals();
            Run("Rectangle footprint", TestRectangle, totals);
            Run("Concave irregular footprint", TestConcave, totals);
            Run("Courtyard / interior hole", TestCourtyard, totals);
            Run("Multi-part building", TestMultipart, totals);
            Run("Invalid multipart feature rejected atomically", TestMultipartFailureAtomicity, totals);
            Run("Tight spacing", TestTightSpacing, totals);
            Run("Sector boundary crossing", TestBoundaryCrossing, totals);
            Run("Tall building", TestTallBuilding, totals);
            Run("Legacy height fallback preserves Unity-unit h", TestLegacyHeightFallback, totals);
            Run("Gabled roof", () => TestRoof(BuildingRoofType.Gabled), totals);
            Run("Gabled roof has closed end infill", TestGableEndFaces, totals);
            Run("Pitched roof", () => TestRoof(BuildingRoofType.Pitched), totals);
            Run("Hipped roof", () => TestRoof(BuildingRoofType.Hipped), totals);
            Run("Duplicate/collinear vertices", TestDuplicateVertices, totals);
            Run("Self-intersection rejection", TestSelfIntersection, totals);
            Run("Exterior/hole containment", TestInvalidHole, totals);
            Run("Overlapping multipart components rejected", TestOverlappingParts, totals);
            Run("Collider component uses generated mesh and remains solid", TestColliderComponent, totals);
            Run("Building layer collides with Player and Vehicles", TestPhysicsLayerMatrix, totals);
            Run("Far LOD preserves the concave OSM footprint", TestLowLodFootprint, totals);
            Run("Facade floor/window dimensions respect world scale", TestFacadeScale, totals);
            Run("Streamer lifecycle hooks", TestStreamerContract, totals);

            string summary = "Building geometry validation complete.\n\nPassed: " + totals.Passed +
                "\nFailed: " + totals.Failed +
                "\n\nThese are in-memory geometry tests. Play Mode sector streaming, player/vehicle physics, visual quality and profiling still require Unity Editor verification.";
            if (totals.Failed == 0) Debug.Log("[Karachi Building Validation] " + summary);
            else Debug.LogError("[Karachi Building Validation] " + summary);
            EditorUtility.DisplayDialog("Karachi Building Validation", summary, "OK");
        }

        private static void Run(string name, Func<bool> test, ValidationTotals totals)
        {
            try
            {
                if (test())
                {
                    totals.Passed++;
                    Debug.Log("[Karachi Building Validation] PASS: " + name);
                }
                else
                {
                    totals.Failed++;
                    Debug.LogError("[Karachi Building Validation] FAIL: " + name);
                }
            }
            catch (Exception exception)
            {
                totals.Failed++;
                Debug.LogError("[Karachi Building Validation] EXCEPTION: " + name + "\n" + exception);
            }
        }

        private static bool TestRectangle()
        {
            var g = Create("rectangle",
                new Vector2(-5,-5), new Vector2(-5,5), new Vector2(5,5), new Vector2(5,-5));
            return ValidateMeshes(g, 100f, 10f);
        }

        private static bool TestConcave()
        {
            var g = Create("concave",
                new Vector2(0,0), new Vector2(0,8), new Vector2(3,8),
                new Vector2(3,3), new Vector2(8,3), new Vector2(8,0));
            return ValidateMeshes(g, 39f, 10f);
        }

        private static bool TestCourtyard()
        {
            var g = Create("courtyard",
                new Vector2(0,0), new Vector2(0,10), new Vector2(10,10), new Vector2(10,0));
            g.Parts[0].Holes.Add(new List<Vector2>
            {
                new Vector2(3,3), new Vector2(7,3), new Vector2(7,7), new Vector2(3,7)
            });
            return ValidateMeshes(g, 84f, 10f);
        }

        private static bool TestMultipart()
        {
            var g = Create("multipart",
                new Vector2(0,0), new Vector2(0,4), new Vector2(4,4), new Vector2(4,0));
            var second = new BuildingPolygonPart();
            second.Outer.AddRange(new[]
            {
                new Vector2(8,0), new Vector2(8,4), new Vector2(12,4), new Vector2(12,0)
            });
            g.Parts.Add(second);
            return ValidateMeshes(g, 32f, 10f);
        }

        private static bool TestMultipartFailureAtomicity()
        {
            var g = Create("multipart_atomic",
                new Vector2(0,0), new Vector2(0,4), new Vector2(4,4), new Vector2(4,0));
            var invalid = new BuildingPolygonPart();
            invalid.Outer.AddRange(new[]
            {
                new Vector2(10,0), new Vector2(14,4),
                new Vector2(10,4), new Vector2(14,0)
            });
            g.Parts.Add(invalid);
            return !BuildingPolygonSanitizer.TrySanitize(g, out _);
        }

        private static bool TestTightSpacing()
        {
            var left = Create("gap_left",
                new Vector2(0,0), new Vector2(0,4), new Vector2(4.8f,4), new Vector2(4.8f,0));
            var right = Create("gap_right",
                new Vector2(5.05f,0), new Vector2(5.05f,4), new Vector2(9.85f,4), new Vector2(9.85f,0));
            Mesh a = null, b = null;
            try
            {
                a = BuildingMeshBuilder.BuildRenderMesh(left, "gap_left");
                b = BuildingMeshBuilder.BuildRenderMesh(right, "gap_right");
                return Valid(a, true) && Valid(b, true) && a.bounds.max.x < b.bounds.min.x;
            }
            finally { Dispose(a); Dispose(b); }
        }

        private static bool TestBoundaryCrossing()
        {
            var g = Create("boundary",
                new Vector2(248,-2), new Vector2(248,2), new Vector2(252,2), new Vector2(252,-2));
            Mesh render = null, collision = null;
            try
            {
                if (!BuildPair(g, out render, out collision)) return false;
                return render.bounds.min.x < 250 && render.bounds.max.x > 250 &&
                    Mathf.Abs(render.bounds.max.x - collision.bounds.max.x) < 0.01f;
            }
            finally { Dispose(render); Dispose(collision); }
        }

        private static bool TestTallBuilding()
        {
            var g = Create("tall",
                new Vector2(-3,-3), new Vector2(-3,3), new Vector2(3,3), new Vector2(3,-3));
            g.Height = 180f;
            return ValidateMeshes(g, 36f, 180f);
        }

        private static bool TestLegacyHeightFallback()
        {
            var source = new Karachi.GeoOsm.OsmBuilding
            {
                id = "fixture_legacy_height",
                h = 15f,
                heightMeters = 0f,
                polygon = new List<Karachi.GeoOsm.OsmPoint2D>
                {
                    new Karachi.GeoOsm.OsmPoint2D { x = 0f, z = 0f },
                    new Karachi.GeoOsm.OsmPoint2D { x = 0f, z = -4f },
                    new Karachi.GeoOsm.OsmPoint2D { x = 4f, z = -4f },
                    new Karachi.GeoOsm.OsmPoint2D { x = 4f, z = 0f }
                }
            };
            return BuildingGeometryAdapter.TryConvert(source, out var geometry) &&
                Mathf.Abs(geometry.Height - 15f) < 0.001f;
        }

        private static bool TestRoof(BuildingRoofType roof)
        {
            var g = Create("roof_" + roof,
                new Vector2(-6,-4), new Vector2(-6,4), new Vector2(6,4), new Vector2(6,-4));
            g.Height = 12f;
            g.RoofType = roof;
            g.RoofHeight = 2f;
            Mesh render = null, collision = null;
            try
            {
                if (!BuildPair(g, out render, out collision)) return false;
                return Valid(render, true) && Valid(collision, false) &&
                    render.bounds.max.y >= 11.95f &&
                    Mathf.Abs(render.bounds.max.y - collision.bounds.max.y) < 0.01f;
            }
            finally { Dispose(render); Dispose(collision); }
        }

        private static bool TestGableEndFaces()
        {
            var geometry = Create("gabled_end_faces",
                new Vector2(-6,-4), new Vector2(-6,4),
                new Vector2(6,4), new Vector2(6,-4));
            geometry.Height = 12f;
            geometry.RoofType = BuildingRoofType.Gabled;
            geometry.RoofHeight = 2f;

            Mesh render = null;
            Mesh collision = null;
            try
            {
                if (!BuildPair(geometry, out render, out collision)) return false;
                int renderGables = CountGableEndTriangles(render, -6f, 6f, 10f, 12f);
                int collisionGables = CountGableEndTriangles(collision, -6f, 6f, 10f, 12f);
                return renderGables == 2 && collisionGables == 2;
            }
            finally { Dispose(render); Dispose(collision); }
        }

        private static int CountGableEndTriangles(Mesh mesh, float minX, float maxX, float eaveY, float ridgeY)
        {
            Vector3[] vertices = mesh.vertices;
            int[] indices = mesh.triangles;
            int count = 0;
            for (int i = 0; i < indices.Length; i += 3)
            {
                Vector3 a = vertices[indices[i]];
                Vector3 b = vertices[indices[i + 1]];
                Vector3 c = vertices[indices[i + 2]];
                bool endPlane =
                    (Mathf.Abs(a.x - minX) < 0.001f && Mathf.Abs(b.x - minX) < 0.001f && Mathf.Abs(c.x - minX) < 0.001f) ||
                    (Mathf.Abs(a.x - maxX) < 0.001f && Mathf.Abs(b.x - maxX) < 0.001f && Mathf.Abs(c.x - maxX) < 0.001f);
                if (!endPlane) continue;
                bool hasRidge = Mathf.Abs(a.y - ridgeY) < 0.001f ||
                    Mathf.Abs(b.y - ridgeY) < 0.001f || Mathf.Abs(c.y - ridgeY) < 0.001f;
                bool hasEave = Mathf.Abs(a.y - eaveY) < 0.001f ||
                    Mathf.Abs(b.y - eaveY) < 0.001f || Mathf.Abs(c.y - eaveY) < 0.001f;
                if (hasRidge && hasEave) count++;
            }
            return count;
        }

        private static bool TestDuplicateVertices()
        {
            var g = Create("duplicate",
                new Vector2(0,0), new Vector2(0,0), new Vector2(0,2),
                new Vector2(1,2), new Vector2(2,2), new Vector2(2,0), new Vector2(0,0));
            return BuildingPolygonSanitizer.TrySanitize(g, out var clean) &&
                clean.Parts.Count == 1 && clean.Parts[0].Outer.Count == 4;
        }

        private static bool TestSelfIntersection()
        {
            var g = Create("self_intersection",
                new Vector2(0,3), new Vector2(2,-2), new Vector2(-3,1),
                new Vector2(3,1), new Vector2(-2,-2));
            return !BuildingPolygonSanitizer.TrySanitize(g, out _);
        }

        private static bool TestOverlappingParts()
        {
            var geometry = Create("overlapping_parts",
                new Vector2(0,0), new Vector2(0,6), new Vector2(6,6), new Vector2(6,0));
            var overlapping = new BuildingPolygonPart();
            overlapping.Outer.AddRange(new[]
            {
                new Vector2(4,2), new Vector2(4,8), new Vector2(10,8), new Vector2(10,2)
            });
            geometry.Parts.Add(overlapping);
            return !BuildingPolygonSanitizer.TrySanitize(geometry, out _);
        }

        private static bool TestInvalidHole()
        {
            var g = Create("invalid_hole",
                new Vector2(0,0), new Vector2(0,10), new Vector2(10,10), new Vector2(10,0));
            g.Parts[0].Holes.Add(new List<Vector2>
            {
                new Vector2(20,20), new Vector2(24,20), new Vector2(24,24), new Vector2(20,24)
            });
            return !BuildingPolygonSanitizer.TrySanitize(g, out _);
        }

        private static bool TestColliderComponent()
        {
            var geometry = Create("collider_component",
                new Vector2(0,0), new Vector2(0,4), new Vector2(4,4), new Vector2(4,0));
            Mesh mesh = null;
            GameObject target = null;
            try
            {
                mesh = BuildingColliderBuilder.Build(geometry, "fixture_collider_component");
                if (!Valid(mesh, false)) return false;
                target = new GameObject("fixture_collider_component");
                var collider = target.AddComponent<MeshCollider>();
                collider.sharedMesh = mesh;
                collider.convex = false;
                return collider.enabled && collider.sharedMesh == mesh && !collider.convex;
            }
            finally
            {
                if (target != null) UnityEngine.Object.DestroyImmediate(target);
                Dispose(mesh);
            }
        }

        private static bool TestPhysicsLayerMatrix()
        {
            int buildings = LayerMask.NameToLayer("Buildings");
            int player = LayerMask.NameToLayer("Player");
            int vehicles = LayerMask.NameToLayer("Vehicles");
            if (buildings < 0 || player < 0 || vehicles < 0) return false;
            return !Physics.GetIgnoreLayerCollision(buildings, player) &&
                !Physics.GetIgnoreLayerCollision(buildings, vehicles);
        }

        private static bool TestLowLodFootprint()
        {
            var source = new Karachi.GeoOsm.OsmBuilding
            {
                id = "fixture_low_lod_concave",
                heightMeters = 50f,
                h = 10f,
                roofShape = "flat"
            };
            source.polygon.AddRange(new[]
            {
                new Karachi.GeoOsm.OsmPoint2D { x = 0f, z = 0f },
                new Karachi.GeoOsm.OsmPoint2D { x = 0f, z = -8f },
                new Karachi.GeoOsm.OsmPoint2D { x = 3f, z = -8f },
                new Karachi.GeoOsm.OsmPoint2D { x = 3f, z = -3f },
                new Karachi.GeoOsm.OsmPoint2D { x = 8f, z = -3f },
                new Karachi.GeoOsm.OsmPoint2D { x = 8f, z = 0f }
            });

            Mesh low = null;
            try
            {
                Mesh high = null;
                try
                {
                    var geometry = Create("fixture_low_lod_high",
                        new Vector2(0,0), new Vector2(0,8), new Vector2(3,8),
                        new Vector2(3,3), new Vector2(8,3), new Vector2(8,0));
                    high = BuildingMeshBuilder.BuildRenderMesh(geometry, "fixture_high_lod");
                    low = KarachiMeshBuilders.BuildBuildingLowLod(
                        new List<Karachi.GeoOsm.OsmBuilding> { source }, "fixture_low_lod");
                    return Valid(low, true) && Valid(high, true) &&
                        Mathf.Abs(TopCapArea(low, 10f) - 39f) < 0.05f &&
                        low.vertexCount < high.vertexCount;
                }
                finally
                {
                    Dispose(low);
                    Dispose(high);
                    low = null;
                }
            }
            finally { if (low != null) Dispose(low); }
        }

        private static bool TestFacadeScale()
        {
            var geometry = Create("facade_scale",
                new Vector2(0,0), new Vector2(0,8), new Vector2(16,8), new Vector2(16,0));
            geometry.Height = 2.4f; // 12 source metres at 0.20 Unity units per metre.
            var profile = BuildingStyleProfile.CreateDefault(BuildingCategory.Residential);
            Mesh facade = null;
            try
            {
                facade = BuildingFacadeBuilder.Build(geometry, profile, "fixture_facade_scale");
                if (!Valid(facade, true)) return false;
                var elevations = new HashSet<int>();
                Vector3[] vertices = facade.vertices;
                for (int i = 0; i < vertices.Length; i++)
                {
                    if (vertices[i].y > 0.001f && vertices[i].y < geometry.Height - 0.001f)
                        elevations.Add(Mathf.RoundToInt(vertices[i].y * 1000f));
                }
                return elevations.Count >= 4 && facade.bounds.max.y <= geometry.Height + 0.001f;
            }
            finally { Dispose(facade); }
        }

        private static bool TestStreamerContract()
        {
            const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
            return typeof(WorldStreamer).GetMethod("RebuildPrefabMap") != null &&
                typeof(WorldStreamer).GetMethod("ApplyTier", flags) != null &&
                typeof(WorldStreamer).GetMethod("OnDestroy", flags) != null;
        }

        private static BuildingGeometry Create(string id, params Vector2[] outer)
        {
            var g = new BuildingGeometry
            {
                Id = "fixture_" + id,
                Height = 10f,
                BaseY = 0f,
                MinHeight = 0f,
                RoofHeight = 0f,
                RoofType = BuildingRoofType.Flat,
                Category = BuildingCategory.Residential
            };
            var part = new BuildingPolygonPart();
            part.Outer.AddRange(outer);
            g.Parts.Add(part);
            return g;
        }

        private static bool ValidateMeshes(BuildingGeometry g, float expectedArea, float expectedMaxY)
        {
            Mesh render = null, collision = null;
            try
            {
                if (!BuildPair(g, out render, out collision)) return false;
                if (Mathf.Abs(render.bounds.max.y - expectedMaxY) > 0.05f) return false;
                if (Mathf.Abs(render.bounds.max.y - collision.bounds.max.y) > 0.01f) return false;
                return Mathf.Abs(TopCapArea(render, expectedMaxY) - expectedArea) < 0.05f;
            }
            finally { Dispose(render); Dispose(collision); }
        }

        private static bool BuildPair(BuildingGeometry geometry, out Mesh render, out Mesh collision)
        {
            render = null;
            collision = null;
            if (!BuildingPolygonSanitizer.TrySanitize(geometry, out var clean)) return false;
            render = BuildingMeshBuilder.BuildRenderMesh(clean, geometry.Id + "_Render");
            collision = BuildingColliderBuilder.Build(clean, geometry.Id + "_Collision");
            return Valid(render, true) && Valid(collision, false);
        }

        private static bool Valid(Mesh mesh, bool checkUv)
        {
            if (mesh == null || mesh.vertexCount < 3) return false;
            Vector3[] vertices = mesh.vertices;
            int[] triangles = mesh.triangles;
            if (triangles.Length < 3 || triangles.Length % 3 != 0) return false;
            if (checkUv && mesh.uv.Length != vertices.Length) return false;
            if (checkUv && mesh.normals.Length != vertices.Length) return false;
            for (int i = 0; i < vertices.Length; i++)
                if (!Finite(vertices[i].x) || !Finite(vertices[i].y) || !Finite(vertices[i].z)) return false;
            for (int i = 0; i < triangles.Length; i++)
                if (triangles[i] < 0 || triangles[i] >= vertices.Length) return false;
            Vector3 size = mesh.bounds.size;
            return Finite(size.x) && Finite(size.y) && Finite(size.z) &&
                size.x > 0f && size.y > 0f && size.z > 0f;
        }

        private static float TopCapArea(Mesh mesh, float y)
        {
            Vector3[] v = mesh.vertices;
            int[] t = mesh.triangles;
            float area = 0f;
            for (int i = 0; i < t.Length; i += 3)
            {
                Vector3 a = v[t[i]], b = v[t[i+1]], c = v[t[i+2]];
                if (Mathf.Abs(a.y-y)>0.001f || Mathf.Abs(b.y-y)>0.001f || Mathf.Abs(c.y-y)>0.001f) continue;
                area += Mathf.Abs((b.x-a.x)*(c.z-a.z)-(c.x-a.x)*(b.z-a.z))*0.5f;
            }
            return area;
        }

        private static bool Finite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);
        private static void Dispose(Mesh mesh) { if (mesh != null) UnityEngine.Object.DestroyImmediate(mesh); }
    }
}
