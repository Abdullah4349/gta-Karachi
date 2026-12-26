# Karachi Streets — Unity 6 URP Migration Project

This directory is a genuine, modular **Unity 6 (6000.7.1f1) URP** project skeleton migrated alongside the existing browser game (which was **not** modified or deleted).

> **Important Honesty Notice**: Unity Editor is not installed inside this web build container. No fake `.unity` scene YAML files have been generated, and Unity compilation / Android APK / Windows EXE builds have **not** been executed here. All JSON manifests, `.asmdef` files, copied OSM datasets, textures, and C# scripts have been structurally checked, and all Editor bakers are ready to run inside Unity 6 on your machine.

## Included Assets (Copied from Browser Game)
- `Assets/Karachi/Data/Osm/manifest.json` + 657 sector JSON files covering 102,944 roads, 100,853 buildings, 3,208 parks, 276 water polygons, 1,889 land-use polygons, 481 railway ways, 1,065 waterways, 97 coastline ways, and 39,980 named POIs/place features (ODbL 1.0).
- `Assets/Karachi/Textures/` — 12 seamless photographic JPEG textures.
- `Assets/Karachi/Data/asset_manifest.json` — Original reference manifest showing missing GLB/HDR assets.

## Architecture (10 Modular Assembly Definitions)
1. `Karachi.Core` — Enums, structs, save v2 persistence, scalability presets, `DistrictConfigSO`, `MissionSO`, `CityDatabaseSO`, default Greater Karachi data (7 districts, 30 neighborhoods, 4 NPC contacts, 10 pickups, 12 landmarks, 6 stunts, 6 speed traps, 3 hospitals, 3 thanas, 6 missions).
2. `Karachi.GeoOsm` — WGS84 <-> Unity (`+Z North`, Three.js Z-flip), coastal water polygons, 21 flyovers + 6 water bridges + 17 Chowrangi roundabouts, OSM sector models, left-hand Pakistan lane `RoadGraph` with A* routing, GeoJSON importer.
3. `Karachi.WorldStreaming` — Gerstner ocean wave sampler, dynamic day/night/weather sky controller, 500 Unity-unit sector streaming (~2.5km real-world per sector at scale 0.20) with LOD tiers.
4. `Karachi.Vehicles` — `VehicleProfileSO` + all 9 calibrated vehicle profiles, Unity PhysX `WheelCollider` controller (Ackermann, gearbox, RPM, torque curve, ABS/TC, handbrake drift, anti-roll bars, wetness, flip recovery), motorcycle gyro lean stabilizer, 4-corner boat buoyancy, Input System + touch adapter.
5. `Karachi.AI` — Rush-hour schedule, NPC dialogue database, pooled left-hand traffic manager, NavMesh pedestrian manager with personalities/witnesses, GTA-style tactical police director (7 stations, 5 wanted tiers, `Physics.Raycast` LoS occlusion, LKP sweeps, APB/incognito swap, PIT/box/flank/dismount).
6. `Karachi.Gameplay` — `CharacterController` player controller, unarmed/pistol weapon system, mission manager, taxi fare manager, stunt/speed-trap/pickup/repair triggers, Wasted/Busted respawn manager, camera rig, `GameBootstrap`.
7. `Karachi.Audio` — Procedural/clip audio manager, radio station controller, optional proxy client for `/api/audio/tts` and `/api/audio/music`.
8. `Karachi.Networking` — Native WebSocket client (`System.Net.WebSockets.ClientWebSocket`) matching the existing `server.ts` `/ws` JSON protocol (`join`, `move` ~12.5Hz, `chat`, `horn`, reconnect backoff).
9. `Karachi.UI` — HUD view model, HUD presenter, minimap & world map controllers, garage panel, mobile touch overlay.
10. `Karachi.Editor` — One-click setup menus:
    - `Tools > Karachi > 1. Configure URP & Physics Layers`
    - `Tools > Karachi > 2. Generate Default ScriptableObject Assets`
    - `Tools > Karachi > 3. Open OSM Sector Baker Window`
    - `Tools > Karachi > 6. Create & Bind World Streamer`

## First-Time Setup in Unity 6
1. Open the project using **Unity 6 (`6000.7.1f1`)** with:
   - **Android Build Support** (OpenJDK, Android SDK & NDK)
   - **Windows Build Support (IL2CPP)** (or Mono for quick iteration)
2. Open **Unity Hub > Add > Add project from disk** and select `/unity-karachi`.
3. Let Unity Package Manager resolve `Packages/manifest.json` (URP 17, Input System, Cinemachine 3, AI Navigation, Addressables, Splines, ProBuilder, Burst, Collections, Newtonsoft JSON).
4. Optional for runtime GLB import: add `com.unity.cloud.gltfast` via Package Manager (`Add package by name`).
5. Run the **Tools > Karachi** menu commands (1 -> 2 -> 3) to configure layers/fixed timestep (`0.02s`), generate ScriptableObject assets (`Assets/Karachi/ScriptableObjects/`), and bake the OSM sectors into prefabs under `Assets/Karachi/Prefabs/Sectors/`.
6. Create or open your gameplay scene, then run **Tools > Karachi > 6. Create & Bind World Streamer**. This creates/configures the scene `WorldStreamer` and automatically binds the baked sector prefabs. Assign the player Transform in its Inspector before Play mode.
6. Create a new URP scene (`File > New Scene > Basic (URP)`), save as `Assets/Karachi/Scenes/KarachiOpenWorld.unity`, add `GameBootstrap` + directional light + `WorldStreamer` + `KarachiSkyController` + player/vehicle prefabs, and press Play.

## OSM Data Expansion & Validation

The active Unity OSM data now covers the seven selected Karachi district
polygons and is committed in Assets/Karachi/Data/Osm/. See DATA_COVERAGE.md for
feature totals, source boundary IDs, audit results and remaining limitations.
The seven-district boundary is an OSM administrative-orientation snapshot, not
a cadastral survey boundary.

### Rebuild the Greater Karachi dataset

The pipeline uses the Geofabrik Pakistan OSM PBF, verifies its MD5 checksum,
clips it to the seven district polygons, streams features as NDJSON, partitions
them into Unity sectors and runs a strict audit. The browser game's
public/assets/osm/ output remains unchanged.

On Linux, WSL or Git Bash:

    sudo apt-get update
    sudo apt-get install -y osmium-tool
    python -m pip install osmium shapely pillow

    python scripts/extract-karachi-osm.py --out-json build/karachi-districts.osm.ndjson --work-dir build/osm-work
    node scripts/build-karachi-osm.mjs --input-ndjson build/karachi-districts.osm.ndjson --metadata build/karachi-districts.osm.ndjson.metadata.json --out-dir build/greater-karachi-osm
    node scripts/audit-karachi-osm.mjs --osm-dir build/greater-karachi-osm --strict
    python scripts/build-karachi-world-map.py --osm-dir build/greater-karachi-osm --boundary unity-karachi/Assets/Karachi/Data/Boundaries/karachi-districts.geojson --output-png unity-karachi/Assets/Karachi/Textures/GreaterKarachiWorldMap.png --manifest-out unity-karachi/Assets/Karachi/Data/Osm/map-manifest.json

The output directory is a replacement target, not a merge target. Generate the
complete selected boundary before replacing the active OSM dataset.

### Unity sector baking

1. Open the OSM Sector Baker with Tools > Karachi > 3. Open OSM Sector Baker Window.
2. Assign road, building, park, railway, waterway and water-polygon materials.
3. Bake all sectors listed by the manifest.
4. Run Tools > Karachi > 6. Create & Bind World Streamer.
5. Assign the player Transform and save the scene.

The baker builds combined road/building meshes, one combined static building
MeshCollider per sector, simplified oriented-box building LOD meshes for far
views, railway/waterway ribbons and optional water polygon meshes. Temporary
per-feature meshes are released after combination. The WorldStreamer queues
loads/unloads in small batches (three sector changes per frame by default),
forces simplified building LOD for far sectors and destroys out-of-range
sector instances to keep visited sectors from accumulating in memory.

#### Sector mesh coordinate contract

The current baker creates **absolute world-space OSM vertices** inside each
sector mesh. The OSM sector key controls streaming membership; it is not an
additional transform to apply to the mesh. In particular:

- Do not move, rotate or scale the generated sector prefab root.
- Do not position a sector instance at `(sx * SectorSize, 0, sz * SectorSize)`;
  its vertices already contain their projected world coordinates.
- Keep `WorldStreamer.sectorsRoot` at world position `(0,0,0)`, rotation
  `(0,0,0)`, and scale `(1,1,1)`. The streamer anchors instances at world
  origin and only parents them under an identity-transformed root. If the root
  is transformed, instances remain world-anchored and a warning is logged.

This avoids applying a parent translation, rotation or scale for a second time
to every road and building. The sector source Z index is also mirrored when
converted to Unity: a source sector `(sx, sz)` maps to Unity sector
`(sx, -sz)`.

#### Building placement audit

The strict OSM audit now checks the coordinate constants against both
`GeoProjection.cs` and `build-karachi-osm.mjs`, and reports finite building
centers, expected-sector assignment, invalid/degenerate footprints, duplicate
building IDs, footprints crossing sector edges, and containment of every
saved OSM footprint vertex inside its distant-building oriented-box LOD proxy.
Sector-edge crossings are informational; the builder assigns each building
once by its center, and neighboring sectors are streamed together. The box
containment check validates the corrected symmetric extents and source-to-Unity
rotation convention. Run it from the repository root:

    node scripts/audit-karachi-osm.mjs --osm-dir unity-karachi/Assets/Karachi/Data/Osm --strict

Sector-edge footprint crossings are reported separately because a legitimate
OSM building can straddle a sector boundary; do not clip or move it blindly.
The audit does not replace Unity Editor inspection of baked meshes, colliders,
scene transforms or Play Mode. After rebuilding the OSM dataset, rebake the
sector prefabs so their distant LOD meshes use the corrected bounds.

### Full-city world map UI

The atlas is Assets/Karachi/Textures/GreaterKarachiWorldMap.png; coordinate
bounds and district/neighbourhood label positions are in
Assets/Karachi/Data/Osm/map-manifest.json.

In the open gameplay scene, run:

    Tools > Karachi > 7. Create Full-City World Map UI

The installer creates the map Canvas/panel, aspect-correct atlas RawImage, MAP
toggle, player and destination markers, route overlay, status label and
KarachiRoadNavigator. It assigns the player automatically if a GameObject
tagged Player exists. Otherwise assign the player's Transform to both the
KarachiWorldMapController and KarachiRoadNavigator in the Inspector.

In Play Mode, open MAP and press LOAD ROADS. The navigator loads road arrays
from the sector JSONs, builds the graph incrementally, snaps start/destination
with the road spatial index, and uses A* to draw a route on the atlas. The OSM
builder retains all road vertices so junction nodes are not removed by
simplification. This is a road-network route, not turn-by-turn voice guidance;
check route quality, bridge/underpass connections and performance in Play Mode.

### GitHub Actions

The workflow .github/workflows/karachi-greater-osm-extract.yml rebuilds and
audits the seven-district data and world-map atlas on feature-branch pushes or
manual dispatch. Successful feature-branch builds commit the audited OSM
sector data, map manifest and map texture to the feature branch.

Unity compilation, Prefab baking, scene setup, Play Mode, continuous driving,
collision, shoreline and performance tests must still be run in Unity
6000.7.1f1. The cloud GitHub workflow does not run Unity Editor and no Unity
build or Play Mode success is claimed.

## Coordinate Convention (Critical)
- `WorldGeoScale = 0.20` means one real-world metre occupies 0.20 Unity units.
- `SectorSize = 500` is measured in Unity units, so each sector spans approximately 2,500 real-world metres. Streaming radii are counts of these sectors, not 500-metre cells.

- Browser Three.js space: `+X = East`, `+Y = Up`, `-Z = North`, `+Z = South`.
- Unity 6 left-handed space: `+X = East`, `+Y = Up`, **`+Z = North`**, **`-Z = South`**.
- `GeoProjection.FromThreeLocal(x, y, z)` flips `z` (`-z`), and `GeoProjection.Wgs84ToUnity(lat, lng)` maps increasing latitude to `+Z`.
- Pakistan **left-hand drive** offset for heading `h` (radians clockwise from `+Z`): forward `(sin h, 0, cos h)`, left `(-cos h, 0, sin h)`.

## Target Build Profiles
### Android (Mid-range 60 FPS target / Low-end 30 FPS fallback)
- **Scripting Backend**: IL2CPP, Target Architecture: ARM64.
- **Graphics API**: Vulkan (fallback OpenGLES3).
- **Texture Compression**: ASTC (`6x6` diffuse/roughness, `5x5` normal maps via `KarachiTextureImportPostprocessor`).
- **Scalability**: Default `Medium` (0.85 render scale, 60 FPS cap, shadow distance 45m, 1–2 cascades).

### Windows PC (High / Ultra 60–144 FPS)
- **Graphics API**: DirectX 12 (fallback DX11).
- **Texture Compression**: BC7 / DXT5 with high-res mipmaps.
- **Scalability**: Default `High` / `Ultra` (1.0x render scale, 4 cascades, shadow distance 120–160m, ACES Tonemapping + Bloom + SSAO).

## Missing External Assets Still Needed
The browser project did not include bundled GLB/HDR files (see `Assets/Karachi/Data/asset_manifest.json`). Source or author these for production fidelity:
- 9 Vehicle FBX/GLB meshes (Mehrans, Alto, Corolla, Civic, Qingqi, W-11 Bus, CD70, YBR125, Harbour Speedboat) with separate wheel child nodes.
- Character rigged FBX models (player, pedestrians, vendors, Sindh Police officers) with Humanoid Avatar + Animator Controllers.
- Hero landmarks (Empress Market, Mazar-e-Quaid, Frere Hall, Merewether Tower, Teen Talwar, Do Talwar, Submarine Chowk).
- Audio SFX & engine loops (FMOD or WAV loops per vehicle category, sirens, horn, footsteps, pistol shot, ambience).
- HDRI skyboxes for morning/noon/golden/night (or use the included dynamic `KarachiSkyController`).
- Optional: **Addressables** remote/local group assignment for baked sector prefabs on Android AAB Play Asset Delivery.
