# Karachi Streets — Production Overhaul Plan (`PLAN.md`)

> **Status:** Awaiting user approval before starting Phase 1.  
> **Scope:** Open-world sandbox foundation set in Karachi — **no missions or story yet**.  
> **Working Title:** **Karachi Streets** (rebranding all legacy `"GTA Karachi"` references).  
> **Companion Audit:** See [`AUDIT.md`](./AUDIT.md) for every finding referenced below (e.g., `C1`, `H3`).

---

## Removals & Additions Checklist

### Explicitly Removing (Phase 1)
- Stunt ramps (`stuntRamps`, `STUNT_JUMPS`), speed traps (`speedTraps`, `SPEED_TRAPS`), Qingqi/taxi street fares (`activeFare`, `toggleFareMode`), floating cash pickups (`pickups`, `CASH_PICKUPS`).
- Mission system (`src/game/missions.ts`, `MissionsModal`, mission HUD card, beacon, NPC mission acceptance buttons, mission save fields).
- Unused dependencies (`@google/genai`, `express`, `dotenv`, `@types/express`), unused `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` in `metadata.json`, unused `GEMINI_API_KEY` from `.env.example`.
- Duplicate texture folder (`src/assets/images/` — 6.5 MB duplicate of `public/assets/textures/`) and the `copy-unbundled-src-assets` Vite plugin once references are clean.
- Dead audio methods (`updateEngine`, `playStuntLand`, `playFareChime`, `playMissionComplete`).
- Production exposure of `DevTelemetryPanel` and `KeyP` toggle (gate behind `import.meta.env.DEV`).
- All `"GTA"` branding and real-world automotive trademarks (`Suzuki`/`Honda`/`Toyota`/`Yamaha`).

### Explicitly Adding (Across Phases)
- **Phase 1:** Versioned save schema + legacy migration, `strict: true` TypeScript, Vitest unit tests, `CREDITS.md`, modular `src/game/` architecture.
- **Phase 2:** Frame/draw-call/memory profiler (dev-only), object pooling, time-sliced sector streaming, full GPU disposal.
- **Phase 3:** `WebGPURenderer` + WebGL 2 fallback (benchmarked — revert if slower/broken), TSL sky/ocean shaders, Meshopt + local KTX2 decoder pipeline, district lazy-loading.
- **Phase 9:** Loading screen with real progress bar, first-time controls tutorial, photo mode, garage/paint/repair bay polish, English & Urdu settings UI, gamepad support, React ErrorBoundary, tab-switch auto-pause, WebGL context-loss recovery.
- **Phase 10:** Installable offline PWA (service worker + manifest + icons), final bug sweep, device testing checklist, release build.

---

## Asset Replacement Manifest (Honest Status)

No external `.glb`, `.ktx2`, or `.hdr` files are bundled yet. Procedural fallbacks render all vehicles, characters, and landmarks until real CC0/original files are placed in `public/assets/`.

| Asset File | Format | Triangle Budget | Source / License | Status |
| :--- | :--- | ---: | :--- | :--- |
| `textures/*_albedo.jpg` (6 maps) | JPG (convert to KTX2 in Phase 3) | — | Local project asset | **Ready** (dedupe in Phase 1) |
| `vehicles/khyber_hatch.glb` *(replaces Mehran)* | glTF + Meshopt | ≤ 18,000 | Pending CC0 / original | **Missing** |
| `vehicles/chinchi_rickshaw.glb` | glTF + Meshopt | ≤ 16,000 | Pending CC0 / original | **Missing** |
| `vehicles/commuter_70.glb` *(replaces CD 70)* | glTF + Meshopt | ≤ 12,000 | Pending CC0 / original | **Missing** |
| `vehicles/karachi_bus_w11.glb` | glTF + Meshopt | ≤ 28,000 | Pending CC0 / original | **Missing** |
| `vehicles/sedan_classic.glb` *(replaces Corolla)* | glTF + Meshopt | ≤ 22,000 | Pending CC0 / original | **Missing** |
| `vehicles/sedan_sport.glb` *(replaces Civic)* | glTF + Meshopt | ≤ 24,000 | Pending CC0 / original | **Missing** |
| `vehicles/city_kei.glb` *(replaces Alto)* | glTF + Meshopt | ≤ 18,000 | Pending CC0 / original | **Missing** |
| `vehicles/street_125.glb` *(replaces YBR 125)* | glTF + Meshopt | ≤ 14,000 | Pending CC0 / original | **Missing** |
| `characters/player.glb` | glTF + Meshopt (rigged) | ≤ 9,000 | Pending CC0 / original | **Missing** |
| `characters/ped_male.glb` | glTF + Meshopt (rigged) | ≤ 5,500 | Pending CC0 / original | **Missing** |
| `characters/ped_female.glb` | glTF + Meshopt (rigged) | ≤ 5,500 | Pending CC0 / original | **Missing** |
| `landmarks/empress_market.glb` | glTF + Meshopt | ≤ 45,000 | Pending custom / CC0 | **Missing** |
| `hdr/karachi_golden.hdr` | 2K RGBE `.hdr` | — | Pending CC0 (e.g. Poly Haven) | **Missing** |

---

## Target Module Layout (`src/game/`)

```text
src/game/
  core/        loop.ts (fixed timestep + interpolation), config.ts (typed tunables), events.ts
  input/       inputManager.ts (keyboard, mouse, touch, gamepad)
  player/      playerController.ts, characterAnim.ts
  camera/      cameraRig.ts
  vehicles/    vehicleData.ts, vehiclePhysicsConfig.ts, vehicleFactory.ts, vehicleSystem.ts
  ai/          trafficSystem.ts, pedestrianSystem.ts, policeSystem.ts
  combat/      weaponSystem.ts, combatSystem.ts
  world/       worldStreamer.ts, osmRoadData.ts, roadGraph.ts, osmWorldEnv.ts, empressArchitecture.ts, geoCoords.ts
  physics/     physicsWorld.ts, sandboxCollision.ts
  env/         skySystem.ts, lightingSystem.ts, weatherSystem.ts, textures.ts
  audio/       audioEngine.ts (spatial PannerNode)
  ui/          hudBridge.ts (throttled external store for React)
  save/        storage.ts (versioned + migrations)
  assets/      assetPipeline.ts
```

---

## Phased Implementation Plan

### Phase 1 — Cleanup, Removals, Modular Architecture & Tests
*(No intentional gameplay behavior changes outside listed removals & bugfixes `C1`, `M7`, `M8`.)*
- **Steps:**
  1. Remove unused deps (`@google/genai`, `express`, `dotenv`, `@types/express`), update `package.json` name to `"karachi-streets"`, clean `metadata.json` & `.env.example`, delete duplicate `src/assets/images/` (6.5 MB) and Vite copy plugin.
  2. Rebrand `"GTA Karachi"` → `"Karachi Streets"` (`index.html`, `TitleScreen.tsx`, `manifest.json`, `README.md`, `engine` class name) and replace real car brand names in `vehicleData.ts` with original Karachi names. Create initial `CREDITS.md`.
  3. Remove stunt ramps, speed traps, fares, floating pickups, missions module/modal/UI, dead audio methods, and gate `DevTelemetryPanel` behind `import.meta.env.DEV`. Fix `C1` (evade bar ×100), `M7` (live NPC minimap dot), `M8` (`[V]` flip prompt).
  4. Enable `"strict": true` in `tsconfig.json` (verify `typescript ^7.0.2` compatibility with `tsc` & Vitest; pin stable TS 5.x if incompatible).
  5. Implement versioned `SaveData` (`version: 2`) with migration from legacy `gta_karachi_save_v1`.
  6. Break up `src/game/engine.ts` and `src/game/worldStreamer.ts` into the focused modules above, moving simulation state completely outside React behind `hudBridge.ts` (fixed-timestep loop + render interpolation).
  7. Add `vitest` and write unit tests for: save migration, `geoCoords.ts` WGS84↔local round-trips, road graph adjacency, and traffic lane/signal rules.
- **Files touched:** `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `metadata.json`, `.env.example`, `CREDITS.md`, `public/assets/manifest.json`, `public/assets/README.md`, `src/assets/images/*` (deleted), `src/game/**`, `src/components/**`, `src/App.tsx`, `src/game/__tests__/*.test.ts`.
- **How you can test it:** Run `npm test`, `npm run lint`, `npm run build`. Launch the app and confirm the title reads **Karachi Streets**, missions/stunts/traps/fares/pickups are gone, existing localStorage saves migrate cleanly without losing money/cars, police evade bar drains smoothly, and walking/driving feels identical.

### Phase 2 — Performance Tools, Optimisation & World Streaming
- **Steps:**
  1. Add dev-only profiler overlay (FPS, frame-time percentiles, draw calls, triangles, geometry/texture counts, JS heap) and auto-quality downscaler if rolling FPS stays low.
  2. Throttle/dirty-check `applyEnvironment()` (`H4`), reuse scratch `THREE.Color`/`Vector3` instances, replace linear `city.colliders` loops (`M6`) with a spatial hash grid.
  3. Convert road segments, junction caps, shop signs, and billboards to `InstancedMesh` / merged sector buffers (`H5`) targeting **<250 draw calls** on the phone preset.
  4. Time-slice `worldStreamer` sector builds across frames (`requestIdleCallback` / per-frame ms budget) so driving across 500 m boundaries never stalls.
  5. Make procedural canvas texture generation asynchronous / chunked with progressive resolution tiers (`H6`).
  6. Add complete `.dispose()` support across `characterFactory`, `vehicleFactory`, `weaponSystem`, `empressArchitecture`, `osmWorldEnv` (deduped), and `hudBridge`/engine teardown (`H3`, `L4`). Add object pooling for particles, skid marks, props, and traffic/ped shells.
  7. Switch `hudBridge.ts` to fine-grained subscriptions so React only re-renders when displayed HUD values change (not every 75 ms, `H2`).
- **Files touched:** `src/game/world/worldStreamer.ts`, `src/game/world/osmWorldEnv.ts`, `src/game/world/empressArchitecture.ts`, `src/game/env/textures.ts`, `src/game/env/lightingSystem.ts`, `src/game/vehicles/vehicleFactory.ts`, `src/game/player/characterFactory.ts`, `src/game/combat/weaponSystem.ts`, `src/game/ui/hudBridge.ts`, `src/game/core/loop.ts`, `src/components/DevTelemetryPanel.tsx`.
- **How you can test it:** Drive continuously for 20 minutes across districts with dev profiler open. Confirm steady 60 FPS desktop (target 30 FPS mid-range Android), draw calls <250 on Low/Medium, no visible hitches crossing sectors, and flat geometry/texture/heap counts after unloading sectors.

### Phase 3 — Renderer Upgrade (WebGPU + Fallback) & Asset Pipeline
- **Steps:**
  1. Benchmark current WebGL 2 renderer on baseline scene as control.
  2. Experiment with Three.js `WebGPURenderer` (WebGL 2 fallback backend) on an isolated branch/flag; port `skySystem.ts` (`L5`) and `updateOcean` (`L3`) from GLSL/CPU loops to **TSL / `NodeMaterial`**.
  3. Compare FPS, shader compile time, and visual parity on desktop & mobile (keep WebGL 2 as default if `WebGPURenderer` is slower or unstable).
  4. Replace `DRACOLoader` with `MeshoptDecoder` and bundle local Basis/KTX2 transcoder files under `public/basis/` (`C5`).
  5. Convert the 6 photographic textures to KTX2 (with JPG fallback) and wire district-level lazy asset loading with cancellation/disposal.
  6. Complete GLTF hooks (`setWeaponVisible`, `setPose`, `getMuzzleWorldPos`, `setReversing`, `setDriverVisible`, `M5`).
- **Files touched:** `src/game/assets/assetPipeline.ts`, `src/game/env/skySystem.ts`, `src/game/world/osmWorldEnv.ts`, `src/game/core/renderer.ts`, `public/basis/*`, `public/assets/textures/*.ktx2`, `public/assets/manifest.json`.
- **How you can test it:** Toggle renderer mode in dev settings and compare FPS/frame times; test disabling WebGPU in browser flags to verify seamless WebGL 2 fallback. Confirm `manifest.json` accurately shows only files that genuinely exist.

### Phase 4 — Driving & Physics Overhaul
- **Steps:**
  1. Replace remaining `setNextKinematicTranslation` calls on NPCs and player capsule (`H8`) with safe direct `setTranslation` + impulse capping.
  2. Re-tune per-class physics profiles (`vehiclePhysicsConfig.ts`): weight transfer, tyre slip curves, handbrake drift control, suspension travel, distinct feel for hatchback, sedan, motorbike (natural lean), rickshaw/qingqi (narrow-front instability), and W-11 bus (heavy momentum without sluggish steering).
  3. Add visual & audible vehicle damage (crumple/tilt deformation, broken headlights, hood smoke/steam, metallic scrape audio) and smooth Pay 'n' Spray repair bay restoration.
  4. Add touch-friendly optional steering assist, adjustable sensitivity, and automatic stuck/flipped recovery.
  5. Add missing colliders on port gantry cranes and Sea View promenade (`M10`).
- **Files touched:** `src/game/physics/physicsWorld.ts`, `src/game/vehicles/vehiclePhysicsConfig.ts`, `src/game/vehicles/vehicleSystem.ts`, `src/game/vehicles/vehicleFactory.ts`, `src/game/world/osmWorldEnv.ts`.
- **How you can test it:** Drive every vehicle class back-to-back on asphalt, dirt, and Clifton sand. Test handbrake drifts, kerbs, reversing, flipping & auto-recovery, crashing into walls/traffic/police, and repairing at a spray bay.

### Phase 5 — Character, Animation & Camera
- **Steps:**
  1. Upgrade procedural character rig & animation blending: idle, walk, run, sprint, jump, fall, hit-react, dodge, aim/shoot, and vehicle enter/exit transitions.
  2. Replace flat `this.py <= 0` clamp (`H9`) with Rapier ground/slope/kerb/stair raycast stepping and remove the duplicate `resolveCircleColliders` pass.
  3. Refine third-person chase, over-shoulder aim, hood, and wide cameras using the spatial collider grid for smooth wall avoidance without jitter.
  4. Ensure crisp simultaneous RMB aim + LMB shoot, mouse/touch/gamepad look, and reliable pointer-lock escape.
- **Files touched:** `src/game/player/playerController.ts`, `src/game/player/characterAnim.ts`, `src/game/player/characterFactory.ts`, `src/game/camera/cameraRig.ts`, `src/game/combat/weaponSystem.ts`, `src/game/combat/combatSystem.ts`.
- **How you can test it:** Walk/sprint/jump up kerbs and stairs, dodge, aim & fire simultaneously, enter/exit moving or parked vehicles, and orbit the camera tight against Saddar alleys to verify zero wall clipping or snap-backs.

### Phase 6 — Roads, Buildings & Districts (Baked Static OSM)
- **Steps:**
  1. Write an offline Node build script (`scripts/bake-osm.mjs`) to download/simplify real Karachi OSM roads, intersections, and building footprints (Saddar, Lyari, Clifton, Port, Shahrah-e-Faisal, Burns Road, Empress Market, Mazar-e-Quaid) into compact static JSON/binary chunks under `public/data/osm/`. Remove runtime Overpass fetches (`C4`). *(Caveat: script runs where internet access is available; sandboxed environments fall back to committed baked chunks.)*
  2. Build a proper `roadGraph.ts` with intersection nodes, lane directions, turn angles, and connected side streets / galis so blocks are enclosed and drivable.
  3. Complete continuous street-wall generation (buildings touching with no road/building overlaps), varied heights/colors, ground-floor shutters, signs, balconies, AC units, courtyards, parking, boundary walls, rubble plots, parks, and clusters of carts/stalls/parked bikes.
  4. Strengthen district identity and distant silhouettes: **Saddar** (colonial arches, bazaar), **Lyari** (tight lanes), **Clifton** (wider boulevards, palms, villas, promenade), **Port** (containers, gantry cranes), blended into atmospheric horizon fog.
  5. Record OpenStreetMap ODbL attribution in `CREDITS.md` and UI footer/settings.
- **Files touched:** `scripts/bake-osm.mjs`, `public/data/osm/*`, `src/game/world/osmRoadData.ts`, `src/game/world/roadGraph.ts`, `src/game/world/worldStreamer.ts`, `src/game/world/osmWorldEnv.ts`, `CREDITS.md`.
- **How you can test it:** Disconnect network / run offline and drive through Saddar, Lyari, Clifton, and Port. Confirm dense streets with no gaps/overlapping buildings, clear district landmarks visible from afar, and clean `roadGraph` Vitest results.

### Phase 7 — Traffic, Pedestrians & Police AI
- **Steps:**
  1. Drive traffic along `roadGraph.ts` with proper right/left-lane rules, intersection yielding, traffic-signal compliance, overtaking/honk reaction, and distance-based recycling/pooling.
  2. Improve pedestrian sidewalk AI (following road edges/footpaths, crowd clusters near bazaars/dhabas, fleeing horns/gunshots/crashes, combat knockback & recovery, despawning far pedestrians).
  3. Refine police pursuit AI: road-aware chasing across 1–5 wanted stars, coordinated flanking, obstacle recovery, balanced ramming force (no physics launches), foot-police reaction when player exits vehicle, and fair evasion/cooldown visibility.
- **Files touched:** `src/game/ai/trafficSystem.ts`, `src/game/ai/pedestrianSystem.ts`, `src/game/ai/policeSystem.ts`, `src/game/world/roadGraph.ts`, `src/game/__tests__/traffic.test.ts`.
- **How you can test it:** Stop at a Saddar signal and watch traffic queue; honk at crowds; trigger 1–5 wanted stars on foot and in vehicles, break line of sight to verify smooth evade bar drain, and confirm police never launch your car across the map.

### Phase 8 — Lighting, Weather & Spatial Audio
- **Steps:**
  1. Polish Karachi golden-hour sunset, midday haze, coastal breeze, monsoon rain (wet road roughness/puddles, rain streaks, lightning/thunder), and night streetlamps/headlights/window glow.
  2. Add positional Web Audio (`PannerNode` / distance attenuation + Doppler-lite) for traffic engines, horns, police sirens, ocean surf at Clifton, bazaar murmur, and gunshots (`M4`).
  3. Remove remaining legacy audio methods and verify zero crackling/clipping and instant mute toggle.
- **Files touched:** `src/game/env/lightingSystem.ts`, `src/game/env/weatherSystem.ts`, `src/game/env/skySystem.ts`, `src/game/audio/audioEngine.ts`.
- **How you can test it:** Cycle Morning / Noon / Sunset / Night and Clear / Haze / Rain. Drive from Saddar to Clifton Sea View with headphones and confirm sirens/horns/ocean pan and fade naturally with distance.

### Phase 9 — UI, Controls, Localization, Photo Mode & Resilience
- **Steps:**
  1. Build a real **Loading Screen** with staged progress bar (WASM → baked OSM → textures → shaders → first sector) targeting **<8 s first playable on 4G**.
  2. Add **first-time controls tutorial** overlay (dismissible, saved in `SaveData`, tailored to touch vs keyboard vs gamepad).
  3. Add **English & Urdu** localization (`src/game/i18n.ts`, RTL support for Urdu) in Settings & HUD/menus.
  4. Add **Gamepad API** support in `inputManager.ts` (analog steering/throttle/camera, rumble where supported).
  5. Add **Photo Mode** (freeze world, free camera orbit/FOV/filter, hide HUD, download PNG snapshot).
  6. Polish **Garage & Paint** modal (preview colors, repair status, fictionalized vehicle names/specs).
  7. Add React **ErrorBoundary** (`C3`), **auto-pause on tab/app background** (`visibilitychange`, `C2`), and **WebGL context-loss recovery overlay** (`webglcontextlost` / `webglcontextrestored`, `C2`).
  8. Update `TitleScreen` hints (`L2`) and wire `CREDITS.md` view inside Settings/About.
- **Files touched:** `src/game/i18n.ts`, `src/game/input/inputManager.ts`, `src/components/ErrorBoundary.tsx`, `src/components/LoadingScreen.tsx`, `src/components/TutorialOverlay.tsx`, `src/components/PhotoModeOverlay.tsx`, `src/components/GameHud.tsx`, `src/components/Modals.tsx`, `src/components/TitleScreen.tsx`, `src/components/MobileControls.tsx`, `src/App.tsx`.
- **How you can test it:** Clear `localStorage`, reload to verify loading bar + tutorial; switch language between English and Urdu; plug in a controller or test touch layout; take a screenshot in Photo Mode; switch browser tabs to confirm auto-pause; simulate WebGL context loss in DevTools to verify recovery UI.

### Phase 10 — PWA, Bug Fixing, Device Testing & Release Build
- **Steps:**
  1. Configure installable PWA: Web App Manifest, app icons, service worker caching app shell + baked OSM + textures for offline replay after first visit.
  2. Run full verification: `vitest`, `tsc --noEmit` (strict), `npm run build`, bundle size audit, console-error & leak audit.
  3. Execute QA matrix across desktop Chrome/Firefox/Safari + mid-range Android phone: 20-minute free-roam memory check, FPS & draw-call verification, offline reload check, and bug fix pass.
  4. Update `AUDIT.md` (marking resolved items), `PLAN.md`, and `CREDITS.md`.
- **Files touched:** `public/manifest.webmanifest`, `public/icons/*`, `public/sw.js` (or `vite-plugin-pwa`), `index.html`, `AUDIT.md`, `PLAN.md`, `CREDITS.md`.
- **How you can test it:** Install the app from the browser prompt, disconnect Wi-Fi, relaunch offline, and verify 20 minutes of driving runs smoothly with zero console errors.

---

## Honest Environment Caveats
- **Real-phone benchmarks:** Steady 30 FPS on a mid-range Android device and 4G load time (<8 s) require testing on actual hardware/network throttling outside the sandbox; desktop automated checks cannot substitute for physical phone testing.
- **WebGPU evaluation:** If the target environment/device lacks WebGPU or `WebGPURenderer` proves slower than WebGL 2, Phase 3 will retain WebGL 2 as the production default and document the benchmark result.
- **External CC0 3D models:** No rigged `.glb` or `.hdr` files can be downloaded/authored from nothing in this step; the manifest stays honest with procedural fallbacks until real licensed assets are supplied.
- **Static OSM baking:** `scripts/bake-osm.mjs` requires network access to Overpass/OSM when regenerating map chunks; once committed to `public/data/osm/`, the game itself runs 100% offline.

---

**Next Step:** Review `AUDIT.md` and `PLAN.md`, and reply to approve **Phase 1** (or request any adjustments) before any code changes are made.
