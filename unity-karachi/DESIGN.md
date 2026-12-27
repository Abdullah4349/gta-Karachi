# Karachi Streets — Game Design Specification

**Stage:** 0 — Audit and design  
**Date:** 2026-12-27  
**Unity:** 6000.7.1f1 · URP  
**Platforms:** Mid-range Android and Windows  
**Mode:** Third-person, single-player, open-world free roam  
**Content rule:** Original fictional names and assets only. No GTA content. No real vehicle brands. No missions and no story.

## 1. Creative direction

Karachi Streets is a grounded third-person city sandbox where the attraction is being in Karachi: moving through recognisable streets, switching between walking and driving, reading the architecture, hearing the city and discovering how the dense historic centre, planned arterial corridors and port/coastline connect.

There is no campaign, mission chain, scripted story, quest log, mission-giver loop or story completion state. The player can start, walk, choose a vehicle, drive, stop, observe, explore and leave at any time.

OSM supplies geography and building footprints. Authored art, traffic, roadsides, building identities, vehicles, signs, audio and lighting make it a living city rather than a raw map extrusion.

### Pillars as production rules

1. It feels like Karachi: local street proportions, architecture, bilingual signs, port/coast atmosphere, locally grounded traffic and sound.
2. Movement and driving have weight: controlled input latency, acceleration, braking, grip, suspension, camera follow and collision response communicate mass.
3. Neighbouring buildings are visibly distinct: different massing, floors, roofs, facades, balconies, materials and shopfronts.
4. No placeholders ship: primitive cars, default materials, empty audio slots, greybox characters and debug UI are development-only.
5. Phone performance is designed in: sector streaming, shared materials, batching, LODs, pooled agents and limited dynamic shadows.

## 2. Core player loop

This is an open-ended loop, not a mission loop:

1. Spawn into a safe, recognisable street-side location with readable orientation and responsive third-person camera.
2. Walk, run, jump small obstacles, approach vehicles and interact with nearby city objects.
3. Choose a car, rickshaw, motorcycle, bus or boat; each vehicle has its own handling profile and camera response.
4. Explore local roads, main arterials, flyovers, junctions, markets, parks, waterfronts and landmarks.
5. Experience ambient traffic, pedestrians, shopfronts, day/night, weather, horns, engines and city ambience.
6. Pause, change options or switch vehicle without mission failure/success states.
7. Continue freely or quit. Persistence may cover settings, selected/owned vehicles, appearance and safe spawn; no story state is required.

Optional interactions later may include repair areas, parking, photo spots, vehicle selection or collectibles, but must never become missions disguised as activities.

## 3. Three environments

The three families form one connected city, not separate levels.

### A. Historic and dense core — Saddar, Burns Road, Lyari

**Spatial character:** compact blocks, narrow side streets, irregular junctions, market lanes, older civic/colonial structures and dense residential streets.

**Architecture:** weathered plaster, civic stone, balconies, shaded arcades, small shopfronts, rolling shutters, rooftop water tanks, AC units and parapets. Lyari uses denser painted concrete facades, small plots, visible utility cables and locally varied rooflines. Hero landmarks require authored geometry, not generic procedural facades.

**Street dressing:** Urdu/English signs, awnings, vendor carts, chai stalls, bollards, utility poles, cables, parked motorcycles and uneven kerbs. Props must not overlap into invisible collision walls.

**Atmosphere:** warm reflected light, building occlusion, market ambience, nearby horns and pedestrian chatter.

**Driving quality:** low-speed, close-quarters vehicle handling with narrow clearances and frequent on-foot exploration.

### B. Planned urban and arterial city — Shahrah-e-Faisal, Gulshan, Clifton/DHA

**Spatial character:** broad multi-lane corridors, service roads, flyovers, large junctions, mid-rise commercial strips, planned residential streets, parks and larger setbacks.

**Architecture:** offices, apartment blocks, mixed-use podiums, villas, institutional buildings, boundary walls, balconies, rooftop structures and varied commercial signage. Clusters and roof silhouettes create a readable skyline. Avoid repeating one facade grid across an entire block.

**Street dressing:** medians, signals, lane markings, footpaths, planted strips, bus stops, gantries, lights, parking areas, kiosks and controlled sign clutter.

**Atmosphere:** open-sky lighting, long sightlines, arterial traffic wash, flyover reverberation and commercial ambience.

**Driving quality:** medium/high-speed cruising, lane changes, broad turns and flyover transitions.

### C. Port and coastline — Keamari, harbour, Manora, Clifton/Sea View and creeks

**Spatial character:** harbour edges, industrial roads, container yards, piers, creek crossings, coastal roads, beach access and open water.

**Architecture:** warehouses, port offices, sheds, container stacks, loading areas, cranes, fishing facilities, coastal villas and promenade structures. Hero props must be authored rather than random boxes.

**Street dressing:** containers, bollards, cranes, dock ropes, mooring posts, harbour fences, fishing boats, beach barriers, kiosks and coastal plants.

**Atmosphere:** open horizon, sea haze, wind, waves, gulls, distant ship horns and industrial machinery.

**Driving quality:** open-road cruising, waterfront exploration and boat handling.

## 4. Scale and geographic contract

Preserve this existing data contract until a deliberate migration is approved.

| Setting | Value | Meaning |
|---|---:|---|
| Geographic origin | 24.8615° N, 67.0289° E | Empress Market/Saddar reference |
| WorldGeoScale | 0.20 Unity units/source metre | 1 Unity unit = 5 source metres |
| Sector size | 500 Unity units | 2,500 source metres per sector |
| World X | East | Positive X east |
| World Z | North in Unity | Source Three.js Z is flipped once |
| Source bounds | 66.2862312–67.5827753 E; 24.4273517–25.676796 N | Seven-district extract |
| World bounds | X -15,002.45 to 11,188.68; Z -9,617.77 to 18,061.42 | Approx. 26.2 km × 27.7 km |

OSM data is attributed to OpenStreetMap contributors and marked ODbL 1.0. Preserve attribution and observe ODbL obligations for derived database use. OSM geometry does not grant rights to third-party photographs, logos or branded models.

### Sector ownership rules

- Preserve stable OSM feature IDs through parsing and baking.
- Each building/road feature has one owner sector; do not duplicate building colliders into neighbours.
- Current meshes use absolute projected world vertices, so sector prefab roots must stay at identity. Do not move/scale/rotate sector roots unless all geometry is converted to sector-local coordinates.
- Keep source JSON, generated meshes and prefab outputs separate and reproducible.
- A completed bake requires exactly one valid prefab for every manifest sector.

## 5. Controls

Use one Input Actions asset and a shared input abstraction. No gameplay component should poll legacy Input directly.

### Keyboard and mouse defaults

| Action | Binding |
|---|---|
| Move | W/A/S/D or arrows |
| Sprint | Left Shift |
| Jump | Space |
| Interact/enter/exit | E |
| Camera look | Mouse movement while right button is held |
| Change camera view | C |
| Pause | Escape |
| Vehicle throttle | W |
| Vehicle brake/reverse | S |
| Vehicle steering | A/D |
| Handbrake | Space |
| Boost | Left Shift |
| Horn | H |
| Vehicle recovery | R |

### Gamepad defaults

- Left stick: movement/steering.
- Right stick: camera look.
- South button: jump/confirm.
- East button: interact/enter/exit.
- Left stick click: sprint.
- Triggers: throttle and brake.
- Shoulder button: handbrake.
- Face button: horn/context action.
- Menu: pause.

Mapping must be configurable and not tied to one vendor layout.

### Mobile touch defaults

- Left virtual stick: movement; vehicle steering while driving.
- Context button: enter/exit/interact.
- Jump and sprint controls on foot.
- Throttle and brake pedals while driving.
- Handbrake and horn buttons.
- Right-side swipe/drag for camera look.
- Small contextual vehicle recovery button.
- Controls respect safe areas, aspect ratio and thumb reach. Driving pedals are hidden while on foot.

## 6. Movement and vehicle feel

### On foot

Use a capsule controller with explicit grounded state, slope/step handling, acceleration/deceleration, camera-relative movement and robust landing. Animation is required for idle, walk, run, sprint, jump/fall, land, turn-in-place, enter and exit vehicle. Avoid sliding and abrupt rotation snaps.

### Cars and buses

Use Rigidbody + WheelCollider or a separately validated wheel solution. Each vehicle uses a ScriptableObject profile for mass, centre of mass, torque, gear ratios, steering, braking, suspension, grip, dimensions and assists. Steering response reduces with speed. Camera damping must follow physics interpolation without visible jitter.

### Rickshaws and motorcycles

Do not force a four-wheel car setup onto three-wheelers or bikes. Build stable wheel layouts, body roll/lean, steering geometry, low-speed balance and recovery. Verify that visual wheels do not penetrate the road through suspension travel.

### Boats

Align buoyancy sample points to the hull collider and the shared analytical water model. Separate land and water controls; tune thrust, drag, yaw response and stability in a boat profile asset.

### Enter/exit

Check interaction radius and obstruction. Exit placement must prevent spawning inside a wall, vehicle or road collider.

## 7. Art direction and quality bar

**Visual target:** grounded stylised realism with authored surface wear, coherent scale, local colour and strong silhouettes. Not a photorealistic asset dump and not a generic low-poly placeholder city.

### Building variety contract

Every building receives a deterministic seed from its stable feature ID. The seed selects from multiple layers:

- footprint-preserving massing and setbacks;
- source-constrained height and floor counts;
- roof type, parapets, rooftop rooms, tanks, solar panels and AC units;
- facade modules, window proportions, shutters, balconies and shopfronts;
- building-level material/palette and controlled grime/weathering;
- authored landmark overrides.

Neighbour-aware rules discourage identical facades, heights, palettes and rooflines next to each other. A library with only two material variants is not sufficient.

### Shipping quality gates

- No untextured grey/white production meshes.
- No Unity primitive vehicles or character capsules in shipping scenes.
- No default-only debug HUD or blank signage.
- No nonsense sign text; use a reviewed bilingual sign atlas.
- No real brand badges, copied liveries or copied GTA content.
- Vehicles need animated wheels/steering, lights, glass, interior silhouette and collision geometry.
- Humans need functional rigs and idle/walk/run/jump/fall animations as applicable.
- Landmarks are reviewed both in skyline silhouette and from street level.

### Proposed art folder structure

    Assets/Karachi/Art/
      Characters/Player/
      Characters/Pedestrians/
      Vehicles/Cars/
      Vehicles/Rickshaws/
      Vehicles/Motorcycles/
      Vehicles/Buses/
      Vehicles/Boats/
      Buildings/ModularKits/
      Buildings/Facades/
      Buildings/Roofs/
      Buildings/Landmarks/
      Environment/Streets/
      Environment/Markets/
      Environment/Residential/
      Environment/Port/
      Environment/Coast/
      Environment/Vegetation/
      Environment/Props/
      Environment/Signs/
      Materials/
      Textures/
      Audio/Vehicles/
      Audio/CityAmbience/
      Audio/UI/
      Audio/Weather/
      Lighting/HDRI/
      Lighting/Profiles/

## 8. Runtime architecture and folder responsibilities

    Assets/Karachi/
      Data/Osm/
        manifest.json
        map-manifest.json
        sectors/
      Data/Boundaries/
      Scripts/Core/
      Scripts/GeoOsm/
      Scripts/Buildings/
      Scripts/WorldStreaming/
      Scripts/Gameplay/
      Scripts/Vehicles/
      Scripts/AI/
      Scripts/Audio/
      Scripts/UI/
      Scripts/Networking/       optional/out of current scope
      Scripts/Editor/
      ScriptableObjects/Player/
      ScriptableObjects/Camera/
      ScriptableObjects/Vehicles/
      ScriptableObjects/Buildings/
      ScriptableObjects/Traffic/
      ScriptableObjects/Pedestrians/
      ScriptableObjects/Weather/
      ScriptableObjects/Streaming/
      ScriptableObjects/Audio/
      Prefabs/Sectors/
      Prefabs/Player/
      Prefabs/Vehicles/
      Prefabs/Characters/
      Prefabs/Environment/
      Prefabs/UI/
      GeneratedMeshes/
      Materials/
      Textures/
    Assets/Scenes/
      Karachi_Main.unity

The TypeScript game in src/ is reference-only. Unity runtime must not depend on TypeScript code.

### Scene composition

Karachi_Main should have one composition root that validates and connects the player, camera, sector streamer, city database, Input Actions, touch UI, traffic/pedestrian managers, sky/weather, audio, optional HUD/map and vehicle interaction. Required references must fail with clear startup diagnostics, not silent nulls. Optional systems must be explicitly disabled or absent.

## 9. Performance budgets

These are **design targets**, not measured results or promises. The first profiling pass must use a named mid-range Android device under sustained thermal load.

| Budget | Android target | Windows target |
|---|---:|---:|
| Frame-rate goal | 30 FPS sustained | 60 FPS goal |
| Frame-time budget | 33.3 ms | 16.7 ms |
| Internal resolution baseline | 720p target with dynamic scaling | 1080p baseline |
| Visible world triangles | 300k–600k | 0.8M–1.5M |
| Draw calls | 150–200 | 250–350 |
| Application working set | ≤1.2 GB target | ≤2.5 GB target |
| GPU texture budget | ≤512 MB | ≤1 GB |
| Live traffic agents | 8–14 | 16–28 |
| Live pedestrians | 12–24 | 30–60 |
| Full-detail sector radius | Near tier only | Near tier only |
| Shadow policy | One main directional light, short distance, 1 cascade | Quality tier may increase distance/cascades |
| Texture import | ASTC 6x6 baseline; 1K props, 2K heroes | BC7/BC5; 1K–2K common, 4K rare |

Additional rules:

- Stream sectors in bounded batches; never instantiate all 657 sectors at once.
- Use shared materials, combined static meshes and LODs. Do not create one draw call per window or prop.
- Pool traffic, pedestrians, particles and frequently reused props.
- Keep distant traffic visual-only rather than full PhysX.
- Profile loaded Far-tier building collider cost because current streamer keeps them active.
- Limit dynamic lights and reflection probes; bake/static-light where practical.
- Profile CPU main thread, render thread, GPU, memory, garbage collection, physics, NavMesh and disk streaming separately.
- Do not claim a frame rate, memory budget or smoothness result until measured on named hardware with build settings recorded.

## 10. QA acceptance gates

1. Clean Package Manager resolution and script compilation in Unity 6000.7.1f1.
2. No missing script references, pink materials, missing textures or null required references.
3. All 657 sector JSON entries validated; all 657 prefabs baked and bound exactly once; no dangling GUIDs.
4. Building geometry fixture suite passes, followed by visual inspection of concave, multipart, courtyard, tall and boundary-crossing buildings.
5. Player walk/run/jump/camera/entry/exit and collision tests pass.
6. Every vehicle passes acceleration, braking, reverse, steering, suspension, collision, recovery and LOD tests.
7. Traffic and pedestrians spawn/despawn across sector boundaries without passing through buildings or falling through roads.
8. Day/night/rain/wet-road/water visuals agree across URP and physical devices.
9. Touch UI respects device safe areas and thumb reach.
10. Android and Windows builds launch the correct scene and load OSM data without Editor filesystem assumptions.
11. Sustained profiling meets the design targets or records an approved deviation.

## 11. Deferred stages (not implemented here)

1. Package/input/build foundation.
2. Building/world geometry verification and full sector prefab coverage.
3. Three environment art kits and original hero assets.
4. Player, camera, vehicles and interaction.
5. Traffic, pedestrians, weather, audio and city life.
6. Mobile/Windows optimization, profiling and release QA.

This document defines the proposed design only. It does not authorize implementation of later stages.
