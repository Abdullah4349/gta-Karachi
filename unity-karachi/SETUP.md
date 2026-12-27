# Karachi Streets — Unity setup and validation order

**Unity version:** 6000.7.1f1  
**Working branch:** feature/greater-karachi-osm-expansion  
**Project root:** unity-karachi/

This guide is the local Editor runbook for the committed implementation. The GitHub work was completed remotely; no Unity Editor compilation, Play Mode run, prefab generation, build or device test is claimed.

## Before opening the project

1. Pull the latest feature/greater-karachi-osm-expansion branch.
2. Open the unity-karachi folder in Unity 6000.7.1f1 and allow package resolution/import to finish.
3. Commit the branch before running the URP material migration. The migration changes project-owned material assets and Project/Quality rendering settings.
4. Keep the existing OSM sector manifest and generated sector prefabs intact. The Stage 2 audit is read-only; do not rebake the full city unless its diagnostics and source fixes justify it.

## Stage 0 — project and world wiring

Run these menu items in order:

1. Tools > Karachi > 1. Configure Physics Layers & Timestep
2. Tools > Karachi > 2. Generate Default ScriptableObject Assets
3. Tools > Karachi > 4. Repair Missing ScriptableObject References
4. Tools > Karachi > 5. Verify ScriptableObject References
5. Tools > Karachi > 6. Create & Bind World Streamer
6. Tools > Karachi > 7. Validate Sector Prefab Coverage

Resolve any missing profile references or sector coverage errors before moving on.

## Stage 1 — foundation and rendering

1. Tools > Karachi > Stage 1 > Finalize Legacy Content Cleanup
2. Tools > Karachi > Stage 1 > Verify Physics and Quality Configuration
3. Tools > Karachi > Stage 1 > Create World Scale Validation Scene
4. The world-scale validation scene generator also creates the traversal course. Inspect the ground, ramp, kerb, stairs, walls and slopes in the Hierarchy. It opens a separate test scene; reopen Assets/Scenes/Karachi_Main.unity after testing.
5. After committing, run Tools > Karachi > Stage 1 > Generate URP Quality Assets and Convert Materials.
6. Inspect the Scene and Game views immediately after URP migration. Check buildings, roads, water, sky, vehicles, shadows, UI and materials. If any asset is pink or incorrectly transparent, stop and fix it before building.

The URP tool creates Low/Medium/High/Ultra assets, converts supported Standard/Legacy materials and assigns per-quality pipelines. Standard Specular Setup materials are intentionally skipped and will be reported by the release audit.

## Stage 2 — building and OSM validation

1. Run Tools > Karachi > Stage 2 > Audit All Baked Building Colliders.
2. Review every error by its exact sector prefab path. The audit compares render/collision bounds and surface area; it does not modify or rebake any prefab.
3. If the audit identifies a mismatch, inspect the source building feature and the sector bake before rebaking only the affected content.
4. Use Tools > Karachi > 3. Open OSM Sector Baker Window only when a deliberate source/bake correction is required.

Do not interpret a successful bounds check alone as proof that every wall is complete. Review the new surface-area diagnostics as well.

## Stage 3 — original environment and vehicle assets

Run the generators in this order:

1. Tools > Karachi > 4. Generate Default Building Style Assets
2. Tools > Karachi > Stage 3 > Generate Original Street Prop Kit
3. Tools > Karachi > Stage 3 > Generate Original Traffic Vehicles
4. Tools > Karachi > Stage 3 > Generate Original Pedestrian Models
5. Tools > Karachi > Stage 3 > Generate Player Compact Vehicle Prefab
6. Tools > Karachi > Stage 3 > Generate and Attach Player Avatar
7. Tools > Karachi > Stage 3 > Generate Harbour Speedboat Prefab

For isolated vehicle tests, use Tools > Karachi > Generate Compact Test Vehicle and Tools > Karachi > Generate Harbour Speedboat Test Vehicle. The boat must be tested in the coastal-water mask; disembarkation is intentionally blocked until a dry shoreline point is found.

Inspect the generated meshes, silhouettes, scale, materials, colliders and animation before treating the art as final.

## Stage 4 — player, controls and UI

1. Tools > Karachi > Stage 4 > Generate and Assign Player Movement Profile
2. Tools > Karachi > Stage 3–7 > Install Advanced Player Systems
3. Tools > Karachi > Stage 3–7 > Audit Advanced Player Systems
4. Tools > Karachi > Stage 1 > Generate Controls Rebinding UI
5. Tools > Karachi > Stage 4 > Generate Mobile Touch Controls
6. Tools > Karachi > Stage 4 > Generate Title Screen
7. Tools > Karachi > Stage 4 > Generate HUD and Mobile Pause Button

The title screen and HUD share the dedicated KarachiRuntimeCanvas. Generate the controls panel before the title screen so its Controls/Rebinding button can open it. The mobile controls generator preserves an existing pause button if the touch Canvas is regenerated.

The advanced-player installer creates the advanced movement profile, traversal/vitality/ragdoll components, transform-rig Animator Controller and locomotion Blend Tree, foot/head pose assist, and camera collision/FOV support. It requires the generated KarachiPlayerAvatar child and a PlayerController in the open Karachi_Main scene. The advanced avatar remains a transform rig, not a retargetable skinned Humanoid model.

Test the title start/controls/exit buttons, pause/resume, rebinding, keyboard, gamepad and touch. The pause/settings controls are still owned by KarachiCameraRig; the generated mobile pause button opens that existing pause flow.

Test player walk/jog/sprint transitions, stamina depletion/recovery, jump height, vault landing clearance, kerb step offset, stair traversal, steep-slope sliding, foot alignment, head look, fall damage, armour absorption, ragdoll/get-up recovery, car door/seat sequence, low-speed exit, high-speed jump-out and camera target continuity.

## Stage 5 — city life

1. Tools > Karachi > Stage 5 > Setup City Life Systems
2. Verify traffic graph loading, pedestrian pool creation and runtime NavMesh generation only after entering Playing.
3. Test day/night, weather, radio, mute and master volume persistence.

Traffic and pedestrians are intentionally dormant while the title screen is active or the game is paused.

## Stage 6 — release checks and builds

1. Tools > Karachi > Stage 6 > Generate and Assign Streaming Profile
2. Tools > Karachi > Stage 6 > Set Product Name to Karachi Streets
3. Open Project Settings > Player > Identification and choose the developer/company name and a reverse-domain Android package identifier that you control. These values are deliberately not fabricated in the repository.
4. Tools > Karachi > Stage 6 > Run Project Release Audit
5. Resolve all errors and review warnings before building.
6. Tools > Karachi > Stage 6 > Build Windows Development
7. Tools > Karachi > Stage 6 > Build Android Development

The release audit checks URP assignments and renderer data, remaining built-in shaders, project identity, scene references, core systems and build-scene configuration.

## Local validation checklist

- [ ] Unity imports all packages and compiles with zero errors.
- [ ] Main scene opens and enters the title screen when generated.
- [ ] Start Free Roam enters Playing; traffic/pedestrians begin only then.
- [ ] Keyboard and gamepad movement, camera, interaction, pause and rebinding work.
- [ ] Mobile touch movement, camera-look, vehicle controls and pause button work on an Android device.
- [ ] Player locomotion matches the 4.6 m/s walk, 7.4 m/s sprint and 1.35 m jump profile; stamina drains and recovers.
- [ ] Player traverses kerbs, stairs, vaultable low walls and steep slopes without jitter or getting stuck.
- [ ] Tools > Karachi > Stage 3–7 > Audit Advanced Player Systems reports no missing references.
- [ ] Animator blend tree covers idle/walk/jog/sprint and start/stop/turn/jump/fall/land/get-up transitions.
- [ ] Foot alignment, head look and avatar pose remain stable on uneven terrain.
- [ ] Fall damage, armour absorption, knockout ragdoll and timed recovery/get-up work without joint explosions.
- [ ] Vehicle boarding approaches the door, opens/closes a named door pivot when available, and exits safely; high-speed exits apply an impulse.
- [ ] Camera shoulder framing, recentering, collision correction and speed-based FOV behave in narrow streets and while driving.
- [ ] Vehicle exits choose clear ground positions; blocked exits keep the camera on the vehicle.
- [ ] Boat boarding works; offshore disembarkation is blocked; dry-shore disembarkation works.
- [ ] The Stage 1 traversal fixture tests ramps, kerbs, stairs, walls and slopes.
- [ ] The world-scale comparison is reviewed before changing the authoritative scale factor.
- [ ] Stage 2 audits all manifest sectors and all available baked building prefabs without false positives.
- [ ] Building walls/roofs are complete; no invisible collision walls or missing collider faces remain.
- [ ] URP materials, sky, water, lighting, shadows and UI render correctly at all four quality levels.
- [ ] Traffic agents do not stop because of their own colliders; they maintain a speed-dependent following gap and brake smoothly behind obstacles/vehicles.
- [ ] Traffic junctions favor road continuity but still distribute turns; verify no repeated U-turn loops or dead-end pileups.
- [ ] Traffic following time, minimum gap, look-ahead and route bias are tuned through CityLifeProfileSO on desktop and mobile.
- [ ] Police pursuit targeting uses actual player car/boat speed and vehicle state; verify intercept, flank and search behavior at different speeds.
- [ ] Traffic and pedestrians navigate without crossing buildings or causing persistent jams.
- [ ] Audio mute, master volume and settings persist after restarting.
- [ ] Release audit passes; Windows and Android Development Builds complete.
- [ ] Android APK installs and is tested on the target phone; record measured FPS, memory and thermal behavior.

## Current limits

- Remote work has not executed Unity. Compilation, Play Mode, prefab generation, the complete 657-sector audit, Windows/Android builds and device profiling remain local validation tasks.
- The URP migration menu is committed but has not been run. The project remains on its current render pipeline until the menu is executed.
- The final company/developer display name and Android package identifier require the project owner's choice.
- The boat is a procedural test model and requires visual/physics review.
- The player Animator uses generated transform-pivot clips, not a skinned Humanoid Avatar; upgrade the art rig for retargeted animation and higher-fidelity foot IK.
- Player ragdoll colliders/joints and optional vehicle door-pivot animation require local Play Mode review and tuning.
- No FPS, build success or full-city audit result is claimed until measured locally.
- Traffic AI improvements use bounded NonAlloc sensing and configurable following behavior; they still need Play Mode validation against the actual vehicle collider layouts and road graph data.


### Additional city-life validation

- [ ] Pedestrians yield/flee from a fast-approaching player, recover to wandering after the configured panic interval, and never leave valid NavMesh surfaces.
- [ ] Tune pedestrian threat radius, flee distance, panic duration and sampling interval through CityLifeProfileSO.
- [ ] Vehicle collision damage progressively reduces acceleration and steering response without making the vehicle uncontrollable; repair restores full output.
- [ ] Assign an optional WindZone to KarachiSkyController and verify clear, haze and rain transitions; confirm the game remains functional when no WindZone is assigned.
- [ ] Verify compatible environment shaders respond to the weather-wind global and fog remains readable at dawn, noon, sunset and night.


### Additional performance and coastal validation

- [ ] Confirm pedestrian pool creation adds no more than one instance per frame and activates the completed pool using the current time/weather density.
- [ ] Disable/re-enable the PedestrianManager during pool creation and confirm no orphan coroutine or duplicate agents remain.
- [ ] Profile first-entry and sector-crossing frame times with desktop and mobile population budgets.
- [ ] Test the boat in clear, haze and rain; verify buoyancy and coastal shader waves remain visually synchronized.


### Multi-lane traffic validation

- [ ] Verify one-way OSM lane counts and road widths are valid before enabling automated passing.
- [ ] Confirm lane 0 remains the left-side travel lane and lane 1 is the right-side passing lane on one-way roads.
- [ ] Confirm an agent only changes right when its passing-lane SphereCast is clear, respects cooldown, and returns left after passing.
- [ ] Confirm two-way roads never use the passing-lane behavior and all traffic remains within the road corridor.


### Police roadblock validation

- [ ] At an elevated wanted level, fast vehicle pursuits can form a three-unit roadblock ahead of the player when sufficient separation exists.
- [ ] Units brake and rotate across the roadway without stacking; units beyond the first three continue flank/intercept behavior.
- [ ] Verify roadblocks do not form during foot pursuits, slow traffic or close-range engagements.
- [ ] Confirm roadblock behavior stops when the wanted level is cleared and does not leave persistent police blockers in free roam.

- [ ] Clear the wanted level while a roadblock is active; verify each participating cruiser returns to its original patrol position and heading.
