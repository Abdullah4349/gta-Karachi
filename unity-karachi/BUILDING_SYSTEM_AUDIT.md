# Building System Audit — Phase 0

**Repository:** `Abdullah4349/gta-Karachi`  
**Unity project:** `unity-karachi/`  
**Audited branch:** `feature/greater-karachi-osm-expansion`  
**Audited branch head:** `df720cf6e07e48cb2b2bc3537f565dadebc3c2a0` (`Update Unity project`, 2026-12-26)  
**Unity version recorded by ProjectVersion.txt:** `6000.7.1f1`

This audit is based on the committed branch tree and source files. GitHub exposes the remote committed state only; it does not expose uncommitted files in a developer's local Unity workspace. Unity Editor, PhysX Play Mode and a Unity compilation environment are not available through this repository connection, so those checks are not claimed.

## Pipeline inspected

- OSM PBF extraction and clipping: `scripts/extract-karachi-osm.py`
- Sector conversion and partitioning: `scripts/build-karachi-osm.mjs`
- OSM audit: `scripts/audit-karachi-osm.mjs`
- Unity JSON model/loader: `Scripts/GeoOsm/OsmModels.cs`, `GeoJsonLoader.cs`
- Projection: `Scripts/Core/GeoProjection.cs`
- Mesh generation and prefab baking: `Scripts/Editor/KarachiMeshBuilders.cs`, `OsmSectorBakerWindow.cs`
- Prefab binding and runtime streaming: `Scripts/Editor/KarachiSectorPrefabBinder.cs`, `Scripts/WorldStreaming/WorldStreamer.cs`
- Existing baked sector prefab: `Prefabs/Sectors/Sector_0_0.prefab`
- Physics layers, package manifest, assembly definitions, scene and generated asset inventory.

## Root-cause matrix

| Area | Evidence in branch | Root cause / consequence | Required correction |
|---|---|---|---|
| OSM relation geometry | `extract-karachi-osm.py`: `innerRingsIgnored`; relation conversion iterates `outer_rings()`, counts `obj.inner_rings(outer)`, but emits only outer rings. Clipped Polygon output emits `part.exterior.coords` only. | Courtyards and interior rings are knowingly dropped. | Carry all rings and all polygon parts through clipping, NDJSON, sector JSON and Unity model. |
| Unity data model | `OsmModels.cs`: `OsmBuilding` has one `List<OsmPoint2D> polygon`, no holes or parts. | Multi-part buildings and holes are unrepresentable in the current runtime/baker contract. | Add backward-compatible part/ring data; retain legacy `polygon` for old sector JSON. |
| OSM simplification | `build-karachi-osm.mjs`: building path calls `simplifyPolyline(pts, 14)` before emitting one ring. | Geometry is simplified before Unity; topology preservation must be enforced. | Sanitize, validate and simplify with topology constraints; reject invalid outputs with feature diagnostics. |
| Extrusion and roof | `KarachiMeshBuilders.BuildExtrudedPolygon`: side faces use fixed winding; roof is a centroid triangle fan; there is no bottom cap; no ring-orientation normalization, self-intersection check, ear clipping or hole support. | Concave roofs can bridge outside the footprint; reversed rings can invert normals; holes are filled; output is not a closed solid. | Replace with sanitized multi-ring triangulation, oriented wall faces, top and bottom caps, explicit normals/UVs/bounds. |
| Height units | `GeoProjection.WorldGeoScale = 0.20f`; OSM X/Z are projected/scaled, but building `h` in `build-karachi-osm.mjs` is written directly from raw `height` or `building:levels * 3.5` and used as Unity extrusion. | OSM metre heights are not converted to the documented Unity metre scale; vertical proportions can be inconsistent with footprint dimensions. | Convert all OSM height/level-derived metres using the same 0.20 world scale; keep an explicit documented fallback. |
| Prefab collider drift | Committed `Sector_0_0.prefab` has 907 GameObjects, 901 BoxCollider components, three MeshFilters/Renderers and two MeshColliders. It contains 900 `osm_b_*` child objects under `BuildingColliders`. The currently committed baker source instead adds one combined MeshCollider to `BuildingColliders`. | Checked-in prefab collider representation is stale relative to generator source. Its OBB colliders do not follow the actual irregular footprint. | Make baker output deterministic and versioned; rebuild colliders from the validated footprint; remove legacy proxy objects during rebake rather than toggling or disabling them. |
| Collision geometry | Current baker assigns a combined building render mesh as the building MeshCollider; a separate road MeshCollider is also created when collider baking is enabled. | Render and physics representations are coupled; invalid/open building surfaces are used as colliders; road/building/ground overlap needs explicit collision policy. | Generate a dedicated closed low-complexity static collision mesh from the sanitized footprint and expose collider debugging/validation. |
| Hierarchy and coordinates | Baker creates generic `Roads`, `Buildings`, `BuildingColliders`, `DetailProps`; mesh vertices are absolute projected world coordinates. Streamer correctly instantiates at identity and warns about transformed `sectorsRoot`. | Current coordinates prohibit a sector translation; grouping is coarse and building category grouping/pivot contract is missing. | Preserve absolute-world-mesh compatibility; define an identity sector datum and deterministic `Buildings/{category}` containers. Document why the sector root remains at world origin. |
| Sector coverage | OSM manifest contains 657 sectors; tree contains 20 `Sector_*.prefab` assets. | The committed prefab set is not a complete bake of the committed manifest. Runtime streaming cannot instantiate sectors that have no prefab binding. | Rebake all manifest sectors and verify prefab count/coordinates against manifest before release. |
| Runtime streamer | `WorldStreamer` loads by Chebyshev sector distance, parents instances only below an identity transform, forces far LOD and enables colliders for Near/Mid. | The identity/absolute-coordinate rule is deliberate and must not be broken. The current streamer does not itself validate baked prefab coverage or collider content. | Keep identity instantiation; add bake metadata and coverage validation; unload/destroy sector-owned colliders and meshes with their instance. |
| Layers and settings | `TagManager.asset` defines `Buildings` at layer 9 and other expected gameplay layers; `KarachiSetupMenus.ConfigureProjectSettings` starts filling custom layers at index 8 and searches by name. | Existing project has the named layers; changes must preserve assigned layer indices and not reallocate them. | Treat existing layer indices as serialized compatibility data; validate names without silently rewriting the layer table. |
| GUIDs/assets | Every inspected current C# generator and its `.meta` has an existing GUID; generated mesh assets and sector prefabs are tracked. | Replacing scripts or deleting assets can break scene/prefab references. | Preserve existing `.meta` files and GUIDs; add stable `.meta` files for new assets; avoid deleting generated assets until a validated rebake replaces them. |

## Quantitative branch snapshot

- Unity project scripts: 44 C# files across 10 assembly definitions.
- OSM manifest: 657 sectors and 100,853 building records.
- Current checked-in sector prefabs: 20.
- Representative `Sector_0_0.prefab`: 900 per-building GameObjects and 901 BoxCollider components.
- Representative OSM building records contain a single `polygon` array; no hole or part arrays are serialized.

## Implementation direction

1. Add a backward-compatible geometry model and validation boundary.
2. Implement a topology-aware polygon sanitizer and triangulator for multiple outer parts and interior holes.
3. Build closed render and collision meshes from the same validated geometry, with independent mesh outputs.
4. Update OSM extraction/export so holes and multipart relation geometry are retained rather than dropped.
5. Rework the baker to create deterministic sector/category containers, ground-datum origins, dedicated colliders and diagnostics.
6. Rework streaming validation/unload ownership without changing the existing absolute-world coordinate convention.
7. Add deterministic Karachi style variation and editor validation/test fixtures.
8. Keep existing assets/GUIDs until Unity Editor rebaking validates replacements.

## Verification boundary

Source-level checks can be performed against the repository and scripts. Actual compilation, mesh rendering, winding visibility, wheel/player collision, scene hierarchy inspection, streaming cycles, memory profiling and LOD transitions require opening the project in Unity `6000.7.1f1`. No such Editor/PhysX result is asserted by this audit.
