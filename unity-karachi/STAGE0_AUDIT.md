# Karachi Streets — Stage 0 Repository Audit

**Audit date:** 2026-12-27  
**Project:** unity-karachi/  
**Branch:** feature/greater-karachi-osm-expansion  
**Branch HEAD:** c8a60bb52295d963449791c74a1b3f836d8a0f88  
**Unity version:** 6000.7.1f1  
**Scope:** read-only audit. No source code, scene, prefab, asset, package or project setting was changed.

## 1. Executive assessment

The branch contains a substantial Greater Karachi OpenStreetMap import, sector-baking pipeline and procedural building system. It is not yet a complete, release-ready third-person free-roam game.

The primary blockers are:

- package manifest/lock divergence and missing AI Navigation/Addressables declarations;
- remote sector-prefab coverage far below the 657-sector source manifest;
- an empty build-scene list and a dangling sector-prefab GUID in the scene;
- missing production character, vehicle, landmark, animation and audio assets;
- gameplay, traffic, pedestrian, weather and audio systems that are not connected in the committed main scene;
- legacy Input polling despite the stated Input System requirement;
- mission/story/weapon systems that conflict with the approved game direction.

This audit describes the committed GitHub branch. It cannot inspect uncommitted local Unity files. It does not claim that Unity compiled, that Editor tests passed, or that any FPS target has been measured.

## 2. Repository inventory

The recursive Git tree contains 1,136 entries under unity-karachi/, including 1,101 files.

| File family | Count |
|---|---:|
| C# scripts | 55 |
| ShaderLab shaders | 2 |
| Assembly definitions | 11 |
| JSON files | 665 |
| GeoJSON files | 1 |
| Unity scenes | 1 |
| Prefabs | 20 |
| ScriptableObject/generated .asset files | 94 |
| Materials | 11 |
| Texture files | 13 |
| Model files: FBX/GLB/GLTF/OBJ/BLEND/DAE/3DS | 0 |
| Audio files: WAV/MP3/OGG/AIFF/FLAC | 0 |
| Animation/controller files | 0 |

The 20 prefabs comprise 19 coordinate-named Sector prefabs and one KarachiStructures prefab. The main scene serializes 20 sector-prefab bindings, so its binding list does not match the committed sector prefab files.

The 665 JSON files comprise 657 sector JSON files, three OSM root JSON files, one asset manifest, two package JSON files, one ProjectSettings scene-template JSON and one package settings JSON.

There is no unity-karachi/PROGRESS.md on either main or the audited feature branch. This task creates a new baseline; it is not a continuation of a previously existing progress document.

## 3. Road and building counts from JSON

The values below are from Assets/Karachi/Data/Osm/manifest.json and the sum of its 657 per-sector count records. They are not copied from a README.

| Feature | Distinct/source total in manifest | Sum of sector records |
|---|---:|---:|
| Roads | 102,944 | 115,414 |
| Buildings written | 136,617 | 136,617 |
| Buildings rejected for invalid geometry | 108 | — |
| Parks | 3,208 | 3,208 |
| Water polygons | 270 | 270 |
| Land-use polygons | 1,889 | 1,889 |
| Railways | 481 | 642 |
| Waterways | 1,065 | 1,579 |
| Coastline fragments | 97 | 261 |
| POIs | 39,980 | 39,980 |
| Sectors | 657 | 657 |

The road totals differ because the manifest records 102,944 distinct source road features and 115,414 clipped sector-road records/fragments. Railways, waterways and coastlines have the same source-feature/fragment distinction.

The manifest contains 657 unique sector keys and no duplicate sector keys. It records 136,617 written buildings, 108 invalid-geometry rejections and zero buildings omitted for another reason. The extraction metadata records 358 preserved inner rings.

Two sector JSON payloads, 0_0.json and 1_0.json, were opened to confirm the schema. Each has roads, buildings, parks, water, landuse, railways, waterways, coastlines and pois arrays. Building records include multipart parts with outer rings, optional holes and heightMeters.

**Verification boundary:** totals above are computed from the per-sector count records in the JSON manifest. The 657 individual sector payloads were not all downloaded and independently re-counted in this remote audit. The two opened payloads are schema samples, not proof that every sector array is valid. A local batch-validation pass should compare each manifest count with its actual JSON array length before a production bake.

## 4. Main scene connectivity

Committed scene: Assets/Scenes/Karachi_Main.unity.

The scene contains four named root objects: Main Camera, KarachiWorldStreamer, Directional Light and player.

| Scene object | Connected script | Finding |
|---|---|---|
| Main Camera | KarachiCameraRig | Connected and targets the player. |
| KarachiWorldStreamer | WorldStreamer | Connected; player and city database are assigned. |
| player | PlayerController | Connected; CharacterController is present. |

No GameBootstrap, KarachiSkyController, TrafficManager, PedestrianManager, KarachiAudioManager, HudController, PoliceDirector, MissionManager, KarachiRoadNavigator or KarachiMultiplayerClient component is serialized in this scene. Some could exist on other prefabs or be intended for later setup; this audit only records the committed main scene.

Additional connection gaps:

1. The player object is tagged Untagged. KarachiWorldMapSetup searches for the Player tag, so its automatic player assignment will fail unless the tag or manual references are corrected.
2. EditorBuildSettings.asset has an empty m_Scenes list. The scene exists but is not configured in the committed build-scene list.
3. No NavMeshSurface or baked NavMesh data was found in the committed scene. Pedestrian logic requires a valid NavMesh.
4. The scene camera uses the custom KarachiCameraRig; no Cinemachine camera component is serialized in the scene.
5. The scene has a directional light but no KarachiSkyController for day/night and rain.
6. No runtime Canvas, EventSystem, touch-control panel, HUD, map panel or audio-manager object appears in the scene YAML.
7. The scene has 20 serialized sector-prefab entries, but the branch contains 19 Sector_*.prefab files. One binding at coordinate (0,-4) uses GUID a4d250d85b9027a488857a296c5e6b4b, for which no matching sector-prefab .meta file exists in the audited branch tree. This is a remote Git issue, not a statement about the local Editor workspace.

## 5. Compile and package risks

No Unity compiler was run. These are static risks, not confirmed compile errors.

### Package manifest and lock mismatch

Packages/manifest.json and packages-lock.json disagree on several direct package versions:

| Package | Manifest | Lock |
|---|---:|---:|
| com.unity.burst | 1.8.18 | 2.0.0 |
| com.unity.cinemachine | 3.1.2 | 6.7.0 |
| com.unity.collections | 2.5.1 | 6.7.0 |
| com.unity.inputsystem | 1.11.2 | 6.7.0 |
| com.unity.mathematics | 1.3.2 | 1.4.0 |
| com.unity.render-pipelines.universal | 17.0.3 | 17.7.0 |
| com.unity.splines | 2.6.1 | 2.9.2 |
| com.unity.ugui | 2.0.0 | 2.7.0 |

The manifest does not declare com.unity.ai.navigation or com.unity.addressables. Both are part of the requested technology stack but absent from the direct dependencies.

The eleven assembly definitions appear to form a plausible layered architecture, and the Editor assembly is restricted to the Editor platform. Their declarations do not show an obvious circular dependency. Package-lock divergence still prevents treating the exact compile environment as reproducible until Unity Package Manager resolves a consistent graph.

### API and platform review

- The Editor smoke-test source uses SceneHandle.GetRawData() and SceneHandle.FromRawData(), rather than relying on the deprecated implicit conversion to int.
- The code uses Unity 6-era Rigidbody properties such as linearVelocity, linearDamping and angularDamping. This is consistent with the specified Editor generation but remains uncompiled here.
- Player, camera and vehicle input paths call legacy Input.GetAxisRaw, Input.GetKey or Input.GetMouseButton despite the Input System package and Input System assembly references. No InputActionAsset was found.
- GeoJsonLoader reads JSON via Application.dataPath and File.ReadAllText. That path must be validated in player builds; arbitrary files under the Editor Assets source tree are not a dependable runtime data-delivery strategy. Use an explicit StreamingAssets or Addressables provider.
- Audio and multiplayer clients default to localhost:3000. That is not a portable Android service address, and neither client is wired into the committed scene.
- URP shader compatibility, stripping and variants require Android and Windows player-build verification.

## 6. Runtime and gameplay defects/gaps

1. Traffic is not physics-driven. Traffic agents move and rotate Transforms directly instead of using the vehicle Rigidbody/WheelCollider model. Obstacle-mask defaults also require explicit assignment.
2. Pedestrians have no complete population path. PedestrianManager can toggle its internal list, but the reviewed class does not populate that list; it also requires NavMesh data absent from the scene.
3. City-life systems are disconnected. The scene has no manager/bootstrap wiring to build the traffic graph, spawn traffic, populate pedestrians, refresh density, attach audio or drive time/weather.
4. The road graph may be expensive to build. The navigator reads all sector road arrays and constructs a large graph before A* routing. It is not connected in the scene and needs phone profiling before automatic startup use.
5. Runtime JSON delivery is unresolved because the source loader assumes a filesystem directory rooted at Application.dataPath.
6. Tuning is spread across C# serialized fields and constants rather than configuration ScriptableObjects. This conflicts with the project rule for tunable values.
7. Building uniqueness is not established. Four categories, two base material variants and repeated procedural facade rules are a start, but do not guarantee distinct neighbouring massing, floor patterns, rooflines, shopfronts or authored landmarks.
8. Building topology is high-risk. Multipart footprints and courtyard rings are supported, but hole triangulation, roof closure, collision fidelity, LOD and sector-edge cases need the Editor fixture suite and visual inspection. The validation menu exists; no test result is available.
9. Far-tier collider cost needs measurement. WorldStreamer deliberately keeps colliders active for loaded Far sectors. This protects collision correctness but could become expensive across many loaded sectors.
10. The wet-road shader is a simplified hand-written URP forward pass and does not provide a complete URP Lit feature set such as the expected depth/shadow variants.
11. The coastal water shader is transparent with depth writes disabled. Shoreline sorting, transparency overlap, mobile fill-rate and boat/water agreement need scene-level checks.
12. No production character or vehicle models are committed. The Editor test hatchback is built from primitives and is a test fixture, not final art.
13. No audio or animation assets are committed. Audio manager fields exist, but clips, controller assets and character animation assets are absent.
14. The asset registry uses TypeScript-style /assets paths, whereas Unity textures are under Assets/Karachi/Textures. It is not an authoritative Unity import manifest without path normalization.
15. The map setup searches for a Player tag, but the scene player is Untagged.
16. GameBootstrap is not present in the scene, so its owned initialization will not occur unless another scene/prefab component handles it.
17. Mission/story systems remain in the code and ScriptableObject data, despite the mission-free brief.
18. The main scene is not in the build-scene list.
19. Multiplayer/audio proxy clients depend on a localhost service and are not required for the current single-player scope.
20. Vehicle IDs and dialogue contain familiar model-name references. Shipping names, silhouettes, liveries, signs and audio must be checked against the original-content rule.

## 7. Disposition of all 55 scripts

The following decisions are future recommendations only. Stage 0 did not modify any script.

| Script | Decision | Reason |
|---|---|---|
| Assets/Karachi/Scripts/AI/CityLifeAndDialogue.cs | FIX | Retain ambient schedule/dialogue; move tuning to assets and remove mission/story-specific lines. |
| Assets/Karachi/Scripts/AI/PoliceCruiserAI.cs | FIX | Retain only as optional ambient pursuit sandbox behaviour; replace transform-only movement with collision-aware navigation and profile tuning. |
| Assets/Karachi/Scripts/AI/PoliceDirector.cs | FIX | Separate optional free-roam law response from wanted/story assumptions; store tiers in a ScriptableObject. |
| Assets/Karachi/Scripts/AI/TrafficAndPedestrians.cs | REPLACE | Traffic movement is transform-driven and pedestrian population is incomplete. Replace with pooled, physics-aware traffic and complete NavMesh lifecycle. |
| Assets/Karachi/Scripts/Audio/KarachiAudioManager.cs | FIX | Keep the audio facade; supply original sounds and remove localhost-only runtime requirements. |
| Assets/Karachi/Scripts/Buildings/BuildingColliderBuilder.cs | KEEP | Useful separation between collision generation and render/facade geometry. |
| Assets/Karachi/Scripts/Buildings/BuildingFacadeBuilder.cs | FIX | Retain batching; add deterministic variation in facade kits, windows, doors, roof edges and shopfronts. |
| Assets/Karachi/Scripts/Buildings/BuildingGeometry.cs | KEEP | Strong neutral contract for multipart geometry and diagnostics. |
| Assets/Karachi/Scripts/Buildings/BuildingGeometryAdapter.cs | KEEP | Keep legacy/multipart conversion and centralized coordinate/height scaling. |
| Assets/Karachi/Scripts/Buildings/BuildingMeshBuilder.cs | FIX | Core generator is valuable but complex; verify topology, roof closure, collider and LOD on real data. |
| Assets/Karachi/Scripts/Buildings/BuildingPolygonSanitizer.cs | KEEP | Retain strict invalid-geometry rejection and diagnostics; extend regression coverage. |
| Assets/Karachi/Scripts/Buildings/BuildingStyleLibrarySO.cs | FIX | Expand archetypes and variation; centralize tunable values in authored assets. |
| Assets/Karachi/Scripts/Core/CityDatabaseSO.cs | FIX | Retain city data; remove mission/story ownership from free-roam database. |
| Assets/Karachi/Scripts/Core/DistrictConfigSO.cs | KEEP | Retain district bounds, naming and spawn configuration; validate coordinates. |
| Assets/Karachi/Scripts/Core/GeoProjection.cs | KEEP | Foundational projection and sector conversion; preserve scale/axis convention. |
| Assets/Karachi/Scripts/Core/KarachiCityDataDefaults.cs | FIX | Retain district/ambient seeds; remove story/mission seeds and real-brand wording. |
| Assets/Karachi/Scripts/Core/KarachiTypes.cs | FIX | Retain shared types; remove unused mission/combat types and normalize fictional vehicle identities. |
| Assets/Karachi/Scripts/Core/MissionSO.cs | DELETE | Mission-only asset conflicts with the approved mission-free game direction. |
| Assets/Karachi/Scripts/Core/SaveAndScalability.cs | FIX | Retain save/options foundation; remove mission-only fields and use versioned configuration assets. |
| Assets/Karachi/Scripts/Editor/BuildingColliderDebug.cs | KEEP | Useful Editor visualization that does not mutate collider state. |
| Assets/Karachi/Scripts/Editor/BuildingGeometryValidator.cs | KEEP | Keep as mandatory regression menu; run it and retain exact output. |
| Assets/Karachi/Scripts/Editor/KarachiBuildingStyleSetup.cs | FIX | Keep generation workflow; ensure generated assets are deterministic and not placeholder quality. |
| Assets/Karachi/Scripts/Editor/KarachiMehranTestVehicleSetup.cs | FIX | Keep only as an explicitly labelled physics test fixture; never ship primitive visuals. |
| Assets/Karachi/Scripts/Editor/KarachiMeshBuilders.cs | FIX | Keep Editor bake tooling; validate winding, normals, UVs, bends and temporary mesh lifetime. |
| Assets/Karachi/Scripts/Editor/KarachiScriptableObjectRepair.cs | KEEP | Retain as guarded recovery utility; never run automatically and preserve backups. |
| Assets/Karachi/Scripts/Editor/KarachiSectorPrefabBinder.cs | FIX | Keep coverage validation; fail on dangling GUIDs and require 657/657 before sign-off. |
| Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs | FIX | Keep setup generation; remove mission generation and centralize defaults in ScriptableObjects. |
| Assets/Karachi/Scripts/Editor/KarachiWorldMapSetup.cs | FIX | Keep optional map authoring tool; resolve player references and validate touch UI. |
| Assets/Karachi/Scripts/Editor/OsmSectorBakerWindow.cs | FIX | Keep data-to-prefab pipeline; require reproducible hashes, accurate counters and complete coverage. |
| Assets/Karachi/Scripts/Editor/WorldStreamerPlayModeSmokeTest.cs | KEEP | Keep the isolated sector lifecycle regression test and run it after streamer changes. |
| Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs | FIX | Keep as the composition root; connect only systems used by the free-roam scene. |
| Assets/Karachi/Scripts/Gameplay/KarachiCameraRig.cs | REPLACE | Replace with the requested Cinemachine 3 camera rig, retaining mouse and mobile look controls. |
| Assets/Karachi/Scripts/Gameplay/KarachiVehicleTestInteraction.cs | FIX | Upgrade test-only enter/exit interaction with ownership, safe exits and obstruction checks. |
| Assets/Karachi/Scripts/Gameplay/MissionAndWorldActivities.cs | FIX | Split and remove MissionManager/story flow; retain only approved free-roam activities/triggers. |
| Assets/Karachi/Scripts/Gameplay/PlayerController.cs | FIX | Retain third-person movement foundation; migrate to Input Actions and profile-based tuning; add robust grounding/animation. |
| Assets/Karachi/Scripts/Gameplay/WeaponSystem.cs | DELETE | Remove combat scope from the current vehicle-and-city-led brief unless a separate combat pillar is approved. |
| Assets/Karachi/Scripts/GeoOsm/GeoJsonLoader.cs | FIX | Keep parser; replace Editor-source filesystem assumptions with build-safe data provider. |
| Assets/Karachi/Scripts/GeoOsm/KarachiCoastalData.cs | FIX | Keep coastal query foundation; validate authored shoreline and water polygons against OSM source. |
| Assets/Karachi/Scripts/GeoOsm/KarachiStructuresData.cs | FIX | Keep structure definitions as data; validate positions, dimensions and road connections. |
| Assets/Karachi/Scripts/GeoOsm/OsmModels.cs | KEEP | Keep typed DTOs for current JSON shape; add schema/version validation compatibly. |
| Assets/Karachi/Scripts/GeoOsm/RoadGraph.cs | FIX | Keep layered graph/A*; validate connectivity, lane placement and full-network cost. |
| Assets/Karachi/Scripts/Networking/KarachiMultiplayerClient.cs | DELETE | Multiplayer is outside the approved single-player scope and currently depends on localhost. Revisit only after a separate scope decision. |
| Assets/Karachi/Scripts/UI/KarachiMapRouteGraphic.cs | KEEP | Keep lightweight route overlay for optional city map. |
| Assets/Karachi/Scripts/UI/KarachiRoadNavigator.cs | FIX | Keep optional navigation; make data loading incremental and route calculation cancellable. |
| Assets/Karachi/Scripts/UI/KarachiUiControllers.cs | FIX | Keep HUD/touch/minimap parts; remove mission UI and respect device safe areas. |
| Assets/Karachi/Scripts/UI/KarachiWorldMapController.cs | KEEP | Keep optional world map/markers; verify texture bounds and mobile interaction. |
| Assets/Karachi/Scripts/Vehicles/BoatBuoyancyController.cs | FIX | Keep boat physics concept; align buoyancy points, hull, water depth and profile values. |
| Assets/Karachi/Scripts/Vehicles/KarachiVehicleController.cs | FIX | Keep WheelCollider base; validate torque, brake, steering and gear edge cases; move tuning to profiles. |
| Assets/Karachi/Scripts/Vehicles/KarachiVehicleDefaults.cs | FIX | Migrate hard-coded specifications into VehicleProfileSO and replace real-brand/name references. |
| Assets/Karachi/Scripts/Vehicles/MotorcycleStabilizer.cs | FIX | Keep motorcycle-specific stability aid; test lean, low-speed balance and recovery. |
| Assets/Karachi/Scripts/Vehicles/VehicleInputAndTelemetry.cs | FIX | Keep shared telemetry/input contract; replace legacy polling with Input Actions and preserve touch bridge. |
| Assets/Karachi/Scripts/Vehicles/VehicleProfileSO.cs | KEEP | Retain as primary vehicle tuning asset and add data validation. |
| Assets/Karachi/Scripts/WorldStreaming/KarachiSkyController.cs | FIX | Keep day/weather system; centralize values in a SkyWeatherProfileSO and connect to scene. |
| Assets/Karachi/Scripts/WorldStreaming/OceanWaveSampler.cs | KEEP | Retain analytical water sampler and keep it synchronized with shader equations. |
| Assets/Karachi/Scripts/WorldStreaming/WorldStreamer.cs | FIX | Keep sector ownership model; restore full prefab coverage, then profile memory/collider cost/load spikes. |

**Disposition total:** Keep 13 · Fix 35 · Replace 2 · Delete 3.

## 8. Missing art and production assets

The Unity tree has zero model, audio and animation/controller files. The existing asset_manifest.json describes 25 assets: 12 marked available and 13 marked missing. Its /assets paths are TypeScript-style references, not Unity import paths.

| Required asset | Purpose | Triangle target | Texture target | Suggested Unity folder | Free licensed source to verify |
|---|---|---:|---:|---|---|
| Original compact hatchback, fictional Khyber 800 class | Player/traffic vehicle | 18k | 2K body atlas; 512–1K trim | Assets/Karachi/Art/Vehicles/Khyber800/ | Original Blender model; use only listing-specific CC0/CC-BY reference parts from Sketchfab. |
| Original Qingqi-type rickshaw | Karachi traffic/player vehicle | 16k | 1K–2K body/canopy atlas | Assets/Karachi/Art/Vehicles/Rickshaw/ | Original Blender model; verify each downloaded component licence. |
| Original commuter motorcycle | Two-wheel traffic/player vehicle | 12k | 1K atlas | Assets/Karachi/Art/Vehicles/CommuterBike/ | Original Blender model; generic CC0/CC-BY components only. |
| Original decorated city coach | Distinctive traffic vehicle | 28k | 2K livery atlas | Assets/Karachi/Art/Vehicles/CityCoach/ | Original body and artwork; CC0 material surfaces from ambientCG. |
| Original mid-size sedan | Civilian traffic/player vehicle | 22k | 2K atlas | Assets/Karachi/Art/Vehicles/SedanA/ | Original non-brand-identifiable Blender model. |
| Original sport sedan | Rare civilian traffic/player vehicle | 24k | 2K atlas | Assets/Karachi/Art/Vehicles/SedanB/ | Original non-brand-identifiable Blender model. |
| Original small hatchback | Civilian traffic/player vehicle | 18k | 2K atlas | Assets/Karachi/Art/Vehicles/HatchbackB/ | Original Blender model. |
| Original street motorcycle | Civilian traffic/player vehicle | 14k | 1K atlas | Assets/Karachi/Art/Vehicles/StreetBike/ | Original Blender model. |
| Player character rig | Third-person avatar | 9k | 2K body/clothing atlas | Assets/Karachi/Art/Characters/Player/ | Original rig/model and authored clips. |
| Male pedestrian base | Ambient population | 5.5k | 1K atlas | Assets/Karachi/Art/Characters/Pedestrians/Male/ | Original character; modular clothing variation. |
| Female pedestrian base | Ambient population | 5.5k | 1K atlas | Assets/Karachi/Art/Characters/Pedestrians/Female/ | Original character; modular clothing variation. |
| Empress Market-inspired landmark | City landmark/skyline anchor | 45k hero, with lower LODs | 2K–4K atlas | Assets/Karachi/Art/Landmarks/MarketHall/ | Original reconstruction; CC0 materials from Poly Haven. |
| Karachi coastal HDRI | Lighting/reflections | 0 | 2K–4K HDR | Assets/Karachi/Art/Lighting/HDRI/ | Poly Haven CC0 HDRIs. |

Additional environment assets required: Urdu/English sign atlas, shop shutters, awnings, utility poles/cables, street lamps, bollards, barriers, bus stops, kiosks, chai stalls, rooftop water tanks, AC units, boundary walls, balconies, street trees, containers, cranes, fishing boats, beach dressing, traffic signals, pedestrian animation set, original engines/horns/ambience.

Licence sources: Poly Haven states HDRIs, textures and models are CC0; ambientCG states downloadable assets are CC0. Sketchfab supports multiple licence classes. Use only individually downloadable CC0 or permitted CC-BY items, record author/source/licence and attribution, and avoid NC/ND/editorial restrictions in a commercial game. A free download label alone is not a licence.
- https://polyhaven.com/license
- https://docs.ambientcg.com/license/
- https://www.sketchfab.com/blogs/community/refine-downloadable-model-searches-with-new-license-filters/
- https://sketchfab.com/developers/download-api/guidelines

### Import defaults

- Meshes: true world scale; model scale factor 1; validate up/forward axes; mesh compression where visually safe; Read/Write only when runtime processing needs it; collision mesh separate from render mesh.
- Characters: Humanoid rig for human actors; explicit root-motion policy; consistent avatar mapping; remove unused bones in mobile LODs.
- Textures: sRGB albedo/emissive; linear data for normals/masks; mipmaps for world surfaces; anisotropic filtering 2–4 on roads/ground; ASTC 6x6 candidate for Android and BC7/BC5 for Windows.
- Texture sizes: 2K heroes; 1K medium props/building kits; 512 small props/LOD atlases; no unreviewed 8K imports to mobile.
- Audio: mono for positional clips when suitable; compressed formats chosen by sound type; validate loops.
- Attribution: maintain a third-party asset register with exact source, download date, author, licence and attribution.

## 9. Top 15 risks and fixes

| # | Risk | Priority | Fix/exit condition |
|---:|---|---|---|
| 1 | Remote branch contains 19 sector prefabs for 657 manifest sectors; scene also has one dangling binding at (0,-4). | Critical | Rebake all sectors; require 657 unique prefab bindings, zero missing/extra/duplicate, zero dangling GUIDs. |
| 2 | Build scene list is empty. | Critical | Add Karachi_Main.unity to build configuration and verify player launch on both platforms. |
| 3 | Manifest/lock versions conflict; AI Navigation and Addressables are absent. | Critical | Resolve a Unity 6000.7.1f1-compatible package set and commit a clean lockfile. |
| 4 | Input implementation still polls legacy Input; no InputActionAsset exists. | High | Implement shared Input Actions for keyboard, gamepad, camera, vehicle and touch. |
| 5 | Runtime OSM JSON loading assumes Application.dataPath. | Critical | Use StreamingAssets/Addressables provider and test packaged builds. |
| 6 | Thirteen hero assets are missing; no models/audio/animation assets are committed. | Critical | Produce original vehicles, characters, landmarks, audio and animation; remove primitive test art from shipping scenes. |
| 7 | Main scene is only camera/player/light/streamer; core systems are unconnected. | Critical | Add explicit composition root and validate required references at startup. |
| 8 | Pedestrians need NavMesh but AI Navigation and baked data are absent. | High | Add AI Navigation, bake streamed areas and implement pooled agent lifecycle. |
| 9 | Traffic movement is transform-driven and obstacle-mask-dependent. | High | Replace with collision-aware, pooled traffic and lane/intersection logic. |
| 10 | Full-city graph creation/A* can cause startup or frame spikes. | High | Build offline/incrementally, cap work per frame and profile memory/route time on Android. |
| 11 | Building topology/roof/collider/LOD pipeline is unverified. | Critical | Run fixtures, rebake and inspect irregular/courtyard/tall/sector-edge cases in Unity. |
| 12 | Neighbour building repetition remains likely with current limited categories/variants. | High | Add deterministic per-building shape grammar, facade kits, roofs, palettes and neighbour-similarity audit. |
| 13 | Tunables are spread across scripts rather than ScriptableObjects. | High | Create central player/camera/vehicle/building/traffic/weather/streaming profiles. |
| 14 | Custom wet-road and transparent-water shader paths are simplified. | High | Verify URP shadow/depth/fog variants, transparency sorting, mobile fill-rate and stripping. |
| 15 | Mission/story/weapon and real-brand concepts remain in code/data. | High | Remove mission/story architecture; decide separately on ambient police behaviour; rename and redesign all content to be original. |

## 10. Verification gates

These have not been executed through the remote repository connection.

1. Open the branch in Unity 6000.7.1f1; let Package Manager resolve and scripts compile.
2. Resolve package mismatch before accepting compile status.
3. Clear relevant Console errors and record platform defines.
4. Run Tools > Karachi > 8. Validate Building Geometry Pipeline and save exact output.
5. Bake all manifest sectors; run Tools > Karachi > 7. Validate Sector Prefab Coverage; require 657/657.
6. Run Tools > Karachi > 9. Run Sector Streaming Cycle Test (Play Mode); save final output.
7. Inspect player/camera, entry/exit, collision against buildings/roads/parks/flyovers and sector borders.
8. Test Input Actions and touch controls on a physical Android device; test keyboard/gamepad on Windows.
9. Profile sustained frame time, memory, draw calls, batches, colliders, NavMesh agents, garbage collection and streaming on a named Android device. Do not report FPS until measured.

## 11. Stage 0 outcome

No implementation code, scene, prefab, material, mesh, texture, package or project setting was changed. DESIGN.md and PROGRESS.md are created alongside this audit. Compile, Play Mode, visual, physical-device and profiling checks remain unverified. Stage 1 must wait for user approval of DESIGN.md and PROGRESS.md.
