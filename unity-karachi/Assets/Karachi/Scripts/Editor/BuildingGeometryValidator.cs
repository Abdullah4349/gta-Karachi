using System;
using System.Reflection;
using System.Collections.Generic;
using Karachi.Buildings;
using Karachi.GeoOsm;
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
            Run("Short OSM edge is preserved without creating self-intersection", TestShortOsmEdgePreserved, totals);
            Run("Self-intersection rejection", TestSelfIntersection, totals);
            Run("Exterior/hole containment", TestInvalidHole, totals);
            Run("Overlapping multipart components rejected", TestOverlappingParts, totals);
            Run("Collider component uses generated mesh and remains solid", TestColliderComponent, totals);
            Run("Building layer collides with Player and Vehicles", TestPhysicsLayerMatrix, totals);
            Run("Far LOD preserves the concave OSM footprint", TestLowLodFootprint, totals);
            Run("Facade floor/window dimensions respect world scale", TestFacadeScale, totals);
            Run("Facade frames, awnings and rooftop equipment", TestFacadeDetailGeometry, totals);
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

        private static bool TestShortOsmEdgePreserved()
        {
            // Regression fixture for OSM building osm_b_514811508 in sector 2_-2.
            // Collapsing the ~4.5cm edge at vertices 22-23 creates a crossing that
            // is not present in the source footprint.
            var geometry = Create("short_osm_edge",
                new Vector2(1205.825550f, 761.214966f),
                new Vector2(1205.734647f, 761.487451f),
                new Vector2(1208.942522f, 762.553020f),
                new Vector2(1209.100087f, 762.081157f),
                new Vector2(1209.380877f, 762.096664f),
                new Vector2(1209.453600f, 761.888424f),
                new Vector2(1209.015244f, 761.735567f),
                new Vector2(1209.130389f, 761.412130f),
                new Vector2(1209.792972f, 761.644739f),
                new Vector2(1210.281830f, 760.264594f),
                new Vector2(1209.560664f, 760.014263f),
                new Vector2(1210.041441f, 758.656272f),
                new Vector2(1208.057730f, 757.962877f),
                new Vector2(1207.871884f, 758.226500f),
                new Vector2(1206.783064f, 758.040413f),
                new Vector2(1206.736603f, 757.807804f),
                new Vector2(1205.625563f, 757.475506f),
                new Vector2(1205.217509f, 758.820206f),
                new Vector2(1206.092199f, 759.081613f),
                new Vector2(1206.063919f, 759.170227f),
                new Vector2(1205.736667f, 759.070537f),
                new Vector2(1205.579102f, 759.584491f),
                new Vector2(1205.892213f, 759.679750f),
                new Vector2(1205.890193f, 759.688611f),
                new Vector2(1204.863996f, 759.347452f),
                new Vector2(1204.397359f, 760.740888f));

            return BuildingPolygonSanitizer.TrySanitize(geometry, out var clean) &&
                clean.Parts.Count == 1 &&
                !BuildingPolygonSanitizer.HasSelfIntersection(clean.Parts[0].Outer);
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
            // This fixture measures facade floor/window elevations only. Rooftop equipment
            // is intentionally allowed to extend above the roof and is covered by
            // TestFacadeDetailGeometry, so keep it out of this scale/bounds assertion.
            profile.enableRooftopEquipment = false;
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

        private static bool TestFacadeDetailGeometry()
        {
            var commercial = Create("facade_detail_commercial",
                new Vector2(0,0), new Vector2(0,12), new Vector2(20,12), new Vector2(20,0));
            commercial.Height = 6f;
            commercial.Category = BuildingCategory.Commercial;
            var detailedProfile = BuildingStyleProfile.CreateDefault(BuildingCategory.Commercial);
            detailedProfile.enableWindowFrames = true;
            detailedProfile.enableShopfrontAwnings = true;

            var plainProfile = BuildingStyleProfile.CreateDefault(BuildingCategory.Commercial);
            plainProfile.enableWindowFrames = false;
            plainProfile.enableShopfrontAwnings = false;
            Mesh detailed = null;
            Mesh plain = null;
            Mesh rooftop = null;
            try
            {
                detailed = BuildingFacadeBuilder.Build(commercial, detailedProfile, "fixture_facade_detailed");
                plain = BuildingFacadeBuilder.Build(commercial, plainProfile, "fixture_facade_plain");
                if (!Valid(detailed, true) || !Valid(plain, true) ||
                    detailed.vertexCount <= plain.vertexCount)
                    return false;

                var residential = Create("facade_detail_roof",
                    new Vector2(0,0), new Vector2(0,20), new Vector2(20,20), new Vector2(20,0));
                residential.Height = 6f;
                residential.Category = BuildingCategory.Residential;
                var roofProfile = BuildingStyleProfile.CreateDefault(BuildingCategory.Residential);
                roofProfile.enableRooftopEquipment = true;
                roofProfile.rooftopEquipmentChance = 1f;
                rooftop = BuildingFacadeBuilder.Build(residential, roofProfile, "fixture_rooftop_equipment");
                return Valid(rooftop, true) && rooftop.bounds.max.y > residential.Height;
            }
            finally
            {
                Dispose(detailed);
                Dispose(plain);
                Dispose(rooftop);
            }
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


    /// <summary>
    /// Full-data integrity audit for the committed OSM manifest, all sector payloads,
    /// building polygon topology and the baked sector prefab set. Read-only: does not
    /// regenerate, rename, delete or modify any source data or scene object.
    /// </summary>
    public static class KarachiWorldDataAudit
    {
        private const string SectorPrefabFolder = "Assets/Karachi/Prefabs/Sectors";

        private sealed class Totals
        {
            public int Sectors;
            public int Roads;
            public int Buildings;
            public int Parks;
            public int Water;
            public int Landuse;
            public int Railways;
            public int Waterways;
            public int Coastlines;
            public int Pois;
            public int InvalidRoads;
            public int InvalidBuildings;
            public int InvalidPolygons;
            public int InvalidLinearFeatures;
            public int InvalidPois;
            public int ManifestCountMismatches;
            public int CoordinateMismatches;
            public int DuplicateManifestCoordinates;
            public int MissingSectorFiles;
            public int MissingPrefabs;
            public int ExtraPrefabs;
            public int DuplicatePrefabs;
            public int InvalidPrefabAssets;
            public int Cancelled;
        }

        [MenuItem("Tools/Karachi/9. Audit All OSM Sector Data (Read Only)")]
        public static void Run()
        {
            Totals totals = new Totals();
            var errors = new List<string>();
            var manifest = GeoJsonLoader.LoadManifest();
            if (manifest == null || manifest.sectors == null)
            {
                EditorUtility.DisplayDialog("Karachi World Data Audit",
                    "The OSM manifest could not be loaded. No data was changed.", "OK");
                return;
            }

            var expectedCoordinates = new HashSet<Vector2Int>();
            var summed = new int[9];
            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                OsmManifestSectorEntry entry = manifest.sectors[i];
                if (entry == null)
                {
                    errors.Add("Manifest entry " + i + " is null.");
                    continue;
                }

                Vector2Int coordinate = new Vector2Int(entry.sx, -entry.sz);
                if (!expectedCoordinates.Add(coordinate))
                {
                    totals.DuplicateManifestCoordinates++;
                    errors.Add("Duplicate manifest coordinate " + coordinate + ".");
                }

                summed[0] += entry.roads;
                summed[1] += entry.buildings;
                summed[2] += entry.parks;
                summed[3] += entry.water;
                summed[4] += entry.landuse;
                summed[5] += entry.railways;
                summed[6] += entry.waterways;
                summed[7] += entry.coastlines;
                summed[8] += entry.pois;
            }

            AuditManifestTotals(manifest, summed, errors);
            var loadedCoordinates = new HashSet<Vector2Int>();
            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                if (EditorUtility.DisplayCancelableProgressBar(
                    "Karachi OSM Data Audit",
                    "Validating sector " + (i + 1) + " / " + manifest.sectors.Count,
                    (float)i / Mathf.Max(1, manifest.sectors.Count)))
                {
                    totals.Cancelled = 1;
                    break;
                }

                OsmManifestSectorEntry entry = manifest.sectors[i];
                if (entry == null) continue;
                string expectedFile = System.IO.Path.Combine(
                    GeoJsonLoader.DefaultOsmRoot, "sectors", entry.sx + "_" + entry.sz + ".json");
                if (!System.IO.File.Exists(expectedFile))
                {
                    totals.MissingSectorFiles++;
                    errors.Add("Missing sector JSON: " + expectedFile);
                    continue;
                }

                OsmSectorFile sector = GeoJsonLoader.LoadSector(entry);
                if (sector == null)
                {
                    errors.Add("Sector JSON failed to deserialize: " + expectedFile);
                    continue;
                }

                totals.Sectors++;
                Vector2Int actualCoordinate = sector.UnitySectorCoord;
                if (actualCoordinate != new Vector2Int(entry.sx, -entry.sz))
                {
                    totals.CoordinateMismatches++;
                    errors.Add("Sector coordinate mismatch in " + expectedFile +
                        ": payload resolves to " + actualCoordinate + ".");
                }
                loadedCoordinates.Add(actualCoordinate);

                AuditCount("roads", entry.roads, sector.roads != null ? sector.roads.Count : 0, totals, errors, entry);
                AuditCount("buildings", entry.buildings, sector.buildings != null ? sector.buildings.Count : 0, totals, errors, entry);
                AuditCount("parks", entry.parks, sector.parks != null ? sector.parks.Count : 0, totals, errors, entry);
                AuditCount("water", entry.water, sector.water != null ? sector.water.Count : 0, totals, errors, entry);
                AuditCount("landuse", entry.landuse, sector.landuse != null ? sector.landuse.Count : 0, totals, errors, entry);
                AuditCount("railways", entry.railways, sector.railways != null ? sector.railways.Count : 0, totals, errors, entry);
                AuditCount("waterways", entry.waterways, sector.waterways != null ? sector.waterways.Count : 0, totals, errors, entry);
                AuditCount("coastlines", entry.coastlines, sector.coastlines != null ? sector.coastlines.Count : 0, totals, errors, entry);
                AuditCount("pois", entry.pois, sector.pois != null ? sector.pois.Count : 0, totals, errors, entry);

                totals.Roads += sector.roads != null ? sector.roads.Count : 0;
                totals.Buildings += sector.buildings != null ? sector.buildings.Count : 0;
                totals.Parks += sector.parks != null ? sector.parks.Count : 0;
                totals.Water += sector.water != null ? sector.water.Count : 0;
                totals.Landuse += sector.landuse != null ? sector.landuse.Count : 0;
                totals.Railways += sector.railways != null ? sector.railways.Count : 0;
                totals.Waterways += sector.waterways != null ? sector.waterways.Count : 0;
                totals.Coastlines += sector.coastlines != null ? sector.coastlines.Count : 0;
                totals.Pois += sector.pois != null ? sector.pois.Count : 0;

                AuditRoads(sector, totals, errors);
                AuditBuildings(sector, totals, errors);
                AuditPolygons("parks", sector.parks, entry, totals, errors);
                AuditPolygons("water", sector.water, entry, totals, errors);
                AuditPolygons("landuse", sector.landuse, entry, totals, errors);
                AuditLines("railways", sector.railways, entry, totals, errors);
                AuditLines("waterways", sector.waterways, entry, totals, errors);
                AuditLines("coastlines", sector.coastlines, entry, totals, errors);
                AuditPois(sector, entry, totals, errors);
            }

            if (totals.Cancelled == 0)
                AuditPrefabCoverage(expectedCoordinates, totals, errors);

            EditorUtility.ClearProgressBar();
            string summary = BuildSummary(manifest, totals, errors);
            if (totals.Cancelled != 0)
                Debug.LogWarning("[Karachi World Data Audit] Cancelled by user. Partial report follows.\n" + summary);
            else if (errors.Count == 0)
                Debug.Log("[Karachi World Data Audit] PASS\n" + summary);
            else
                Debug.LogError("[Karachi World Data Audit] FAIL\n" + summary);

            EditorUtility.DisplayDialog(
                "Karachi World Data Audit",
                summary + (totals.Cancelled != 0 ? "\n\nAudit cancelled; results are partial." :
                    errors.Count == 0 ? "\n\nAll audited checks passed." : "\n\nSee Console for the complete error list."),
                "OK");
        }

        private static void AuditManifestTotals(OsmManifest manifest, int[] sums, List<string> errors)
        {
            if (manifest.totals == null)
            {
                errors.Add("Manifest totals object is missing.");
                return;
            }

            // The source-feature totals for linear OSM features are intentionally smaller
            // than their clipped sector-fragment totals. Compare sector arrays against the
            // explicit *Fragments fields, not the distinct source-feature counts.
            int[] declaredFragments =
            {
                manifest.totals.roadFragments,
                manifest.totals.buildings,
                manifest.totals.parks,
                manifest.totals.water,
                manifest.totals.landuse,
                manifest.totals.railwayFragments,
                manifest.totals.waterwayFragments,
                manifest.totals.coastlineFragments,
                manifest.totals.pois
            };
            string[] names = { "road fragments", "buildings", "parks", "water", "landuse",
                "railway fragments", "waterway fragments", "coastline fragments", "pois" };
            for (int i = 0; i < sums.Length; i++)
            {
                if (sums[i] != declaredFragments[i])
                    errors.Add("Manifest total mismatch for " + names[i] +
                        ": sector records sum to " + sums[i] + ", manifest declares " + declaredFragments[i] + ".");
            }

            if (manifest.totals.roads > manifest.totals.roadFragments)
                errors.Add("Distinct source road count exceeds clipped road-fragment count.");
            if (manifest.totals.railways > manifest.totals.railwayFragments)
                errors.Add("Distinct source railway count exceeds clipped railway-fragment count.");
            if (manifest.totals.waterways > manifest.totals.waterwayFragments)
                errors.Add("Distinct source waterway count exceeds clipped waterway-fragment count.");
            if (manifest.totals.coastlines > manifest.totals.coastlineFragments)
                errors.Add("Distinct source coastline count exceeds clipped coastline-fragment count.");

            if (manifest.totals.sectors != manifest.sectors.Count)
                errors.Add("Manifest sector total declares " + manifest.totals.sectors +
                    " but contains " + manifest.sectors.Count + " entries.");
        }

        private static void AuditCount(string name, int expected, int actual,
            Totals totals, List<string> errors, OsmManifestSectorEntry entry)
        {
            if (expected == actual) return;
            totals.ManifestCountMismatches++;
            errors.Add("Sector " + entry.key + " " + name + " count mismatch: manifest " +
                expected + ", JSON " + actual + ".");
        }

        private static void AuditRoads(OsmSectorFile sector, Totals totals, List<string> errors)
        {
            if (sector.roads == null) return;
            for (int i = 0; i < sector.roads.Count; i++)
            {
                OsmRoad road = sector.roads[i];
                if (road == null || road.points == null || road.points.Count < 2 ||
                    !Finite(road.width) || road.width <= 0f || !FinitePoints(road.points))
                {
                    totals.InvalidRoads++;
                    errors.Add("Invalid road geometry in sector " + sector.sx + "_" + sector.sz + " at index " + i + ".");
                }
            }
        }

        private static void AuditBuildings(OsmSectorFile sector, Totals totals, List<string> errors)
        {
            if (sector.buildings == null) return;
            for (int i = 0; i < sector.buildings.Count; i++)
            {
                OsmBuilding source = sector.buildings[i];
                if (!BuildingGeometryAdapter.TryConvert(source, out BuildingGeometry geometry) ||
                    !BuildingPolygonSanitizer.TrySanitize(geometry, out _))
                {
                    totals.InvalidBuildings++;
                    errors.Add("Invalid building topology in sector " + sector.sx + "_" + sector.sz +
                        " at index " + i + " (OSM id " + (source != null ? source.id : "<null>") + ").");
                }
            }
        }

        private static void AuditPolygons(string kind, List<OsmPolygonFeature> features,
            OsmManifestSectorEntry entry, Totals totals, List<string> errors)
        {
            if (features == null) return;
            for (int i = 0; i < features.Count; i++)
            {
                OsmPolygonFeature feature = features[i];
                if (feature == null || feature.polygon == null || feature.polygon.Count < 3 ||
                    !FinitePoints(feature.polygon))
                {
                    totals.InvalidPolygons++;
                    errors.Add("Invalid " + kind + " polygon in sector " + entry.key + " at index " + i + ".");
                }
            }
        }

        private static void AuditLines(string kind, List<OsmLinearFeature> features,
            OsmManifestSectorEntry entry, Totals totals, List<string> errors)
        {
            if (features == null) return;
            for (int i = 0; i < features.Count; i++)
            {
                OsmLinearFeature feature = features[i];
                if (feature == null || feature.points == null || feature.points.Count < 2 ||
                    !Finite(feature.width) || !FinitePoints(feature.points))
                {
                    totals.InvalidLinearFeatures++;
                    errors.Add("Invalid " + kind + " line in sector " + entry.key + " at index " + i + ".");
                }
            }
        }

        private static void AuditPois(OsmSectorFile sector, OsmManifestSectorEntry entry,
            Totals totals, List<string> errors)
        {
            if (sector.pois == null) return;
            for (int i = 0; i < sector.pois.Count; i++)
            {
                OsmPoi poi = sector.pois[i];
                if (poi == null || !Finite(poi.x) || !Finite(poi.z))
                {
                    totals.InvalidPois++;
                    errors.Add("Invalid POI in sector " + entry.key + " at index " + i + ".");
                }
            }
        }

        private static bool FinitePoints(List<OsmPoint2D> points)
        {
            for (int i = 0; i < points.Count; i++)
                if (points[i] == null || !Finite(points[i].x) || !Finite(points[i].z)) return false;
            return true;
        }

        private static bool Finite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);

        private static void AuditPrefabCoverage(HashSet<Vector2Int> expected, Totals totals, List<string> errors)
        {
            var actual = new HashSet<Vector2Int>();
            string[] guids = AssetDatabase.FindAssets("t:Prefab", new[] { SectorPrefabFolder });
            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                string name = System.IO.Path.GetFileNameWithoutExtension(path);
                if (!TryParseSectorName(name, out Vector2Int coord)) continue;
                GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                if (prefab == null || !System.IO.File.Exists(path + ".meta"))
                {
                    totals.InvalidPrefabAssets++;
                    errors.Add("Sector prefab or metadata is invalid: " + path);
                    continue;
                }
                if (!actual.Add(coord))
                {
                    totals.DuplicatePrefabs++;
                    errors.Add("Duplicate sector prefab coordinate " + coord + ".");
                }
            }

            foreach (Vector2Int coordinate in expected)
                if (!actual.Contains(coordinate))
                {
                    totals.MissingPrefabs++;
                    errors.Add("Missing sector prefab for coordinate " + coordinate + ".");
                }

            foreach (Vector2Int coordinate in actual)
                if (!expected.Contains(coordinate))
                {
                    totals.ExtraPrefabs++;
                    errors.Add("Extra sector prefab coordinate " + coordinate + ".");
                }
        }

        private static bool TryParseSectorName(string name, out Vector2Int coord)
        {
            coord = default;
            if (!name.StartsWith("Sector_", StringComparison.Ordinal)) return false;
            string[] parts = name.Substring("Sector_".Length).Split('_');
            if (parts.Length != 2 ||
                !int.TryParse(parts[0], System.Globalization.NumberStyles.Integer,
                    System.Globalization.CultureInfo.InvariantCulture, out int x) ||
                !int.TryParse(parts[1], System.Globalization.NumberStyles.Integer,
                    System.Globalization.CultureInfo.InvariantCulture, out int z))
                return false;
            coord = new Vector2Int(x, z);
            return true;
        }

        private static string BuildSummary(OsmManifest manifest, Totals t, List<string> errors)
        {
            return "Manifest sectors: " + manifest.sectors.Count +
                " / declared " + (manifest.totals != null ? manifest.totals.sectors : -1) +
                "\nSector JSON files loaded: " + t.Sectors +
                "\nRoads: " + t.Roads + " (invalid " + t.InvalidRoads + ")" +
                "\nBuildings: " + t.Buildings + " (invalid topology " + t.InvalidBuildings + ")" +
                "\nParks/water/landuse: " + t.Parks + " / " + t.Water + " / " + t.Landuse +
                " (invalid polygons " + t.InvalidPolygons + ")" +
                "\nRailways/waterways/coastlines: " + t.Railways + " / " + t.Waterways + " / " + t.Coastlines +
                " (invalid lines " + t.InvalidLinearFeatures + ")" +
                "\nPOIs: " + t.Pois + " (invalid " + t.InvalidPois + ")" +
                "\nManifest/JSON count mismatches: " + t.ManifestCountMismatches +
                "\nCoordinate mismatches: " + t.CoordinateMismatches +
                "\nDuplicate manifest coordinates: " + t.DuplicateManifestCoordinates +
                "\nMissing sector files: " + t.MissingSectorFiles +
                "\nSector prefabs missing/extra/duplicate/invalid: " + t.MissingPrefabs + " / " +
                t.ExtraPrefabs + " / " + t.DuplicatePrefabs + " / " + t.InvalidPrefabAssets +
                "\nAudit errors: " + errors.Count +
                (errors.Count > 0 ? "\n\nFirst 30 errors:\n - " +
                    string.Join("\n - ", errors.GetRange(0, Mathf.Min(30, errors.Count))) : string.Empty);
        }
    }

}
