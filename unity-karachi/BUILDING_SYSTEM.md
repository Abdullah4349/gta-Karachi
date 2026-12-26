# Building Generation System Architecture

**Status:** phased source overhaul committed; Unity Editor verification pending  
**Unity:** 6000.7.1f1  
**Coordinate datum:** Empress Market / Saddar, Karachi  
**Scale:** 0.20 Unity units per source metre  
**World axes:** +X east, +Y up, +Z north

## Ownership and layout

- `Scripts/GeoOsm`: source OSM DTOs, including backward-compatible single-ring and preferred multipart/hole building records.
- `Scripts/Buildings` (`Karachi.Buildings` assembly): runtime geometry contract, geometry sanitation/triangulation, render mesh construction, collision mesh construction and category/roof classification. It has no `UnityEditor` dependency.
- `Scripts/Editor` (`Karachi.Editor` assembly): OSM bake UI, asset persistence, prefab authoring, validators, debug visualization and deterministic rebuild/cleanup.
- `Assets/Karachi/Data/Osm`: OSM source/sector JSON and manifest; source facts remain separate from derived meshes.
- `Assets/Karachi/GeneratedMeshes`: derived, reproducible render/collision/LOD mesh assets.
- `Assets/Karachi/Prefabs/Sectors`: deterministic sector prefab outputs.
- `Assets/Karachi/Materials` and `Assets/Karachi/ScriptableObjects`: shared material and authored profile assets.

## Data flow

```text
OSM PBF / OSM relation rings
  -> clip while preserving Polygon + MultiPolygon + interior rings
  -> sector JSON (source metres + projected x/z + parts[])
  -> OsmBuilding DTO (legacy polygon fallback)
  -> BuildingGeometry adapter
  -> sanitizer (finite points, duplicate/collinear cleanup, area, winding, self-intersection)
  -> topology-aware triangulation (one roof surface per outer ring with hole cut-outs)
  -> render mesh + independent collision mesh + optional LOD mesh
  -> Sector_<x>_<z>/Buildings/{Residential,Commercial,Industrial,Landmarks}
  -> WorldStreamer owns the complete sector instance and all child colliders
```

## Geometry and pivot contract

1. OSM JSON coordinates remain source-projected X/Z with the established Three.js-to-Unity Z flip performed exactly once by the adapter.
2. Building geometry is stored as world XZ coordinates. Its local geometry origin is the sector's OSM datum at world origin; sector prefab instances remain identity-transformed because existing baked road and terrain assets also contain absolute world vertices.
3. Each authored building has a conceptual ground datum at `baseY`; extrusion height is converted from OSM metres using `GeoProjection.WorldGeoScale`.
4. A building may contain multiple disconnected outer parts. Each part can contain zero or more courtyard/interior rings.
5. Outer and interior rings are normalized to opposite winding. Degenerate or self-intersecting loops are rejected with feature ID + diagnostic code; the generator does not silently substitute a rectangle.
6. Mesh data is derived only from sanitized geometry. Render and collision outputs are separate products so facade detail, roof detail, UV density and collider simplification cannot drift the footprint.

## Deterministic hierarchy

```text
KarachiWorldStreamer
  Sector_<x>_<z>                 (identity transform / OSM datum)
    Roads
    Buildings
      Residential
      Commercial
      Industrial
      Landmarks
    BuildingColliders
    DetailProps
    GroundFallback               (only if validated ground bounds require it)
```

Category names and object/asset names are stable. Feature processing is sorted by stable OSM feature ID before mesh combining. Existing GUIDs are preserved; every new script, assembly and folder receives a committed `.meta` file.

## Collision policy

- Building collision is generated from the same sanitized outer/hole rings as the visual footprint, but not by reusing a render mesh that contains windows, parapets or decorative trim.
- Static non-convex collision meshes are combined by sector after validating closed OSM geometry. Render and collision mesh assets are written to deterministic paths; rebakes update existing Mesh assets in place via serialized copy so their `.meta` GUIDs and prefab references remain stable. Dynamic/convex objects use decomposed convex colliders.
- No collider is disabled to hide a geometry error. A diagnostic collider/footprint overlay is editor-only and does not change runtime collision state.
- Roads, buildings, parks and fallback ground are separate collision domains with explicit layer assignment. Ground fallback bounds are validated against actual ground coverage before authoring.

## Streaming ownership

Each building feature has one owner sector, chosen by its source OSM center after projection. The complete absolute-world polygon is kept in that owner's prefab, even if its footprint crosses the cell edge. The default Near radius of one sector makes the owning and adjacent sector resident together near a boundary; the pipeline does not duplicate a building render mesh or collider into neighbouring sectors. The prefab binder validates manifest coverage and duplicate coordinate bindings. Stream updates are sorted by load priority and distance for deterministic progressive loading. The streamer destroys removed/orphaned owned instances and clears handles on teardown.

`WorldStreamer` owns one prefab instance per sector key. In every loaded tier, including Far, the building-collider group remains active; only `DetailProps` are disabled at Far and unloaded sectors are destroyed. Far LOD uses a lower-vertex shared-cap mesh with a flat roof, retaining each sanitized OSM exterior, courtyard void and multipart component at full extrusion height; high LOD retains the OSM roof profile and facade detail. It must make state transitions idempotent, destroy the sector root on unload, clear all references to the instance, and never move absolute-coordinate sector roots to sector-cell offsets. The baker and validator compare every baked prefab key with the source manifest. Sector mesh combination uses UInt32 index buffers where needed and destroys temporary per-feature meshes after combining; runtime sector tier transitions reuse cached LOD and child-group references instead of repeatedly allocating component arrays.

## Karachi visual archetypes

The `KarachiBuildingStyleLibrary` ScriptableObject defines four shared building categories with reusable base/detail materials, palette tint variants, floor/window proportions, shopfront dimensions, balconies and parapets. All archetype dimensions are authored in source metres and multiplied by `WorldGeoScale` once before facade mesh construction. `BuildingFacadeBuilder` emits deterministic batched facade detail meshes from OSM exterior edges; visual details never participate in collision. OSM roof tags `roof:shape=gabled|pitched|hipped` select corresponding roof profiles, while untagged/flat roofs remain flat. A tagged roof's `roof:height` is included within the OSM total building height; the wall eave is lowered by the roof height so the ridge does not silently exceed the source height. Existing project textures are reused for residential plaster, bazaar commercial facades, industrial concrete, Empress-style stone and shopfront detail atlas. `KarachiBuildingStyleSetup` creates the shared material/library assets from the Editor menu or the sector baker when absent.

## Migration and compatibility

- Existing `OsmBuilding.polygon` remains supported when `parts` is absent/empty.
- New exports use `parts` and explicit source-metre height metadata.
- Existing sector prefabs are not trustworthy proof of current generator output; they must be rebaked after code changes.
- Existing scene, prefab and asset GUIDs are not regenerated or replaced during migration.
- Unity compilation, asset import, PhysX behavior, visual inspection and streaming profiling are Editor-only verification gates.


## Unity Editor verification and rebake checklist

**Branch snapshot at this documentation update:** the OSM manifest contains 657 sector JSON files and 136,617 exportable building footprints. It explicitly records 108 rejected OSM building features in the top-level `buildingGeometryDiagnostics` list and `totals.buildingsRejectedInvalidGeometry`; these are malformed/degenerate exterior rings, an invalid courtyard contact or overlapping multipart geometry, and are not silently converted to boxes or exported as broken meshes. The strict audit passes with these rejections reported. There are 20 coordinate-named sector prefabs checked in under `Assets/Karachi/Prefabs/Sectors` (plus the separate `KarachiStructures.prefab`); the remaining 637 sector prefabs must be produced by a full Unity Editor bake. The current `Data/Osm/sectors/0_0.json` contains multipart `parts[]` records with `outer` and `holes`, plus `heightMeters`; the legacy `polygon` field is retained for compatibility. The sector builder no longer applies the former 2.2–130 metre width/depth cutoff; valid small and large OSM building footprints are retained and topology validation decides whether a feature is usable.

1. In the repository working copy, run `git status` first and preserve any local changes. On the target branch, use `git pull --ff-only origin feature/greater-karachi-osm-expansion`. Open `unity-karachi/` in Unity **6000.7.1f1** and wait for script compilation/import to finish.
2. Run **Tools > Karachi > 4. Generate Default Building Style Assets**. Confirm the `KarachiBuildingStyleLibrary` asset appears under `Assets/Karachi/ScriptableObjects/Buildings` and shared category materials appear under `Assets/Karachi/Materials/Buildings`. The baker auto-loads the existing M_Road, M_Building, M_Park and M_Bridge materials; optional rail/water overrides can remain blank and use the documented fallbacks.
3. Open **Tools > Karachi > 3. Open OSM Sector Baker Window**. Check the output folder is `Assets/Karachi/Prefabs/Sectors`; click **Bake All OSM Sectors**. Do not stop at the first visible sector: the bake should process the complete manifest.
4. After baking, run **Tools > Karachi > 7. Validate Sector Prefab Coverage**. Expected result: 657 manifest sectors, 657 prefab coordinates, zero missing, zero extra and zero duplicate coordinates. Then run **Tools > Karachi > 6. Create & Bind World Streamer**. Select `KarachiWorldStreamer` and assign the active player Transform in the `WorldStreamer` Inspector.
5. Run **Tools > Karachi > 8. Validate Building Geometry Pipeline**. Each fixture should log `PASS`; any `FAIL` or exception must be fixed before rebaking/releasing. Fixtures cover rectangles, concave polygons, holes/courtyards, multipart features, invalid-part atomic rejection, tight spacing, sector boundary crossing, tall buildings, flat/gabled/pitched/hipped roofs, duplicate/collinear points, self-intersection, invalid holes, overlapping components, collider assignment, Buildings-vs-Player/Vehicles layer collision, footprint-faithful lower-vertex far LOD, facade metre-to-world scaling and streamer lifecycle hooks.
6. Run **Tools > Karachi > 9. Run Sector Streaming Cycle Test (Play Mode)** with the Editor out of Play Mode. It creates an isolated temporary additive scene, verifies Near/Mid/Far residency and collider/detail group activation, moves a test player across boundaries in both directions, checks unload/reload and duplicate roots, removes a binding, checks teardown, then restores the previous scene. Review the final PASS/FAIL report in the Console and dialog.
7. In the Scene view, run **Tools > Karachi > Buildings > Toggle Collider Debug**. Select a sector and inspect the wireframe building colliders against the rendered footprints. The toggle is visualization-only; it must not change collider enabled state.
8. Inspect a loaded sector hierarchy. Expected building layout: `Sector_<x>_<z>/Buildings/{Residential,Commercial,Industrial,Landmarks}`; the sector also owns `BuildingColliders`. The sector root must remain at position `(0,0,0)`, rotation `(0,0,0)`, scale `(1,1,1)` because all OSM road/building vertices are already in absolute projected Unity coordinates. Building render/collider children should use the existing `Buildings` layer.
9. Run `node scripts/audit-karachi-osm.mjs --strict` from the repository root. Review invalid exterior/hole rings, duplicate feature IDs, sector ownership, footprint bounds and invalid-ring feature diagnostics. Features rejected by the builder appear in `manifest.json` as `buildingGeometryDiagnostics` and in the builder Console as `[osm] rejected building ...`; they are excluded from sector JSON rather than having courtyards filled or footprints replaced with boxes. A successful strict audit means all exported features are valid; it does not mean every raw OSM record was geometrically usable.

**Expected baker Console output:** one `[OsmSectorBaker]` sector summary per baked sector showing accepted/rejected buildings, accepted polygon parts and courtyard counts. Investigate any rejected building diagnostics. Do not consider a bake complete until the coverage validator reports zero missing sector prefabs.

## Verification boundary

The repository changes and GitHub commits are verified. Unity compilation, Editor fixture execution, the Play Mode streaming-cycle run, visible roof/facade review, PhysX vehicle/player collision behavior and Profiler measurements have **not** been executed by the remote GitHub connection. Those checks must be performed in Unity 6000.7.1f1 using the steps above.
