using System;
using System.Collections.Generic;
using System.IO;
using Karachi.Core;
using Karachi.Buildings;
using Karachi.GeoOsm;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Editor window baking the copied OSM sector JSON files + 27 Karachi bridges + 17 roundabouts
    /// into streaming-ready sector prefabs under Assets/Karachi/Prefabs/Sectors/.
    /// </summary>
    public sealed class OsmSectorBakerWindow : EditorWindow
    {
        private Material _roadMaterial;
        private Material _buildingMaterial;
        private Material _parkMaterial;
        private Material _railMaterial;
        private Material _waterMaterial;
        private Material _bridgeMaterial;
        private BuildingStyleLibrarySO _styleLibrary;
        private const bool BakeColliders = true;
        private string _outputFolder = "Assets/Karachi/Prefabs/Sectors";

        private void OnEnable()
        {
            // Resolve the project's existing shared materials automatically. Only
            // optional rail/water overrides remain user-configurable.
            if (_roadMaterial == null)
                _roadMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Road.mat");
            if (_buildingMaterial == null)
                _buildingMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Building.mat");
            if (_parkMaterial == null)
                _parkMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Park.mat");
            if (_bridgeMaterial == null)
                _bridgeMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Bridge.mat");
            if (_styleLibrary == null)
                _styleLibrary = AssetDatabase.LoadAssetAtPath<BuildingStyleLibrarySO>(
                    "Assets/Karachi/ScriptableObjects/Buildings/KarachiBuildingStyleLibrary.asset");
        }

        [MenuItem("Tools/Karachi/3. Open OSM Sector Baker Window")]
        public static void Open()
        {
            GetWindow<OsmSectorBakerWindow>("Karachi OSM Baker");
        }

        private void OnGUI()
        {
            GUILayout.Label("Greater Karachi OSM Sector Baker", EditorStyles.boldLabel);
            EditorGUILayout.HelpBox(
                "Reads every sector listed in Assets/Karachi/Data/Osm/manifest.json, flips Three.js +Z South to Unity +Z North, " +
                "and saves combined 500 Unity-unit prefabs (~2.5km real-world per sector at scale 0.20) ready for WorldStreamer.",
                MessageType.Info);

            _roadMaterial = (Material)EditorGUILayout.ObjectField("Road Material", _roadMaterial, typeof(Material), false);
            _buildingMaterial = (Material)EditorGUILayout.ObjectField("Building Material", _buildingMaterial, typeof(Material), false);
            _parkMaterial = (Material)EditorGUILayout.ObjectField("Park Material", _parkMaterial, typeof(Material), false);
            _railMaterial = (Material)EditorGUILayout.ObjectField("Rail Material", _railMaterial, typeof(Material), false);
            _waterMaterial = (Material)EditorGUILayout.ObjectField("Waterway Material", _waterMaterial, typeof(Material), false);
            _bridgeMaterial = (Material)EditorGUILayout.ObjectField("Bridge Material", _bridgeMaterial, typeof(Material), false);
            _styleLibrary = (BuildingStyleLibrarySO)EditorGUILayout.ObjectField("Building Style Library", _styleLibrary, typeof(BuildingStyleLibrarySO), false);
            if (_styleLibrary == null) _styleLibrary = AssetDatabase.LoadAssetAtPath<BuildingStyleLibrarySO>("Assets/Karachi/ScriptableObjects/Buildings/KarachiBuildingStyleLibrary.asset");
            EditorGUILayout.HelpBox("Physics colliders are baked for roads, buildings, parks and structures. Use Tools > Karachi > Buildings > Toggle Collider Debug to inspect them.", MessageType.Info);
            _outputFolder = EditorGUILayout.TextField("Output Folder", _outputFolder);

            if (GUILayout.Button("Bake All OSM Sectors", GUILayout.Height(34)))
            {
                BakeAllSectors();
            }
            if (GUILayout.Button("Bake 27 Bridges & 17 Roundabouts Prefab", GUILayout.Height(28)))
            {
                BakeStructuresPrefab();
            }
        }

        private void BakeAllSectors()
        {
            if (_roadMaterial == null) _roadMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Road.mat");
            if (_buildingMaterial == null) _buildingMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Building.mat");
            if (_parkMaterial == null) _parkMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Park.mat");
            if (_bridgeMaterial == null) _bridgeMaterial = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Bridge.mat");
            if (_styleLibrary == null) _styleLibrary = KarachiBuildingStyleSetup.EnsureStyleAssets();
            if (string.IsNullOrWhiteSpace(_outputFolder) || !_outputFolder.StartsWith("Assets/", StringComparison.Ordinal))
            {
                EditorUtility.DisplayDialog("Karachi OSM Baker",
                    "Output Folder must be inside the Unity Assets directory.", "OK");
                return;
            }
            EnsureAssetFolder(_outputFolder);
            EnsureAssetFolder("Assets/Karachi/GeneratedMeshes");
            var manifest = GeoJsonLoader.LoadManifest();
            if (manifest?.sectors == null)
            {
                Debug.LogError("[OsmSectorBaker] Missing OSM manifest.json");
                return;
            }

            int groundLayer = LayerMask.NameToLayer("Ground");
            int bldgLayer = LayerMask.NameToLayer("Buildings");

            int bakedCount = 0;
            var failedSectors = new List<string>();
            GameObject activeRoot = null;

            try
            {
                for (int i = 0; i < manifest.sectors.Count; i++)
                {
                    var entry = manifest.sectors[i];
                    EditorUtility.DisplayProgressBar("Baking Karachi OSM Sectors", entry.key, i / (float)manifest.sectors.Count);
                    var sector = GeoJsonLoader.LoadSector(entry);
                    if (sector == null)
                    {
                        failedSectors.Add(entry.key + " (sector JSON could not be loaded)");
                        continue;
                    }

                    activeRoot = new GameObject($"Sector_{sector.sx}_{-sector.sz}");
                    var root = activeRoot;
                    var roadsRoot = new GameObject("Roads");
                    roadsRoot.transform.SetParent(root.transform);
                    var bldgRoot = new GameObject("Buildings");
                    bldgRoot.transform.SetParent(root.transform);
                    var colRoot = new GameObject("BuildingColliders");
                    colRoot.transform.SetParent(root.transform);
                    var detailRoot = new GameObject("DetailProps");
                    detailRoot.transform.SetParent(root.transform);
                    Bounds groundBounds = new Bounds();
                    bool hasGroundBounds = false;

                    // Bake Roads
                    var roadCombines = new List<CombineInstance>();
                    foreach (var r in sector.roads ?? new List<OsmRoad>())
                    {
                        var m = KarachiMeshBuilders.BuildRoadRibbon(r, 0.04f);
                        if (m.vertexCount == 0) continue;
                        roadCombines.Add(new CombineInstance { mesh = m, transform = Matrix4x4.identity });
                    }
                    if (roadCombines.Count > 0)
                    {
                        var roadMesh = CombineMeshesAndRelease(
                            roadCombines, $"Roads_{sector.sx}_{-sector.sz}");
                        roadMesh = SaveMeshAsset(roadMesh, $"Roads_{sector.sx}_{-sector.sz}");
                        if (!hasGroundBounds) { groundBounds = roadMesh.bounds; hasGroundBounds = true; }
                        else groundBounds.Encapsulate(roadMesh.bounds);
                        var mf = roadsRoot.AddComponent<MeshFilter>();
                        mf.sharedMesh = roadMesh;
                        var mr = roadsRoot.AddComponent<MeshRenderer>();
                        mr.sharedMaterial = _roadMaterial;
                        if (groundLayer >= 0) roadsRoot.layer = groundLayer;
                        if (BakeColliders)
                        {
                            var mc = roadsRoot.AddComponent<MeshCollider>();
                            mc.sharedMesh = roadMesh;
                        }
                    }

                    // Bake imported railway centerlines (visual only; no collision mesh).
                    var railwayCombines = new List<CombineInstance>();
                    foreach (var line in sector.railways ?? new List<OsmLinearFeature>())
                    {
                        var mesh = KarachiMeshBuilders.BuildLinearRibbon(
                            line.points, line.width, 0.025f, $"Rail_{line.id}");
                        if (mesh.vertexCount > 0)
                            railwayCombines.Add(new CombineInstance { mesh = mesh, transform = Matrix4x4.identity });
                    }
                    if (railwayCombines.Count > 0)
                    {
                        var railGo = new GameObject("Railways");
                        railGo.transform.SetParent(root.transform);
                        var railMesh = CombineMeshesAndRelease(
                            railwayCombines, $"Railways_{sector.sx}_{-sector.sz}");
                        railMesh = SaveMeshAsset(railMesh, $"Railways_{sector.sx}_{-sector.sz}");
                        railGo.AddComponent<MeshFilter>().sharedMesh = railMesh;
                        railGo.AddComponent<MeshRenderer>().sharedMaterial = _railMaterial != null
                            ? _railMaterial
                            : _roadMaterial;
                    }

                    // Bake waterways as thin visual ribbons. Coastline centerlines remain
                    // in the sector data for shoreline/terrain systems and are not widened.
                    var waterwayCombines = new List<CombineInstance>();
                    foreach (var line in sector.waterways ?? new List<OsmLinearFeature>())
                    {
                        var mesh = KarachiMeshBuilders.BuildLinearRibbon(
                            line.points, line.width, 0.015f, $"Waterway_{line.id}");
                        if (mesh.vertexCount > 0)
                            waterwayCombines.Add(new CombineInstance { mesh = mesh, transform = Matrix4x4.identity });
                    }
                    if (waterwayCombines.Count > 0)
                    {
                        var waterGo = new GameObject("Waterways");
                        waterGo.transform.SetParent(root.transform);
                        var waterMesh = CombineMeshesAndRelease(
                            waterwayCombines, $"Waterways_{sector.sx}_{-sector.sz}");
                        waterMesh = SaveMeshAsset(waterMesh, $"Waterways_{sector.sx}_{-sector.sz}");
                        waterGo.AddComponent<MeshFilter>().sharedMesh = waterMesh;
                        waterGo.AddComponent<MeshRenderer>().sharedMaterial = _waterMaterial != null
                            ? _waterMaterial
                            : _parkMaterial;
                    }

                    // Bake mapped lake/riverbank/wetland polygons when a water material is assigned.
                    var waterPolygonCombines = new List<CombineInstance>();
                    foreach (var body in sector.water ?? new List<OsmPolygonFeature>())
                    {
                        if (body.polygon == null || body.polygon.Count < 3) continue;
                        var mesh = KarachiMeshBuilders.BuildExtrudedPolygon(
                            body.polygon, 0.04f, -0.12f, body.id);
                        if (mesh.vertexCount > 0)
                            waterPolygonCombines.Add(new CombineInstance { mesh = mesh, transform = Matrix4x4.identity });
                    }
                    if (waterPolygonCombines.Count > 0 && _waterMaterial != null)
                    {
                        var waterPolygonRoot = new GameObject("WaterPolygons");
                        waterPolygonRoot.transform.SetParent(root.transform);
                        var waterPolygonMesh = CombineMeshesAndRelease(
                            waterPolygonCombines, $"WaterPolygons_{sector.sx}_{-sector.sz}");
                        waterPolygonMesh = SaveMeshAsset(
                            waterPolygonMesh, $"WaterPolygons_{sector.sx}_{-sector.sz}");
                        waterPolygonRoot.AddComponent<MeshFilter>().sharedMesh = waterPolygonMesh;
                        waterPolygonRoot.AddComponent<MeshRenderer>().sharedMaterial = _waterMaterial;
                        int waterLayer = LayerMask.NameToLayer("Water");
                        if (waterLayer >= 0) waterPolygonRoot.layer = waterLayer;
                    }

                    // Bake buildings into deterministic category and palette buckets.
                    // Only one combined base mesh and one combined facade mesh are rendered per bucket.
                    var categoryOrder = new[]
                    {
                        BuildingCategory.Residential,
                        BuildingCategory.Commercial,
                        BuildingCategory.Industrial,
                        BuildingCategory.Landmarks
                    };
                    var categoryBuckets = new Dictionary<BuildingCategory, List<CombineInstance>[]>();
                    var facadeBuckets = new Dictionary<BuildingCategory, List<CombineInstance>>();
                    foreach (var category in categoryOrder)
                    {
                        categoryBuckets[category] = new[]
                        {
                            new List<CombineInstance>(),
                            new List<CombineInstance>()
                        };
                        facadeBuckets[category] = new List<CombineInstance>();
                    }

                    var buildingGeometries = new List<BuildingGeometry>();
                    var buildingReport = new BuildingBuildReport();
                    buildingReport.InputFeatures = sector.buildings != null ? sector.buildings.Count : 0;
                    foreach (var sourceBuilding in sector.buildings ?? new List<OsmBuilding>())
                    {
                        if (!BuildingGeometryAdapter.TryConvert(sourceBuilding, out var geometry, buildingReport))
                        {
                            buildingReport.RejectedFeatures++;
                            continue;
                        }

                        BuildingStyleProfile profile = _styleLibrary != null
                            ? _styleLibrary.GetProfile(geometry.Category)
                            : BuildingStyleProfile.CreateDefault(geometry.Category);
                        int variant = BuildingStyleLibrarySO.GetDeterministicVariantIndex(geometry.Id);
                        var renderMesh = BuildingMeshBuilder.BuildRenderMesh(
                            geometry, sourceBuilding.id + "_Render", buildingReport);
                        if (renderMesh == null || renderMesh.vertexCount == 0)
                        {
                            if (renderMesh != null) DestroyImmediate(renderMesh);
                            continue;
                        }

                        buildingGeometries.Add(geometry);
                        categoryBuckets[geometry.Category][variant].Add(
                            new CombineInstance { mesh = renderMesh, transform = Matrix4x4.identity });

                        var facadeMesh = BuildingFacadeBuilder.Build(
                            geometry, profile, sourceBuilding.id + "_Facade");
                        if (facadeMesh != null && facadeMesh.vertexCount > 0)
                            facadeBuckets[geometry.Category].Add(
                                new CombineInstance { mesh = facadeMesh, transform = Matrix4x4.identity });
                        else if (facadeMesh != null)
                            DestroyImmediate(facadeMesh);
                    }

                    var lod0Renderers = new List<Renderer>();
                    bool hasBuildingMesh = false;
                    foreach (var category in categoryOrder)
                    {
                        var categoryRoot = new GameObject(category.ToString());
                        categoryRoot.transform.SetParent(bldgRoot.transform, false);
                        if (bldgLayer >= 0) categoryRoot.layer = bldgLayer;
                        BuildingStyleProfile profile = _styleLibrary != null
                            ? _styleLibrary.GetProfile(category)
                            : BuildingStyleProfile.CreateDefault(category);

                        for (int variant = 0; variant < 2; variant++)
                        {
                            var combines = categoryBuckets[category][variant];
                            if (combines.Count == 0) continue;
                            var categoryMesh = CombineMeshesAndRelease(
                                combines, "Buildings_" + category + "_" + variant + "_" + sector.sx + "_" + (-sector.sz));
                            categoryMesh = SaveMeshAsset(
                                categoryMesh, "Buildings_" + category + "_" + variant + "_" + sector.sx + "_" + (-sector.sz));

                            if (!hasGroundBounds) { groundBounds = categoryMesh.bounds; hasGroundBounds = true; }
                            else groundBounds.Encapsulate(categoryMesh.bounds);
                            hasBuildingMesh = true;

                            var variantRoot = new GameObject("Palette_" + variant);
                            variantRoot.transform.SetParent(categoryRoot.transform, false);
                            if (bldgLayer >= 0) variantRoot.layer = bldgLayer;
                            variantRoot.AddComponent<MeshFilter>().sharedMesh = categoryMesh;
                            var renderer = variantRoot.AddComponent<MeshRenderer>();
                            Material baseMaterial = profile.GetBaseMaterial(variant);
                            renderer.sharedMaterial = baseMaterial != null ? baseMaterial : _buildingMaterial;
                            if (_styleLibrary != null && renderer.sharedMaterial != null)
                                BuildingStyleLibrarySO.ApplyTint(renderer, renderer.sharedMaterial, profile.GetTint(variant));
                            lod0Renderers.Add(renderer);
                        }

                        var facadeCombines = facadeBuckets[category];
                        if (facadeCombines.Count > 0)
                        {
                            var facadeMesh = CombineMeshesAndRelease(
                                facadeCombines, "FacadeDetails_" + category + "_" + sector.sx + "_" + (-sector.sz));
                            facadeMesh = SaveMeshAsset(
                                facadeMesh, "FacadeDetails_" + category + "_" + sector.sx + "_" + (-sector.sz));
                            var facadeRoot = new GameObject("FacadeDetails");
                            facadeRoot.transform.SetParent(categoryRoot.transform, false);
                            if (bldgLayer >= 0) facadeRoot.layer = bldgLayer;
                            facadeRoot.AddComponent<MeshFilter>().sharedMesh = facadeMesh;
                            var facadeRenderer = facadeRoot.AddComponent<MeshRenderer>();
                            facadeRenderer.sharedMaterial = profile.detailMaterial != null
                                ? profile.detailMaterial
                                : _buildingMaterial;
                            if (_styleLibrary != null && facadeRenderer.sharedMaterial != null)
                                BuildingStyleLibrarySO.ApplyTint(facadeRenderer, facadeRenderer.sharedMaterial, profile.detailTint);
                            lod0Renderers.Add(facadeRenderer);
                        }
                    }

                    if (hasBuildingMesh)
                    {
                        var lowLodMesh = KarachiMeshBuilders.BuildBuildingLowLod(
                            sector.buildings, "BuildingsLow_" + sector.sx + "_" + (-sector.sz));
                        if (lowLodMesh.vertexCount > 0)
                        {
                            lowLodMesh = SaveMeshAsset(
                                lowLodMesh, "BuildingsLow_" + sector.sx + "_" + (-sector.sz));
                            var lowLodRoot = new GameObject("BuildingsLowLOD");
                            lowLodRoot.transform.SetParent(bldgRoot.transform, false);
                            var lowFilter = lowLodRoot.AddComponent<MeshFilter>();
                            lowFilter.sharedMesh = lowLodMesh;
                            var lowRenderer = lowLodRoot.AddComponent<MeshRenderer>();
                            lowRenderer.sharedMaterial = _buildingMaterial;
                            if (bldgLayer >= 0) lowLodRoot.layer = bldgLayer;

                            var lodGroup = bldgRoot.AddComponent<LODGroup>();
                            lodGroup.SetLODs(new[]
                            {
                                new LOD(0.08f, lod0Renderers.ToArray()),
                                new LOD(0.015f, new Renderer[] { lowRenderer }),
                                new LOD(0.005f, new Renderer[0])
                            });
                            lodGroup.fadeMode = LODFadeMode.CrossFade;
                            lodGroup.animateCrossFading = true;
                            lodGroup.RecalculateBounds();
                        }

                        // Exact OSM footprint collision is independent from render detail and palette.
                        var colliderCombines = new List<CombineInstance>();
                        for (int buildingIndex = 0; buildingIndex < buildingGeometries.Count; buildingIndex++)
                        {
                            var collisionMesh = BuildingColliderBuilder.Build(
                                buildingGeometries[buildingIndex], "BuildingCollision_" + buildingIndex);
                            if (collisionMesh != null && collisionMesh.vertexCount > 0)
                                colliderCombines.Add(new CombineInstance { mesh = collisionMesh, transform = Matrix4x4.identity });
                            else if (collisionMesh != null)
                                DestroyImmediate(collisionMesh);
                        }
                        if (colliderCombines.Count > 0)
                        {
                            if (bldgLayer >= 0) colRoot.layer = bldgLayer;
                            var collisionMesh = CombineMeshesAndRelease(
                                colliderCombines, "BuildingColliders_" + sector.sx + "_" + (-sector.sz));
                            collisionMesh = SaveMeshAsset(
                                collisionMesh, "BuildingColliders_" + sector.sx + "_" + (-sector.sz));
                            var buildingCollider = colRoot.AddComponent<MeshCollider>();
                            buildingCollider.sharedMesh = collisionMesh;
                            buildingCollider.convex = false;
                            buildingCollider.enabled = true;
                        }
                    }

                    if (buildingReport.Diagnostics.Count > 0)
                    {
                        foreach (var diagnostic in buildingReport.Diagnostics)
                            Debug.LogWarning("[OsmSectorBaker] " + diagnostic);
                    }
                    Debug.Log("[OsmSectorBaker] Sector " + sector.sx + "_" + (-sector.sz) +
                        " building audit: " + buildingReport.AcceptedFeatures + "/" +
                        buildingReport.InputFeatures + " accepted, " +
                        buildingReport.RejectedFeatures + " rejected, " +
                        buildingReport.AcceptedParts + " parts, " +
                        buildingReport.AcceptedHoles + " courtyards.");
                    // Bake Parks (as ground overlays inside DetailProps)
                    var parkCombines = new List<CombineInstance>();
                    foreach (var pk in sector.parks ?? new List<OsmPolygonFeature>())
                    {
                        if (pk.polygon == null || pk.polygon.Count < 3) continue;
                        var m = KarachiMeshBuilders.BuildExtrudedPolygon(pk.polygon, 0.14f, 0f, pk.id);
                        if (m.vertexCount > 0) parkCombines.Add(new CombineInstance { mesh = m, transform = Matrix4x4.identity });
                    }
                    if (parkCombines.Count > 0)
                    {
                        var parkGo = new GameObject("Parks");
                        parkGo.transform.SetParent(detailRoot.transform);
                        var pm = CombineMeshesAndRelease(
                            parkCombines, $"Parks_{sector.sx}_{-sector.sz}");
                        pm = SaveMeshAsset(pm, $"Parks_{sector.sx}_{-sector.sz}");
                        if (!hasGroundBounds) { groundBounds = pm.bounds; hasGroundBounds = true; }
                        else groundBounds.Encapsulate(pm.bounds);
                        parkGo.AddComponent<MeshCollider>().sharedMesh = pm;
                        parkGo.AddComponent<MeshFilter>().sharedMesh = pm;
                        parkGo.AddComponent<MeshRenderer>().sharedMaterial = _parkMaterial;
                    }

                    // Invisible fallback floor prevents falling through small OSM gaps in roads/open ground.
                    if (hasGroundBounds && groundBounds.size.x > 0.1f && groundBounds.size.z > 0.1f)
                    {
                        var fallback = new GameObject("GroundFallback");
                        fallback.transform.SetParent(root.transform);
                        var floor = fallback.AddComponent<BoxCollider>();
                        floor.center = new Vector3(groundBounds.center.x, -0.30f, groundBounds.center.z);
                        floor.size = new Vector3(groundBounds.size.x, 0.5f, groundBounds.size.z);
                    }

                    string prefabPath = $"{_outputFolder}/Sector_{sector.sx}_{-sector.sz}.prefab";
                    var savedPrefab = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
                    if (savedPrefab == null)
                        failedSectors.Add(entry.key + " (PrefabUtility.SaveAsPrefabAsset returned null)");
                    else
                        bakedCount++;
                    DestroyImmediate(root);
                    activeRoot = null;
                }
            }
            catch (Exception exception)
            {
                failedSectors.Add("Bake aborted: " + exception.Message);
                Debug.LogException(exception);
            }
            finally
            {
                if (activeRoot != null) DestroyImmediate(activeRoot);
                EditorUtility.ClearProgressBar();
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            if (failedSectors.Count == 0 && bakedCount == manifest.sectors.Count)
            {
                string message = "Successfully saved " + bakedCount + "/" + manifest.sectors.Count +
                    " sector prefabs to " + _outputFolder + ".";
                Debug.Log("[OsmSectorBaker] " + message);
                EditorUtility.DisplayDialog("Karachi OSM Bake Complete", message, "OK");
            }
            else
            {
                Debug.LogError("[OsmSectorBaker] Saved " + bakedCount + "/" + manifest.sectors.Count +
                    " sectors. Failures: " + failedSectors.Count + ".");
                foreach (string failure in failedSectors)
                    Debug.LogError("[OsmSectorBaker] " + failure);
                EditorUtility.DisplayDialog("Karachi OSM Bake Incomplete",
                    "Saved " + bakedCount + "/" + manifest.sectors.Count +
                    " sector prefabs. Review [OsmSectorBaker] errors in the Console before binding the streamer.",
                    "OK");
            }
        }


        /// <summary>
        /// Combines temporary per-feature meshes into one sector mesh, then releases
        /// all source meshes immediately. This prevents Editor memory growth while
        /// baking the 100k+ building Greater Karachi dataset.
        /// </summary>
        private static Mesh CombineMeshesAndRelease(List<CombineInstance> combines, string meshName)
        {
            var combined = new Mesh
            {
                name = meshName,
                indexFormat = UnityEngine.Rendering.IndexFormat.UInt32
            };
            CombineInstance[] instances = combines.ToArray();
            combined.CombineMeshes(instances, true, false);

            for (int i = 0; i < instances.Length; i++)
            {
                if (instances[i].mesh != null)
                    DestroyImmediate(instances[i].mesh);
            }
            combines.Clear();
            return combined;
        }

        private static Mesh SaveMeshAsset(Mesh mesh, string assetName)
        {
            if (mesh == null) return null;

            const string folder = "Assets/Karachi/GeneratedMeshes";
            char[] safeChars = assetName.ToCharArray();
            for (int i = 0; i < safeChars.Length; i++)
            {
                char c = safeChars[i];
                if (!char.IsLetterOrDigit(c) && c != '_' && c != '-') safeChars[i] = '_';
            }
            string safeName = new string(safeChars);
            string path = folder + "/" + safeName + ".asset";

            var existing = AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if (existing != null)
            {
                // Update the existing asset in place so its .meta GUID stays stable.
                EditorUtility.CopySerialized(mesh, existing);
                existing.name = safeName;
                EditorUtility.SetDirty(existing);
                DestroyImmediate(mesh);
                return existing;
            }

            AssetDatabase.CreateAsset(mesh, path);
            return AssetDatabase.LoadAssetAtPath<Mesh>(path);
        }

        private static void EnsureAssetFolder(string folder)
        {
            if (AssetDatabase.IsValidFolder(folder)) return;
            string parent = Path.GetDirectoryName(folder)?.Replace('\\', '/');
            string name = Path.GetFileName(folder);
            if (!string.IsNullOrEmpty(parent) && !AssetDatabase.IsValidFolder(parent))
                EnsureAssetFolder(parent);
            if (!string.IsNullOrEmpty(parent))
                AssetDatabase.CreateFolder(parent, name);
        }

        private void BakeStructuresPrefab()
        {
            Directory.CreateDirectory(_outputFolder);
            EnsureAssetFolder("Assets/Karachi/GeneratedMeshes");
            var root = new GameObject("KarachiStructures");
            foreach (var f in KarachiStructuresData.AllBridges)
            {
                var go = new GameObject(f.id);
                go.transform.SetParent(root.transform);
                go.transform.position = f.unityPosition;
                go.transform.rotation = Quaternion.Euler(0f, f.headingRad * Mathf.Rad2Deg, 0f);
                var mesh = KarachiMeshBuilders.BuildFlyoverDeckMesh(f);
                mesh = SaveMeshAsset(mesh, $"Bridge_{f.id}");
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                go.AddComponent<MeshRenderer>().sharedMaterial = _bridgeMaterial;
                if (BakeColliders) go.AddComponent<MeshCollider>().sharedMesh = mesh;

                foreach (var pier in KarachiStructuresData.GetPierPositions(f))
                {
                    var pGo = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    pGo.name = $"{f.id}_pier";
                    pGo.transform.SetParent(root.transform);
                    pGo.transform.position = pier.pos + Vector3.up * (f.deckY * 0.5f - 0.3f);
                    pGo.transform.localScale = new Vector3(pier.radius * 2f, f.deckY * 0.5f, pier.radius * 2f);
                }
            }
            foreach (var rb in KarachiStructuresData.Roundabouts)
            {
                var rGo = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                rGo.name = rb.id;
                rGo.transform.SetParent(root.transform);
                rGo.transform.position = rb.unityPosition + Vector3.up * 0.16f;
                rGo.transform.localScale = new Vector3(rb.innerRadius * 2f, 0.18f, rb.innerRadius * 2f);
            }
            string path = $"{_outputFolder}/KarachiStructures.prefab";
            PrefabUtility.SaveAsPrefabAsset(root, path);
            DestroyImmediate(root);
            AssetDatabase.SaveAssets();
            Debug.Log($"[OsmSectorBaker] Saved 27 bridges + 17 roundabouts to {path}");
        }
    }
}
