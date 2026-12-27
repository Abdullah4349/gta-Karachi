using System;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Read-only audit of baked sector prefabs. Detects missing building render/collision meshes
    /// and bounds mismatches that can manifest as invisible walls or uncollidable building faces.
    /// </summary>
    public static class KarachiBuildingPrefabAudit
    {
        private const string SectorPrefabFolder = "Assets/Karachi/Prefabs/Sectors";
        private const float BoundsTolerance = 0.05f;
        private const float SurfaceAreaRelativeTolerance = 0.015f;

        [MenuItem("Tools/Karachi/Stage 2/Audit All Baked Building Colliders")]
        public static void AuditAllSectors()
        {
            string[] guids = AssetDatabase.FindAssets("t:Prefab", new[] { SectorPrefabFolder });
            int sectorPrefabCount = 0;
            int passed = 0;
            int warnings = 0;
            int errors = 0;
            int totalRenderMeshes = 0;
            int totalCollisionMeshes = 0;
            int surfaceAreaMismatches = 0;

            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                string prefabName = System.IO.Path.GetFileNameWithoutExtension(path);
                // KarachiStructures.prefab is a separate static landmark/bridge asset,
                // not a streamed sector prefab. Do not apply the sector hierarchy contract to it.
                if (!prefabName.StartsWith("Sector_", StringComparison.Ordinal))
                    continue;
                sectorPrefabCount++;
                GameObject root = null;
                try
                {
                    root = PrefabUtility.LoadPrefabContents(path);
                    if (root == null)
                    {
                        errors++;
                        Debug.LogError("[Karachi Building Prefab Audit] Could not load prefab: " + path);
                        continue;
                    }

                    Transform buildingsRoot = root.transform.Find("Buildings");
                    Transform collidersRoot = root.transform.Find("BuildingColliders");
                    if (buildingsRoot == null || collidersRoot == null)
                    {
                        errors++;
                        Debug.LogError("[Karachi Building Prefab Audit] Missing Buildings or BuildingColliders root: " + path);
                        continue;
                    }

                    Bounds renderBounds = new Bounds();
                    bool hasRenderBounds = false;
                    int renderMeshes = 0;
                    double renderSurfaceArea = 0d;
                    MeshFilter[] filters = buildingsRoot.GetComponentsInChildren<MeshFilter>(true);
                    for (int f = 0; f < filters.Length; f++)
                    {
                        MeshFilter filter = filters[f];
                        if (filter == null || filter.sharedMesh == null) continue;
                        if (filter.transform == null ||
                            !filter.transform.name.StartsWith("Palette_", StringComparison.Ordinal))
                            continue;

                        MeshRenderer renderer = filter.GetComponent<MeshRenderer>();
                        if (renderer == null || filter.sharedMesh.vertexCount == 0)
                        {
                            errors++;
                            Debug.LogError("[Karachi Building Prefab Audit] Invalid LOD0 render mesh in " + path +
                                " at " + filter.transform.name);
                            continue;
                        }

                        if (!hasRenderBounds)
                        {
                            renderBounds = renderer.bounds;
                            hasRenderBounds = true;
                        }
                        else renderBounds.Encapsulate(renderer.bounds);
                        renderSurfaceArea += MeshSurfaceArea(filter.sharedMesh, filter.transform.localToWorldMatrix);
                        renderMeshes++;
                    }

                    MeshCollider[] colliders = collidersRoot.GetComponentsInChildren<MeshCollider>(true);
                    Bounds collisionBounds = new Bounds();
                    bool hasCollisionBounds = false;
                    int collisionMeshes = 0;
                    double collisionSurfaceArea = 0d;
                    for (int m = 0; m < colliders.Length; m++)
                    {
                        MeshCollider collider = colliders[m];
                        if (collider == null) continue;
                        if (collider.sharedMesh == null || collider.sharedMesh.vertexCount == 0 ||
                            collider.sharedMesh.triangles.Length < 3)
                        {
                            errors++;
                            Debug.LogError("[Karachi Building Prefab Audit] Missing/empty building collision mesh in " + path);
                            continue;
                        }
                        if (collider.convex)
                        {
                            errors++;
                            Debug.LogError("[Karachi Building Prefab Audit] Building collision mesh must be non-convex: " + path);
                        }
                        if (!collider.enabled)
                        {
                            warnings++;
                            Debug.LogWarning("[Karachi Building Prefab Audit] Building collider is disabled in prefab asset: " + path);
                        }

                        if (!hasCollisionBounds)
                        {
                            collisionBounds = collider.bounds;
                            hasCollisionBounds = true;
                        }
                        else collisionBounds.Encapsulate(collider.bounds);
                        collisionSurfaceArea += MeshSurfaceArea(collider.sharedMesh, collider.transform.localToWorldMatrix);
                        collisionMeshes++;
                    }

                    totalRenderMeshes += renderMeshes;
                    totalCollisionMeshes += collisionMeshes;

                    if (hasRenderBounds != hasCollisionBounds)
                    {
                        errors++;
                        Debug.LogError("[Karachi Building Prefab Audit] Render/collision presence mismatch in " + path +
                            ". Render meshes: " + renderMeshes + ", collision meshes: " + collisionMeshes);
                    }
                    else if (hasRenderBounds)
                    {
                        bool prefabPassed = true;
                        float mismatch = MaxBoundsDifference(renderBounds, collisionBounds);
                        if (mismatch > BoundsTolerance)
                        {
                            errors++;
                            prefabPassed = false;
                            Debug.LogError("[Karachi Building Prefab Audit] Possible invisible-wall or missing-collision mismatch in " +
                                path + ". Max bounds delta: " + mismatch.ToString("0.000") + " units.");
                        }

                        double largestArea = Math.Max(renderSurfaceArea, collisionSurfaceArea);
                        double relativeAreaDelta = largestArea > 0.0001d
                            ? Math.Abs(renderSurfaceArea - collisionSurfaceArea) / largestArea
                            : 0d;
                        if (relativeAreaDelta > SurfaceAreaRelativeTolerance)
                        {
                            errors++;
                            prefabPassed = false;
                            surfaceAreaMismatches++;
                            Debug.LogError("[Karachi Building Prefab Audit] Render/collision surface-area mismatch in " +
                                path + ". Render: " + renderSurfaceArea.ToString("0.00") +
                                " m², collision: " + collisionSurfaceArea.ToString("0.00") +
                                " m², relative delta: " + (relativeAreaDelta * 100d).ToString("0.00") +
                                "%. This can indicate incomplete wall/roof collision or extra invisible collision faces.");
                        }
                        if (prefabPassed) passed++;
                    }
                    else
                    {
                        // Empty building sectors are valid if they contain no render or collision mesh.
                        passed++;
                    }

                    MonoBehaviour[] behaviours = root.GetComponentsInChildren<MonoBehaviour>(true);
                    for (int b = 0; b < behaviours.Length; b++)
                    {
                        if (behaviours[b] == null)
                        {
                            warnings++;
                            Debug.LogWarning("[Karachi Building Prefab Audit] Missing script component in " + path);
                            break;
                        }
                    }
                }
                catch (Exception exception)
                {
                    errors++;
                    Debug.LogError("[Karachi Building Prefab Audit] Exception auditing " + path + ": " + exception);
                }
                finally
                {
                    if (root != null)
                        PrefabUtility.UnloadPrefabContents(root);
                }

                if ((i + 1) % 50 == 0)
                    EditorUtility.DisplayProgressBar("Karachi Building Prefab Audit",
                        "Checking sector prefab " + (i + 1) + " / " + guids.Length,
                        guids.Length == 0 ? 1f : (float)(i + 1) / guids.Length);
            }

            EditorUtility.ClearProgressBar();
            string summary = "Sector prefabs: " + sectorPrefabCount +
                "\nPassed: " + passed +
                "\nWarnings: " + warnings +
                "\nErrors: " + errors +
                "\nLOD0 render meshes: " + totalRenderMeshes +
                "\nBuilding collision meshes: " + totalCollisionMeshes +
                "\nSurface-area mismatches: " + surfaceAreaMismatches +
                "\n\nBounds tolerance: " + BoundsTolerance.ToString("0.00") + " Unity units." +
                "\nSurface-area tolerance: " + (SurfaceAreaRelativeTolerance * 100f).ToString("0.0") + "%." +
                "\nThis is an asset-structure/bounds audit, not a Play Mode collision test.";
            if (errors == 0)
                Debug.Log("[Karachi Building Prefab Audit] " + summary);
            else
                Debug.LogError("[Karachi Building Prefab Audit] " + summary);
            EditorUtility.DisplayDialog("Karachi Building Prefab Audit", summary, "OK");
        }

        private static double MeshSurfaceArea(Mesh mesh, Matrix4x4 localToWorld)
        {
            if (mesh == null) return 0d;
            Vector3[] vertices = mesh.vertices;
            int[] triangles = mesh.triangles;
            double area = 0d;
            for (int i = 0; i + 2 < triangles.Length; i += 3)
            {
                Vector3 a = localToWorld.MultiplyPoint3x4(vertices[triangles[i]]);
                Vector3 b = localToWorld.MultiplyPoint3x4(vertices[triangles[i + 1]]);
                Vector3 c = localToWorld.MultiplyPoint3x4(vertices[triangles[i + 2]]);
                area += Vector3.Cross(b - a, c - a).magnitude * 0.5d;
            }
            return area;
        }

        private static float MaxBoundsDifference(Bounds a, Bounds b)
        {
            Vector3 min = a.min - b.min;
            Vector3 max = a.max - b.max;
            return Mathf.Max(
                Mathf.Abs(min.x), Mathf.Abs(min.y), Mathf.Abs(min.z),
                Mathf.Abs(max.x), Mathf.Abs(max.y), Mathf.Abs(max.z));
        }
    }
}