# Building Generation System Architecture

**Status:** Phase 1 architecture contract  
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

`WorldStreamer` owns one prefab instance per sector key. It must make state transitions idempotent, destroy the sector root on unload, clear all references to the instance, and never move absolute-coordinate sector roots to sector-cell offsets. The baker and validator compare every baked prefab key with the source manifest. Sector mesh combination uses UInt32 index buffers where needed and destroys temporary per-feature meshes after combining; runtime sector tier transitions reuse cached LOD and child-group references instead of repeatedly allocating component arrays.

## Karachi visual archetypes

The `KarachiBuildingStyleLibrary` ScriptableObject defines four shared building categories with reusable base/detail materials, palette tint variants, floor/window proportions, shopfront dimensions, balconies and parapets. `BuildingFacadeBuilder` emits deterministic batched facade detail meshes from OSM exterior edges; visual details never participate in collision. OSM roof tags `roof:shape=gabled|pitched|hipped` select corresponding roof profiles, while untagged/flat roofs remain flat. A tagged roof's `roof:height` is included within the OSM total building height; the wall eave is lowered by the roof height so the ridge does not silently exceed the source height. Existing project textures are reused for residential plaster, bazaar commercial facades, industrial concrete, Empress-style stone and shopfront detail atlas. `KarachiBuildingStyleSetup` creates the shared material/library assets from the Editor menu or the sector baker when absent.

## Migration and compatibility

- Existing `OsmBuilding.polygon` remains supported when `parts` is absent/empty.
- New exports use `parts` and explicit source-metre height metadata.
- Existing sector prefabs are not trustworthy proof of current generator output; they must be rebaked after code changes.
- Existing scene, prefab and asset GUIDs are not regenerated or replaced during migration.
- Unity compilation, asset import, PhysX behavior, visual inspection and streaming profiling are Editor-only verification gates.
