using System.Collections.Generic;
using Karachi.Core;
using Karachi.GeoOsm;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Procedural mesh builders converting pre-projected OSM sector features (with Three.js->Unity Z-flip),
    /// flyovers, bridges, and Chowrangi roundabouts into clean combined Unity Mesh assets.
    /// </summary>
    public static class KarachiMeshBuilders
    {
        public static Mesh BuildRoadRibbon(OsmRoad road, float yOffset = 0.04f)
        {
            var mesh = new Mesh { name = $"Road_{road.id}" };
            if (road.points == null || road.points.Count < 2) return mesh;

            var verts = new List<Vector3>();
            var uvs = new List<Vector2>();
            var tris = new List<int>();
            float halfW = Mathf.Max(2.2f, road.width * 0.5f);
            float distAcc = 0f;

            for (int i = 0; i < road.points.Count; i++)
            {
                Vector3 p = road.points[i].ToUnity(yOffset);
                Vector3 dir;
                if (i == 0) dir = (road.points[1].ToUnity(yOffset) - p).normalized;
                else if (i == road.points.Count - 1) dir = (p - road.points[i - 1].ToUnity(yOffset)).normalized;
                else dir = (road.points[i + 1].ToUnity(yOffset) - road.points[i - 1].ToUnity(yOffset)).normalized;

                if (dir.sqrMagnitude < 0.001f) dir = Vector3.forward;
                Vector3 left = new Vector3(-dir.z, 0f, dir.x);
                if (i > 0) distAcc += Vector3.Distance(road.points[i - 1].ToUnity(yOffset), p);

                verts.Add(p + left * halfW);
                verts.Add(p - left * halfW);
                uvs.Add(new Vector2(0f, distAcc * 0.12f));
                uvs.Add(new Vector2(1f, distAcc * 0.12f));

                if (i > 0)
                {
                    int b = (i - 1) * 2;
                    // Clockwise winding facing +Y up in Unity left-handed space
                    tris.Add(b); tris.Add(b + 2); tris.Add(b + 1);
                    tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
                }
            }

            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        /// <summary>
        /// Builds one lightweight oriented-box mesh for every valid building footprint.
        /// Used as a distant LOD representation, while the detailed polygon mesh remains LOD0.
        /// </summary>
        public static Mesh BuildBuildingLowLod(IList<OsmBuilding> buildings, string meshName)
        {
            var mesh = new Mesh
            {
                name = meshName,
                indexFormat = UnityEngine.Rendering.IndexFormat.UInt32
            };
            if (buildings == null || buildings.Count == 0) return mesh;

            var vertices = new List<Vector3>(buildings.Count * 8);
            var triangles = new List<int>(buildings.Count * 36);
            var uvs = new List<Vector2>(buildings.Count * 8);

            // Cube faces, with each face split into two triangles.
            int[] cubeTriangles =
            {
                0, 1, 2, 0, 2, 3,       // bottom (-Y)
                4, 6, 5, 4, 7, 6,       // roof (+Y)
                0, 5, 1, 0, 4, 5,       // side (-Z)
                1, 6, 2, 1, 5, 6,       // side (+X)
                2, 7, 3, 2, 6, 7,       // side (+Z)
                3, 4, 0, 3, 7, 4        // side (-X)
            };

            foreach (var building in buildings)
            {
                if (building == null || building.w <= 0f || building.d <= 0f || building.h <= 0f)
                    continue;

                int baseIndex = vertices.Count;
                float halfW = building.w * 0.5f;
                float halfD = building.d * 0.5f;
                var center = building.CenterUnity(0f);
                // rotationY is measured in source (+Z south) coordinates.
                // The box is converted to Unity (+Z north), so yaw is negated once.
                var rotation = Quaternion.Euler(0f, -building.rotationY * Mathf.Rad2Deg, 0f);

                Vector3[] local =
                {
                    new Vector3(-halfW, 0f, -halfD),
                    new Vector3( halfW, 0f, -halfD),
                    new Vector3( halfW, 0f,  halfD),
                    new Vector3(-halfW, 0f,  halfD),
                    new Vector3(-halfW, building.h, -halfD),
                    new Vector3( halfW, building.h, -halfD),
                    new Vector3( halfW, building.h,  halfD),
                    new Vector3(-halfW, building.h,  halfD)
                };

                for (int i = 0; i < local.Length; i++)
                {
                    Vector3 point = center + rotation * local[i];
                    vertices.Add(point);
                    uvs.Add(new Vector2(point.x * 0.025f, point.z * 0.025f));
                }

                for (int i = 0; i < cubeTriangles.Length; i++)
                    triangles.Add(baseIndex + cubeTriangles[i]);
            }

            if (vertices.Count == 0) return mesh;
            mesh.SetVertices(vertices);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(triangles, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        public static Mesh BuildLinearRibbon(IList<OsmPoint2D> points, float width, float yOffset, string meshName)
        {
            var mesh = new Mesh { name = meshName };
            if (points == null || points.Count < 2) return mesh;

            var verts = new List<Vector3>();
            var uvs = new List<Vector2>();
            var tris = new List<int>();
            float halfW = Mathf.Max(0.12f, width * 0.5f);
            float distAcc = 0f;

            for (int i = 0; i < points.Count; i++)
            {
                Vector3 p = points[i].ToUnity(yOffset);
                Vector3 dir;
                if (i == 0) dir = (points[1].ToUnity(yOffset) - p).normalized;
                else if (i == points.Count - 1) dir = (p - points[i - 1].ToUnity(yOffset)).normalized;
                else dir = (points[i + 1].ToUnity(yOffset) - points[i - 1].ToUnity(yOffset)).normalized;

                if (dir.sqrMagnitude < 0.001f) continue;
                Vector3 left = new Vector3(-dir.z, 0f, dir.x);
                if (i > 0) distAcc += Vector3.Distance(points[i - 1].ToUnity(yOffset), p);

                verts.Add(p + left * halfW);
                verts.Add(p - left * halfW);
                uvs.Add(new Vector2(0f, distAcc * 0.12f));
                uvs.Add(new Vector2(1f, distAcc * 0.12f));

                if (verts.Count >= 4)
                {
                    int b = verts.Count - 4;
                    tris.Add(b); tris.Add(b + 2); tris.Add(b + 1);
                    tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
                }
            }

            if (verts.Count < 4) return mesh;
            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        public static Mesh BuildExtrudedPolygon(IList<OsmPoint2D> polygon, float height, float baseY = 0f, string meshName = "Extrusion")
        {
            var mesh = new Mesh { name = meshName };
            if (polygon == null || polygon.Count < 3) return mesh;

            int count = polygon.Count;
            if (count >= 4 &&
                Mathf.Abs(polygon[0].x - polygon[count - 1].x) < 0.05f &&
                Mathf.Abs(polygon[0].z - polygon[count - 1].z) < 0.05f)
            {
                count--;
            }
            if (count < 3) return mesh;

            var verts = new List<Vector3>();
            var uvs = new List<Vector2>();
            var tris = new List<int>();

            // Build side walls
            for (int i = 0; i < count; i++)
            {
                int next = (i + 1) % count;
                Vector3 a0 = polygon[i].ToUnity(baseY);
                Vector3 b0 = polygon[next].ToUnity(baseY);
                Vector3 a1 = a0 + Vector3.up * height;
                Vector3 b1 = b0 + Vector3.up * height;
                float edgeLen = Vector3.Distance(a0, b0);

                int idx = verts.Count;
                verts.Add(a0); verts.Add(b0); verts.Add(a1); verts.Add(b1);
                uvs.Add(new Vector2(0f, 0f));
                uvs.Add(new Vector2(edgeLen * 0.25f, 0f));
                uvs.Add(new Vector2(0f, height * 0.25f));
                uvs.Add(new Vector2(edgeLen * 0.25f, height * 0.25f));

                tris.Add(idx); tris.Add(idx + 2); tris.Add(idx + 1);
                tris.Add(idx + 1); tris.Add(idx + 2); tris.Add(idx + 3);
            }

            // Build flat roof fan around centroid
            Vector3 center = Vector3.zero;
            for (int i = 0; i < count; i++) center += polygon[i].ToUnity(baseY + height);
            center /= count;
            int cIdx = verts.Count;
            verts.Add(center);
            uvs.Add(new Vector2(0.5f, 0.5f));
            for (int i = 0; i < count; i++)
            {
                Vector3 p = polygon[i].ToUnity(baseY + height);
                verts.Add(p);
                uvs.Add(new Vector2(p.x * 0.08f, p.z * 0.08f));
            }
            for (int i = 0; i < count; i++)
            {
                int next = (i + 1) % count;
                tris.Add(cIdx);
                tris.Add(cIdx + 1 + next);
                tris.Add(cIdx + 1 + i);
            }

            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        public static Mesh BuildFlyoverDeckMesh(KarachiFlyoverDef f)
        {
            var mesh = new Mesh { name = $"Bridge_{f.id}" };
            float halfW = f.width * 0.5f;
            float halfD = f.deckLength * 0.5f;
            float totalH = halfD + f.rampLength;

            float[] vStations = { -totalH, -halfD, halfD, totalH };
            float[] yStations = { 0.05f, f.deckY, f.deckY, 0.05f };

            var verts = new List<Vector3>();
            var uvs = new List<Vector2>();
            var tris = new List<int>();

            for (int i = 0; i < vStations.Length; i++)
            {
                verts.Add(new Vector3(-halfW, yStations[i], vStations[i]));
                verts.Add(new Vector3( halfW, yStations[i], vStations[i]));
                float vUv = (vStations[i] + totalH) * 0.1f;
                uvs.Add(new Vector2(0f, vUv));
                uvs.Add(new Vector2(1f, vUv));
                if (i > 0)
                {
                    int b = (i - 1) * 2;
                    tris.Add(b); tris.Add(b + 2); tris.Add(b + 1);
                    tris.Add(b + 1); tris.Add(b + 2); tris.Add(b + 3);
                }
            }

            mesh.SetVertices(verts);
            mesh.SetUVs(0, uvs);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }
    }
}
