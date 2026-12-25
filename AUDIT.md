# Karachi Streets — Codebase Audit (`AUDIT.md`)

> **Status:** Complete read-only audit conducted before Phase 1. No source code has been modified.  
> **Codebase Snapshot:** ~18,460 lines across `src/` (`React 19`, `TypeScript ^7.0.2`, `Three.js ^0.187.0`, `@dimforge/rapier3d-compat ^0.21.0`, `Vite ^8.3.0`, `Tailwind CSS v4`).  
> **Working Title Target:** **Karachi Streets** (currently branded **GTA Karachi**).

---

## Executive Summary

The codebase already has a strong playable prototype foundation (OSM-projected Karachi map, sector streaming, Rapier 3D raycast vehicles, procedural vehicles/characters/textures, Web Audio synth, combat, police chase, day/night & weather). However, it currently suffers from **monolithic coupling**, **runtime bugs**, **heavy per-frame allocations & draw-call overhead**, **incomplete GPU disposal**, **duplicate 6.5 MB textures**, **unused backend/AI dependencies**, **trademark branding**, **runtime Overpass API fragility**, and **zero automated tests or crash recovery**.

| Severity | Count | Summary |
| :--- | :---: | :--- |
| **Critical** | 6 | Broken evade-bar math, missing GPU context-loss recovery & tab-pause, no ErrorBoundary, live Overpass runtime dependency, non-existent `/draco/` & `/basis/` decoders, trademark & real-brand naming |
| **High** | 9 | 5,387-line `engine.ts` god class, 13 Hz full React HUD re-renders, un-disposed GPU resources & memory leaks, per-frame `applyEnvironment()` allocations/calls, uninstanced road/sign/billboard draw calls, sync startup canvas texture gen, kinematic NPC/player `setNextKinematicTranslation` spike risk, flat-only on-foot physics, duplicate 6.5 MB textures |
| **Medium** | 10 | Missing `strict: true` TS, zero Vitest tests, non-spatial Web Audio, stubbed GLTF character/vehicle hooks, linear collision loops in camera/road placement, frozen NPC minimap coords, wrong flip-key label in telemetry panel, dead methods & unused packages/capabilities, dev panel bundled in production, uncollided landmarks/cranes |
| **Low** | 6 | Flat `localStorage` save without version/migration, stale `TitleScreen` control hints, CPU ocean vertex loop, `osmWorldEnv.dispose()` lacking dedupe, `worldStreamer` synchronous sector builds, `package.json` name `"react-example"` & `typescript ^7.0.2` check |

---

## Critical Severity

### C1. Wanted Evade Cooldown Bar Double-Multiplied (Always Clamped at 100%)
- **Where:** `src/game/engine.ts:4949` and `src/components/GameHud.tsx:208`
- **Issue:** `emitHud()` computes `wantedCooldownPct` on a `0..100` scale (`(this.wantedEvadeTimer / (10 + this.wantedStars * 3)) * 100`), and `GameHud.tsx` multiplies it by `100` again (`width: ${hud.wantedCooldownPct * 100}%`).
- **Impact:** The police evasion progress bar snaps to full width as soon as evasion starts instead of draining smoothly.

### C2. No WebGL Context-Loss Recovery & No Tab-Switch Auto-Pause
- **Where:** `src/game/engine.ts:5246–5248` (`onContextLost`), `src/game/engine.ts:5250–5267` (`bindEvents`)
- **Issue:** `onContextLost` only calls `e.preventDefault()`. There is no `webglcontextrestored` listener, no simulation freeze, and no recovery UI. There is also no `visibilitychange` listener anywhere in `engine.ts` — switching tabs or locking a phone leaves audio/physics/simulation ticking in the background or triggers huge frame gaps.
- **Impact:** Mobile browser GPU evictions (common on 4–6 GB Android devices) leave players staring at a dead black canvas with zero feedback or recovery.

### C3. No React ErrorBoundary or Graceful Crash Screen
- **Where:** `src/App.tsx` (entire component tree), `src/main.tsx:5`
- **Issue:** Unhandled exceptions in Three.js init, WebGL shader compile, Rapier WASM load, or React rendering crash the entire page to a blank `#0b0f14` screen.
- **Impact:** No way for players to recover, reload, or understand what failed on older devices.

### C4. Live Runtime Dependency on Public Overpass API
- **Where:** `src/game/osmRoadData.ts:82–83, 714`
- **Issue:** The client fetches road and building geometries at runtime from `https://overpass-api.de/api/interpreter` and `https://overpass.private.coffee/api/interpreter` whenever sectors load.
- **Impact:** Public Overpass endpoints routinely rate-limit (`429`), time out, fail CORS, or return empty offline. Only 28 baseline roads are bundled statically, so first-time or offline players see a sparse city. Must switch to **baked static OSM data** in the build with proper OpenStreetMap attribution (`ODbL`).

### C5. Broken Asset Pipeline Decoder Paths & Wrong Compression Setup
- **Where:** `src/game/assetPipeline.ts:49–58`, `public/assets/`
- **Issue:** `DRACOLoader` is pointed at `/draco/` and `KTX2Loader` at `/basis/`, yet neither `public/draco/` nor `public/basis/` exists. All 13 GLB/HDR entries in `public/assets/manifest.json` are currently `available: false` / `status: "missing"` (zero `.glb`, `.hdr`, or `.ktx2` files exist in `public/assets/`).
- **Impact:** Flipping any compressed asset to `available: true` will fail to load in production. The pipeline should also adopt **Meshopt** (`MeshoptDecoder`) alongside KTX2 transcoder files actually bundled locally.

### C6. Trademark & Brand Naming Risks
- **Where:**
  - `"GTA"` branding (11 hits): `index.html:6,8`, `metadata.json:2`, `src/components/TitleScreen.tsx:36,58,69`, `src/game/storage.ts:3` (`gta_karachi_save_v1`), `src/game/osmRoadData.ts:77` (`gta_karachi_osm_v1`), `src/App.tsx` (`GtaKarachiEngine`), `public/assets/manifest.json:3`, `public/assets/README.md:1`.
  - Real vehicle trademarks: `src/game/vehicleData.ts:6,46,66,86,106,126,146` and `src/components/TitleScreen.tsx:85` (`Suzuki Mehran`, `Honda CD 70`, `Suzuki Alto`, `Yamaha YBR 125`, `Toyota Corolla`, `Honda Civic`).
- **Impact:** Cannot ship commercially or publicly with `"GTA"` or real automotive trademarks. Rebrand to **Karachi Streets** and use original fictionalized Karachi-flavored vehicle names (while migrating legacy save/cache keys).

---

## High Severity

### H1. Monolithic Architecture (`engine.ts` = 5,387 lines, `worldStreamer.ts` = 1,726 lines)
- **Where:** `src/game/engine.ts` (5,387 lines), `src/game/worldStreamer.ts` (1,726 lines), `src/game/physicsWorld.ts` (1,101 lines)
- **Issue:** Rendering, input, camera, combat, weapons, traffic AI, pedestrian AI, police AI, missions, stunt jumps, speed traps, fares, rain/particles/skids, save persistence, audio triggers, and HUD serialization all live inside one class (`GtaKarachiEngine`).
- **Impact:** Every edit risks regressions across unrelated systems; impossible to unit-test or profile modules independently.

### H2. Full React Tree Re-Renders at ~13 Hz During Gameplay
- **Where:** `src/game/engine.ts:4790–4994, 5311–5315`, `src/App.tsx`
- **Issue:** Every `75 ms`, `emitHud()` builds fresh `minimapEntities` and `minimapRoads` (calling `osmStore.getRoadsInBounds(...)` and slicing/mapping up to 120 road objects), plus a fresh `HudSnapshot`, and passes it to React `setHud(...)`.
- **Impact:** Triggers unnecessary React reconciliation and full `<canvas>` redraws in `Minimap.tsx` every ~75 ms, generating GC pressure on mobile CPUs.

### H3. Incomplete GPU Resource Disposal (Memory Growth Risk)
- **Where:**
  - `src/game/engine.ts:5329–5386`: `dispose()` never disposes `this.beaconGroup`, `this.player`, `this.vehicles`, `this.traffic`, `this.peds`, `this.npcs`, `this.police`, `this.stuntRamps`, `this.speedTraps`, `this.pickups`, `this.particles`, `this.rainLines`, or `this.weapons`.
  - `src/game/characterFactory.ts`: creates new materials & geometries per spawned character with no shared cache and no `dispose()` method on `CharacterHandle`.
  - `src/game/vehicleFactory.ts`: creates per-vehicle materials/geometries (wheels, plates, headlight cones, rider silhouettes, bus art) with no `dispose()` method on `VehicleModelHandle`.
  - `src/game/weaponSystem.ts`: no `dispose()` method for muzzle flash/light/tracer resources.
  - `src/game/empressArchitecture.ts`: `decorateColonialFacade` allocates unshared `MeshStandardMaterial` and geometries without returning handles for disposal.
- **Impact:** Long sessions (20+ minutes) or returning to title/re-mounting leaks GPU buffers, textures, and materials.

### H4. `applyEnvironment()` Runs Every Frame With Heap Allocations
- **Where:** `src/game/engine.ts:3199–3202`, `src/game/engine.ts:2988–3053`
- **Issue:** While `autoCycle` is enabled, `applyEnvironment()` executes **every frame**, allocating **6× `new THREE.Color(...)`**, reassigning `this.scene.background`, calling `setRainWetness`/`setNightFactor` across `city` and `streamer`, looping over all `this.vehicles` & `this.traffic` to toggle headlights, and calling `this.audio.updateWeather(...)`.
- **Impact:** Unnecessary GC churn and redundant material/light updates every frame. Should run on a dirty check / ~4 Hz throttle and reuse scratch `THREE.Color` instances.

### H5. Draw-Call & Shadow Overhead in World Streaming
- **Where:** `src/game/worldStreamer.ts`
- **Issue:**
  - Roads, junction caps, shop signs (up to 28 individual meshes), and billboards (4 meshes each, up to 20) are rendered as separate meshes rather than `InstancedMesh` / merged geometry.
  - Large instanced building meshes cast shadows and every road/ground/sidewalk receives shadows (`PCFSoftShadowMap` 1024–2048px).
  - Synchronous `buildSector()` generates district signboard `CanvasTexture` + materials on the main thread during movement.
- **Impact:** Exceeds the **<250 draw call** mobile target and causes visible frame hitches when crossing 500 m sector boundaries.

### H6. Synchronous Procedural Canvas Texture Generation at Startup
- **Where:** `src/game/textures.ts` (854 lines), called synchronously in `engine.ts:518`
- **Issue:** Dozens of 512×512 procedural diffuse/bump/roughness canvas textures are generated synchronously on the main thread before the first frame can render.
- **Impact:** Blocks the UI thread on mobile devices and slows time-to-first-playable-view (target: **<8 s on 4G** with real progress bar).

### H7. Duplicate 6.5 MB Photographic Texture Assets
- **Where:** `public/assets/textures/` (`6.5 MB`) and `src/assets/images/` (`6.5 MB`)
- **Issue:** Both directories hold the same 6 JPG textures, and `vite.config.ts:15–29` copies `src/assets` into `dist/src/assets` on build.
- **Impact:** Adds **~6.5 MB of wasted duplicate bytes** to the build output and slows PWA install/cache footprint.

### H8. Remaining `setNextKinematicTranslation` Physics Proxies
- **Where:** `src/game/physicsWorld.ts:434` (`syncNpcProxies`) and `src/game/physicsWorld.ts:468` (`syncPlayerCapsule`)
- **Issue:** While police cruiser proxies were fixed to use direct `setTranslation`/`setRotation` (comment line 357), NPC and player capsule proxies still call `setNextKinematicTranslation`, which injects infinite-mass teleport velocity if a proxy jumps positions (e.g., teleport/recycle/knockback).
- **Impact:** Potential sudden physics launch spikes when dynamic vehicles hit NPC proxies.

### H9. Flat-Plane On-Foot Movement & Redundant Collision Passes
- **Where:** `src/game/engine.ts:3817–3834`
- **Issue:** `stepOnFoot()` hard-clamps `this.py <= 0` with zero slope, kerb, or stair elevation handling, and invokes `this.resolveCircleColliders(...)` **twice** per frame around `resolveEntityCollisions`.
- **Impact:** Player cannot smoothly step up kerbs/stairs/ramps, and collision cost is doubled on foot.

---

## Medium Severity

### M1. TypeScript Strict Mode Disabled
- **Where:** `tsconfig.json`
- **Issue:** `"strict": true` is **not** set (no `strictNullChecks`, `noImplicitAny`, etc.).
- **Note:** Zero explicit `: any` / `as any` hits were found in `src/` (clean baseline!), making enabling `strict: true` very achievable.

### M2. Zero Automated Tests
- **Where:** `package.json` (no `test` script, no `vitest`)
- **Issue:** No unit tests exist for save migration, coordinate projection (`geoCoords.ts`), road graph topology, or traffic rules.

### M3. Unused Dependencies & API Capability Metadata
- **Where:** `package.json:15,19,20,36` (`@google/genai`, `dotenv`, `express`, `@types/express`) and `metadata.json:5` (`MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API`), `.env.example`
- **Issue:** Zero imports of `@google/genai`, `express`, or `dotenv` exist anywhere in `src/`, `vite.config.ts`, or `index.html`.
- **Impact:** Bloats `node_modules`/lockfile and advertises server-side AI capabilities that do not exist.

### M4. Non-Spatial Global Web Audio & Dead Methods
- **Where:** `src/game/audio.ts` (877 lines)
- **Issue:** Traffic, horns, sirens, ocean, and crowds lack `PannerNode` / stereo distance attenuation. Dead/legacy `updateEngine()` sits alongside `updateEngineRpm()`, and `playStuntLand`, `playFareChime`, and `playMissionComplete` belong to systems being removed.

### M5. Stubbed GLTF Character & Vehicle Hooks
- **Where:** `src/game/assetPipeline.ts`
- **Issue:** `instantiateCharacterFromGltf` leaves `setWeaponVisible`, `setPose`, and `getMuzzleWorldPos` as no-op stubs; `instantiateVehicleFromGltf` omits `setReversing` and `setDriverVisible`.

### M6. Linear O(N) Collision & Road Queries
- **Where:** `src/game/engine.ts:4721–4741` (camera collision runs 6 ray samples × all `this.city.colliders` per frame), `src/game/osmRoadData.ts` (`isNearAnyRoad` linear scan; `findConnectedEdge` picks randomly without turn-angle/intersection topology).

### M7. Minimap Renders Frozen NPC Spawn Coordinates
- **Where:** `src/game/engine.ts:4827`
- **Issue:** `minimapEntities.push({ x: n.def.x, z: n.def.z, kind: 'npc' })` reads immutable spawn coordinates (`n.def`) instead of live `n.x, n.z`.

### M8. Telemetry Flip-Key Prompt Mismatch & Dev Panel in Production
- **Where:** `src/components/DevTelemetryPanel.tsx:155`, `src/game/engine.ts:5045`, `src/components/GameHud.tsx:563`
- **Issue:** Telemetry panel says `"Press [R] to Recover"`, while flip recovery is bound to `KeyV` (`R` cycles radio/reloads). Also, `DevTelemetryPanel` and its `KeyP` shortcut are unconditionally bundled into production builds.

### M9. Features Marked for Removal Still Wired Throughout Codebase
- **Where:** `src/game/missions.ts`, `MissionsModal` (`src/components/Modals.tsx:164–259`), `stuntRamps`, `speedTraps`, `activeFare`, `pickups` (`engine.ts:329–332, 732–782, 1077–1098, 1851–1901, 3606–3710, 4816–4851`), HUD cards & minimap markers.
- **Note:** Must be cleanly removed in Phase 1 along with unused audio cues and save fields.

### M10. Uncollided Landmark/Prop Geometry
- **Where:** `src/game/osmWorldEnv.ts`
- **Issue:** `buildPortGantryCrane` and parts of `buildSeaViewPromenade` lack matching Rapier/circle colliders, allowing vehicles and the player to pass through solid structures.

---

## Low Severity

### L1. Unversioned Save Format
- **Where:** `src/game/storage.ts`
- **Issue:** No `version` field or migration path from `gta_karachi_save_v1`, and stores fields for removed features (`completedMissions`, `bestTimes`, `pickupsCollected`, `stuntJumpsDone`, `speedTrapRecords`, `faresCompleted`).

### L2. Outdated Title Screen Hints & Copy
- **Where:** `src/components/TitleScreen.tsx:85, 101`
- **Issue:** Control hint lists outdated/incomplete bindings (`H Horn · Drag Camera`) and misses `F`, `C`, `L`, `R`, `V`, `1/2`, `M`, `Shift`.

### L3. CPU Vertex Animation Loop on Ocean Mesh
- **Where:** `src/game/osmWorldEnv.ts` (`updateOcean`)
- **Issue:** Iterates over every vertex of the `48×24` ocean plane on the CPU every frame; should be a vertex shader / TSL node displacement.

### L4. `osmWorldEnv.dispose()` Lacks Deduplication
- **Where:** `src/game/osmWorldEnv.ts:519–526`
- **Issue:** Disposes `mesh.geometry` and `mesh.material` unconditionally without tracking already-disposed shared refs (risks double-dispose warnings if shared) and may miss procedural canvas textures (e.g. `clockDialTex`).

### L5. Custom GLSL Sky Shader Needs TSL Port for WebGPU
- **Where:** `src/game/skySystem.ts` (173 lines)
- **Issue:** Uses a custom GLSL `ShaderMaterial` with 4-octave FBM clouds. Must be ported to Three.js TSL / `NodeMaterial` during the WebGPU renderer phase (with WebGL 2 fallback verified).

### L6. Package Metadata & Toolchain Verification
- **Where:** `package.json:2,35`
- **Issue:** `"name": "react-example"` should become `"karachi-streets"`. `"typescript": "^7.0.2"` should be checked for compatibility with `vitest`, `tsc --noEmit`, and `@vitejs/plugin-react` before Phase 1 tests/strict mode are added.

---

## Verified Non-Bugs (Checked Directly)
- **`physicsWorld.ts:554` (`controller.setIndexForwardAxis = 2`):** Verified directly in `node_modules/@dimforge/rapier3d-compat/dist/control/ray_cast_vehicle_controller.d.ts:52` — Rapier `0.21.0` genuinely defines the setter with that exact name (`set setIndexForwardAxis(axis: number)`).
- **`textures.ts:137–138` (asphalt crack bump path):** Verified directly — lines 137–138 are `dctx.moveTo(cx, cy); bctx.moveTo(cx, cy);` (no missing `bctx.moveTo`).
- **Explicit `any` usage:** Verified `0` hits of `: any` or `as any` across `src/`.
- **TODO/FIXME/HACK markers:** Verified `0` hits across `src/`.
