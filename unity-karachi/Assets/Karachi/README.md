# Karachi Streets — Unity 6 URP Migration Project

This directory is a genuine, modular **Unity 6 (6000.7.1f1) URP** project skeleton migrated alongside the existing browser game (which was **not** modified or deleted).

> **Important Honesty Notice**: Unity Editor is not installed inside this web build container. No fake `.unity` scene YAML files have been generated, and Unity compilation / Android APK / Windows EXE builds have **not** been executed here. All JSON manifests, `.asmdef` files, copied OSM datasets, textures, and C# scripts have been structurally checked, and all Editor bakers are ready to run inside Unity 6 on your machine.

## Included Assets (Copied from Browser Game)
- `Assets/Karachi/Data/Osm/manifest.json` + 20 sector JSON files (`Assets/Karachi/Data/Osm/sectors/*.json`) covering 4,538 roads, 10,554 buildings, 512 parks, 6 water polygons, and 4,113 POIs (ODbL 1.0).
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

Read DATA_COVERAGE.md before treating the current map as a complete Karachi
recreation. The committed 20-sector extract is a central-city baseline. The
feature branch adds a seven-district OSM boundary snapshot and a PBF-to-sector
pipeline; the expanded JSON is not installed until extraction and strict audit
complete.

### Build the Greater Karachi extract

The reproducible extraction uses:

- Geofabrik Pakistan OSM PBF, with MD5 verification.
- Seven district relation polygons from
  Assets/Karachi/Data/Boundaries/karachi-districts.geojson.
- osmium-tool and PyOsmium for clipping and streaming OSM geometry.
- The existing Node sector builder for the Unity coordinate convention,
  road/rail/water line clipping, building/park/land-use polygons and POIs.

On Linux, WSL or Git Bash with Python and Node installed:

    sudo apt-get update
    sudo apt-get install -y osmium-tool
    python -m pip install osmium shapely
    python scripts/extract-karachi-osm.py --out-json build/karachi-districts.osm.ndjson --work-dir build/osm-work
    node scripts/build-karachi-osm.mjs --input-ndjson build/karachi-districts.osm.ndjson --metadata build/karachi-districts.osm.ndjson.metadata.json --out-dir unity-karachi/Assets/Karachi/Data/Osm
    node scripts/audit-karachi-osm.mjs --osm-dir unity-karachi/Assets/Karachi/Data/Osm --strict

The output directory is a replacement target, not a merge target. Build the
full selected district coverage before replacing the active Unity dataset.
Do not change the browser game's default public/assets/osm output.

### GitHub Actions

The workflow .github/workflows/karachi-greater-osm-extract.yml runs on a push
to the feature branch or by manual dispatch. It downloads and clips the OSM
PBF, streams NDJSON into sectors, runs the strict audit and uploads the
generated OSM dataset as an artifact. A manual dispatch can opt into committing
the audited sector JSON files to the selected branch.

The baker now supports any manifest sector count, renders imported railway
and waterway ribbons, and uses one combined static building MeshCollider per
sector instead of one BoxCollider GameObject for every building. Coastline
and land-use features are retained in source sector data for subsequent
shoreline and district styling work.

Unity Editor validation is still required: run the sector baker, bind the
WorldStreamer, assign the player Transform, and test roads, collisions,
shorelines and sector transitions in Play Mode. No Unity compilation or
Play Mode result is claimed by the GitHub pipeline.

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
