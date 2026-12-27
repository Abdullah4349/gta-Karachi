# Karachi Streets — Progress

**Last updated:** 2026-12-27  
**Unity project:** unity-karachi/  
**Audit branch:** feature/greater-karachi-osm-expansion  
**Audited HEAD:** 0d9ab95a762e20f38ce443e9c91cb6f9e3aad43f  
**Unity editor recorded in project:** 6000.7.1f1

## Project direction

Third-person, single-player open-world free roam in Karachi for Android and Windows. No missions and no story. Game names, vehicle identities, signs, models, audio and other content must be original. No GTA content and no real vehicle brands.

## Stage status

| Stage | Status | Notes |
|---|---|---|
| Stage 0 — Audit and design | Approved by user | DESIGN.md and STAGE0_AUDIT.md reviewed and approved on 2026-12-27. |
| Stage 1 — Package/input/build foundation | Implementation pass complete — final local validation pending | Central game state/bootstrap, Input System actions and rebinding, legacy mission cleanup, explicit physics matrix, named quality mapping, dev console and world-scale/physics fixtures are implemented. Windows/Android builds and end-of-stage QA remain pending. URP is not activated because the current project has no pipeline asset and its existing materials use built-in shaders. |
| Stage 2 — Building/world pipeline verification | In progress — full-data audit tooling added; Editor execution pending | Read-only audit checks every manifest sector payload, feature counts, geometry topology and baked prefab coverage. Run in Unity before rebaking or changing world assets. |
| Stage 3 — Environment art and original assets | In progress — facade detail pass, seven-prefab street prop kit, three original animated pedestrian prefab generators and four original ambient traffic vehicle prefab generators implemented; generated assets/visual review and vehicle assets pending | Original procedural pedestrian models use NavMeshAgent and limb animation; player/traffic vehicle art remains. |
| Stage 4 — Player, camera and vehicle feel | In progress — movement profiles, handling profiles, mobile controls and boat interaction implemented; physical/animation review pending | Remaining: tune per vehicle archetype, validate exit placement, add/assign animation assets, and inspect on-foot/vehicle camera behavior in Play Mode. |
| Stage 5 — Traffic, pedestrians, weather, audio and city life | In progress — bounded traffic/pedestrian pools, runtime NavMesh streaming and scene setup implemented; audio clips, scale-safe traffic activation and local validation pending | Pedestrian factory and NavMesh updater are committed; run their Editor menus before enabling the population. |
| Stage 6 — Performance, platform QA and release hardening | In progress — runtime road packaging, streaming/collision/quality budgets, release audit and Development Build menus implemented; builds/profiling pending | Run the local release audit, build Windows/Android, verify generated StreamingAssets and profile representative devices. |

## All-stage implementation authorization

The user explicitly authorized proceeding through **all remaining stages** on 2026-12-27 while temporarily away from the PC, with local testing deferred until they return. Work is to proceed sequentially through Stages 1–6, preserving earlier validated world/building/sector work. This authorization permits implementation; it does not permit claiming local Unity compilation, visual inspection, device testing or performance results that have not occurred.

## Stage 0 completed

- Inventoried the audited Unity branch tree: scripts, shaders, assembly definitions, JSON, GeoJSON, scenes, prefabs, materials and textures.
- Read package manifest and lockfile and recorded direct dependency version differences.
- Reviewed source across gameplay, AI, buildings, core, Editor tooling, OSM, networking, UI, vehicles, audio and world streaming.
- Inspected serialized main scene objects and script references.
- Summed per-sector feature counters from the OSM manifest JSON and distinguished source roads from clipped sector fragments.
- Reviewed the asset manifest and listed the 13 missing assets.
- Recorded Keep/Fix/Replace/Delete decisions for all 55 C# scripts.
- Prepared the design specification and top-15 risk register.

## Open Stage 0 findings

- Audited remote branch: 19 sector prefab files for 657 manifest sectors. The main scene serializes 20 sector-prefab entries, including one dangling GUID at coordinate (0,-4).
- EditorBuildSettings.asset has an empty scene list.
- Package manifest and lockfile versions disagree; AI Navigation and Addressables are not declared.
- No model, animation/controller or audio source files are committed in the Unity tree.
- Several gameplay systems are not connected to the committed main scene.
- The individual arrays in all 657 sector JSON payloads have not been independently re-counted. Current aggregate values come from per-sector count records in manifest.json.
- No Unity compilation, Editor menu test, Play Mode test, physical Android/Windows test or performance measurement has been performed by this remote audit.

## Stage 0 file changes

**New files**
- unity-karachi/DESIGN.md
- unity-karachi/STAGE0_AUDIT.md
- unity-karachi/PROGRESS.md

**Modified files:** None.  
**Deleted files:** None.  
**Code changes:** None.  
**Scene/prefab/asset/package changes:** None.

## Stage 0 exit gate

Stage 0 was approved by the user on 2026-12-27. Stage 1 is authorized to proceed.

## Next-stage proposals (not implemented)

1. Resolve package versions, add AI Navigation/Addressables where required, establish Input Actions and add the main scene to build settings.
2. Reconcile the local Unity workspace with the remote branch; rebake/validate all 657 sectors and repair the dangling scene reference.
3. Verify the procedural building pipeline and create original Karachi-specific environment, character, vehicle, landmark and audio assets.


## Stage 1 — Technical foundation

**User approval:** Stage 0 approved on 2026-12-27.

### Phase 1 — Read-only baseline inspection (completed)

Inspected the approved feature branch directly on GitHub:

- Unity editor version is recorded as 6000.7.1f1.
- `Packages/manifest.json` and `Packages/packages-lock.json` disagree on several direct dependency versions (Burst, Cinemachine, Collections, Input System, Mathematics, URP, Splines and uGUI). The lock file also marks several Unity 6.7 packages as built-in.
- Unity documentation states that Package Manager generates and maintains `packages-lock.json`; it must not be hand-edited. A local Package Manager resolution and Console inspection are required before choosing a safe manifest change.
- `ProjectSettings/EditorBuildSettings.asset` has an empty `m_Scenes` list, so the committed main scene is not configured for builds.
- `Assets/Scenes/Karachi_Main.unity` contains the player object tagged `Untagged`; the Stage 0 audit records that map setup searches for the `Player` tag.
- `ProjectSettings/ProjectSettings.asset` records `activeInputHandler: 2` (Both). The inspected player and camera scripts still call legacy `UnityEngine.Input` APIs. Input Actions migration is deferred until existing controls and virtual-input paths are fully mapped.
- The main scene and WorldStreamer source were inspected. Do not rewrite scene composition or sector bindings during this phase.

### Phase 1 findings / constraints

1. Do not manually edit `packages-lock.json`.
2. Do not blindly upgrade packages or add AI Navigation/Addressables until the local Editor confirms current resolution state and actual runtime dependency needs.
3. Do not add the main scene to build settings until its missing/dangling sector references and scene startup requirements are reconciled.
4. Do not change the Player tag until confirming all tag-based lookups and serialized references.
5. The first targeted fix is committed: `ProjectSettings/TagManager.asset` now defines the `Player` tag, and `Assets/Scenes/Karachi_Main.unity` assigns that tag to the player GameObject. These related edits were made together as a two-step fix.
6. No Unity compilation, Play Mode test, Android build, or Windows build has been run remotely. These require the user's local Unity Editor/toolchain.

### Next action — local validation gate

Open the project in Unity 6000.7.1f1, allow Package Manager resolution to finish, then provide:
- the complete Console errors (if any);
- Package Manager > In Project package status, especially errors for the listed mismatched packages;
- confirmation whether `Karachi_Main.unity` opens without missing scripts or package errors.

Do not click Update All, Reset Packages to Defaults, delete `packages-lock.json`, or change package versions yet.



### Phase 1 — Targeted scene identity fix (committed; validation pending)

**Problem verified:** `ProjectSettings/TagManager.asset` had an empty `tags` array. `Player` existed only as a physics layer (not a tag). The `player` GameObject in `Karachi_Main.unity` was serialized as `Untagged`. This does not satisfy code paths that search using the `Player` tag.

**Changes committed:**
- `unity-karachi/ProjectSettings/TagManager.asset`: added the `Player` tag. Existing layers were left unchanged.
- `unity-karachi/Assets/Scenes/Karachi_Main.unity`: changed only the `player` GameObject tag from `Untagged` to `Player`. No transform, component, reference or sector binding was modified.

**Commits:**
- `39f4c6f` — `fix(unity): define missing Player tag`
- `fe1588c` — `fix(scene): assign Player tag to player object`

**Validation required locally:** Unity must import the updated TagManager and scene. Confirm the project opens without tag errors, the player GameObject Inspector displays Tag = Player, and the existing map/player auto-discovery no longer logs a missing-tag error. This remote change has not yet been compiled or tested in Play Mode.

### Remaining Stage 1 work (not yet changed)

- Package dependency reconciliation; wait for local Package Manager evidence and do not hand-edit the lock file.
- Confirm all 657 scene sector bindings resolve to real prefab assets in the local workspace and on the branch.
- Repair any missing prefab references before enabling the main scene in build settings.
- Add `Karachi_Main.unity` to the build scene list only after scene integrity and startup validation.
- Input System migration only after current keyboard/mouse and virtual-touch input paths are mapped.


### Phase 2 — Unity 6.7 Package Manager inspection (local screenshot evidence)

The user inspected Project > All Packages in Unity 6000.7.1f1 and confirmed the installed package list is visible and no Console errors are reported.

Observed editor-provided/core package versions include Cinemachine 6.7.0, Collections 6.7.0, Input System 6.7.0, Mathematics 1.4.0 and uGUI 2.7.0. URP is shown in the 17.7 line. Splines 2.9.2 is shown as installed. The Package Manager search for “Burst” does not show a separate Burst entry; it surfaces Collections because its description mentions Burst.

**Interpretation:** this is expected for Unity 6.7, not proof that Burst is missing. Unity 6.6 made Burst a built-in Editor/Engine module; Unity 6.7 makes the Input System a core package; Cinemachine is also a core package from Unity 6.6; Collections and Mathematics are core packages, and URP/uGUI are documented as core packages for 6000.7. Core package versions are fixed alongside the Editor. Do not install a separate Burst package or attempt to downgrade these core package versions based only on the older manifest declarations.

Official references:
- Unity 6.6: Burst is a built-in module — https://docs.unity.com/en-us/engine/6000.7/manual/whats-new/unity66
- Unity 6.6: Cinemachine is a core package — https://docs.unity.com/en-us/engine/6000.7/manual/whats-new/unity66
- Unity 6.7: Input System is a core package — https://docs.unity.com/en-us/engine/6000.7/manual/whats-new/unity67
- Unity 6.7: Core packages ship with the Editor and cannot be version-selected — https://docs.unity.com/en-us/engine/6000.7/manual/packages-list/packages-all/pack-core
- Unity 6.7: Mathematics is a built-in module — https://docs.unity.com/en-us/engine/6000.7/manual/whats-new/unity65

**Still pending:** inspect AI Navigation and Addressables usage/availability, and decide whether obsolete core-package references should be removed from the manifest. No package manifest or lock-file changes have been made. The local screenshot evidence indicates Package Manager has loaded these packages; it does not replace a player build or Play Mode test.


### Additional dependency usage check

A repository-wide GitHub code search for `NavMeshSurface`, `Unity.AI.Navigation`, `Addressables` and `AssetReference` found no runtime/editor source references to those APIs. The pedestrian implementation does require Unity's `NavMeshAgent`, which is provided by the built-in AI module already present in the manifest. The README describes AI Navigation as an intended package and Addressables as optional future streaming support; the WorldStreamer currently uses directly serialized prefab references.

**Decision:** do not add AI Navigation or Addressables during this foundation pass merely to match the README. Revisit AI Navigation when implementing and validating a NavMesh baking workflow, and Addressables only when a real asset-delivery/streaming design requires them.


### Phase 3 — Main scene build registration (committed; local Build Profiles check pending)

Re-audited the current feature branch after the user's earlier sector-generation commits (the Stage 0 audit's prefab counts describe an older branch head and are no longer current):

- OSM manifest: 657 unique sectors.
- Current scene `Karachi_Main.unity`: 657 unique serialized sector-coordinate entries.
- Current repository: 657 `Sector_*.prefab` files with 657 unique sector coordinates.
- Coordinate comparison: no manifest/scene mismatches, no scene/prefab coordinate gaps, and no extra sector coordinates.

**Change committed:** `ProjectSettings/EditorBuildSettings.asset` now enables `Assets/Scenes/Karachi_Main.unity` in the global scene list, using the scene GUID from its `.meta` file. Existing build-settings config objects were preserved.

**Commit:** `6183aa6` — `fix(build): add Karachi main scene to build list`.

**Local validation required:** Pull the branch, open File > Build Profiles, and verify that the global Scene List shows `Karachi_Main` enabled. Check whether any custom build profile overrides the global scene list; if so, its profile-specific Scene List must also include the main scene. Then run a Development Build for Windows first, followed by Android after Windows build validation. No player build was run remotely.

Reference: Unity 6.7 documents the Scene List in File > Build Profiles; platform profiles use the global scene list unless a custom build profile supplies its own Scene List: https://docs.unity.com/en-us/engine/6000.7/manual/building-and-publishing/build-settings/build-profile-scene-list


### Phase 4 — Captured mouse look and pause menu (committed; local validation pending)

**Change committed:** `KarachiCameraRig.cs` now captures and hides the mouse during gameplay, uses mouse movement for continuous third-person camera look, and releases/shows the cursor while paused. Pressing Escape opens the pause menu; pressing Escape again resumes, or returns from Settings/Credits to the pause menu first.

The pause menu currently provides:
- Resume game.
- Settings: mouse sensitivity, vertical mouse inversion, master volume, and fullscreen/windowed mode. These values are persisted with PlayerPrefs.
- Credits, including OpenStreetMap contributor attribution.
- Quit to desktop.

The menu uses Unity IMGUI and is hosted by the existing Main Camera component, so no Canvas, EventSystem, or additional scene object is required. Existing player, camera target, and world-streamer scene references are unchanged.

**Commit(s):** `d88f602` — `feat(gameplay): add captured mouse look and pause menu`; `ee04f94` — `fix(ui): restore saved fullscreen setting on launch`.

**Local validation required:** Pull the branch, allow Unity to recompile, confirm no C# errors, then make a fresh Windows Development Build. Verify mouse look/cursor capture, Escape pause/resume, clickable settings and credits, volume/sensitivity persistence after relaunch, fullscreen switching, and Quit to Desktop. These changes have been committed remotely but have not yet been compiled or tested in the local Unity Editor or standalone player.


### Phase 5 — Foundation configuration review (2026-12-27; local compile evidence requested)

Read-only review of the current remote branch configuration:

- `ProjectSettings/TimeManager.asset` stores the fixed timestep as a rational value (2822399 / 141120000 seconds), equivalent to approximately 0.019999993 seconds and therefore effectively the requested 0.02 seconds. Confirm the displayed value in the local Editor after import.
- `ProjectSettings/DynamicsManager.asset` has an all-enabled layer collision matrix (`0xff...` across the serialized matrix). The intended explicit collision matrix is not yet configured.
- `ProjectSettings/ProjectSettings.asset` retains `activeInputHandler: 2` (Both). The legacy Input Manager configuration remains present; the approved Input System action-map design and runtime migration are not complete.
- The earlier Stage 1 commits for the Player tag, global main-scene build registration, captured mouse look and pause menu remain present in this branch. They still require local compile/Play Mode validation.
- The game-state/bootstrap architecture, removal of mission/reward systems, input action maps and rebinding, quality-tier pipeline, test-scene generator and development-only console remain outstanding Stage 1 work. Do not start these changes until the current local compilation state is known.

**Current gate:** awaiting the user's current Unity Console output (all red errors, if any), Package Manager > In Project status, and confirmation that `Karachi_Main.unity` opens without missing scripts. This remote review did not run Unity, compile scripts, build a player, execute Play Mode tests or measure performance.

**Changes in this phase:** `PROGRESS.md` documentation only. No C# source, scene, prefab, package manifest/lockfile, project setting or asset was modified.


### Phase 6 — User-reported clean Console (2026-12-27)

The user reports that the Unity Console currently shows **no errors**. This clears the immediate Console-error gate by user report.

**Verification boundary:** this is not an independently captured Console log and does not establish that the main scene has been opened successfully, that Play Mode is error-free over time, or that Windows/Android builds run. Those remain separate verification steps.

**Code/settings changes:** none. This entry records the user's validation report only.


### Phase 7 — User-confirmed main-scene Play Mode check (2026-12-27)

The user confirms that `Karachi_Main` opens and enters Play Mode successfully without errors.

**Verification boundary:** recorded as a user-reported Editor check. No video, Console export, automated test result or standalone build log was supplied. This does not verify Windows player build, Android player build, long-duration runtime stability or measured performance.

**Implementation gate:** the immediate scene-open/Play Mode smoke-check gate is cleared by user report. Continue Stage 1 by inspecting all existing systems and dependencies before modifying source. Preserve the approved building geometry and sector streaming work. No gameplay code or project settings were changed in this phase.


### Phase 7 — User-reported main-scene Play Mode validation (2026-12-27)

The user confirms that `Karachi_Main` opens and enters Play Mode successfully without errors.

**Verification boundary:** this is a user-reported Editor check. It does not yet verify a sustained session, the requested systems, a Development Build, or an Android device build. No script or scene changes are made by this entry.

**Stage 1 next implementation review:** trace current runtime startup, game state ownership, input consumers, mission/reward UI and world-scale conversion before deleting or replacing any connected systems.


### Phase 8 — Remove legacy mission and reward content (repository implementation committed; local Editor validation pending)

**Scope completed in source and asset files:**
- Removed `MissionManager`, mission checkpoint progression and mission completion rewards.
- Removed stunt-jump rewards, speed-trap rewards and cash-pickup scripts/data.
- Removed mission category/checkpoint/pickup/stunt/speed-trap data types and city database fields.
- Removed mission progress from the HUD and mission wiring from `GameBootstrap`.
- Removed mission/reward seed generation from the Editor asset generator.
- Removed mission-specific ScriptableObject repair/verification paths.
- Removed the six legacy mission ScriptableObject assets, their metadata, the `MissionSO` script and its metadata, and the obsolete Missions folder metadata.
- Replaced NPC chatter that referred to mission tasks, cash deliveries, speed cameras and real vehicle brands with ambient Karachi street dialogue.
- Removed the taxi fare completion counter and mission/pickup/reward save records.

**Preserved intentionally:**
- The wallet balance remains because the existing `RepairBay` still uses it; the wallet HUD remains too. This pass does not silently change the repair-cost mechanic.
- Existing vehicle unlock/customization data, graphics/time/weather settings, NPC contacts, neighborhoods, districts, landmarks, respawn points and the `LifeStateManager` remain.
- `SaveData.CurrentVersion` is now 3. The existing `karachi_save_v2.json` filename is retained so current wallet, vehicle and settings data can still be read; obsolete JSON fields are ignored by the updated type.

**Editor database migration menu added to an existing Editor script:**
- `Tools > Karachi > Stage 1 > Finalize Legacy Content Cleanup`
- It asks for confirmation, marks the current city database dirty, saves and force-reserializes it using the new schema, and removes the legacy Missions folder if it is still present. This is required to strip legacy serialized mission and NPC `missionId` fields from the existing `KarachiCityDatabase.asset` YAML.

**Changed files:**
- `Assets/Karachi/Scripts/Core/CityDatabaseSO.cs`
- `Assets/Karachi/Scripts/Core/KarachiCityDataDefaults.cs`
- `Assets/Karachi/Scripts/Core/KarachiTypes.cs`
- `Assets/Karachi/Scripts/Core/SaveAndScalability.cs`
- `Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs`
- `Assets/Karachi/Scripts/Gameplay/MissionAndWorldActivities.cs` (now contains only life-state and repair-bay behavior)
- `Assets/Karachi/Scripts/UI/KarachiUiControllers.cs`
- `Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs`
- `Assets/Karachi/Scripts/Editor/KarachiScriptableObjectRepair.cs`
- `Assets/Karachi/Scripts/AI/CityLifeAndDialogue.cs`

**Deleted files:**
- `Assets/Karachi/Scripts/Core/MissionSO.cs` and its `.meta`
- All six files under `Assets/Karachi/ScriptableObjects/Missions/` and each corresponding `.meta`
- `Assets/Karachi/ScriptableObjects/Missions.meta`

**Verification performed on the remote branch:**
- The remote Unity Scripts tree contains no MissionSO source/assets or Missions folder metadata.
- The ten changed C# files were re-read and scanned; no references remain to the removed mission, pickup, stunt, speed-trap, taxi-fare or mission-save symbols.
- No scene or sector prefab file was edited.
- The user's earlier clean Console and Play Mode reports predate this code change. This phase has **not** yet been compiled or run in the local Unity Editor.

**Local validation gate before proceeding:**
1. Pull the latest `feature/greater-karachi-osm-expansion` branch and allow Unity 6000.7.1f1 to recompile.
2. Run `Tools > Karachi > Stage 1 > Finalize Legacy Content Cleanup` once and accept its confirmation.
3. Run `Tools > Karachi > 5. Verify ScriptableObject References`; confirm the city database and seven district assets load.
4. Open `Karachi_Main`, enter Play Mode and confirm the streamed world, player, camera and driving remain functional with no Console errors.
5. Confirm there are no missing-script warnings, mission UI references or Mission ScriptableObject assets.

**Remaining Stage 1 work (not implemented in this phase):** centralized boot/loading/title/playing/paused state and events; remove scattered runtime `FindObject` lookups; Input System action maps and rebinding; explicit physics collision matrix; URP Low/Medium/High/Ultra quality assets; world-scale test-street comparison; Editor-generated physics test scene; development-only console; Windows and Android device builds. No later stage has been started.


### Phase 8 local validation update — 2026-12-27

The user reports **zero Unity Console compile errors** after pulling the Stage 1 legacy content cleanup changes.

**Verification boundary:** compile errors are clear according to the user's local Editor check. The one-time city database reserialization menu, ScriptableObject reference verification, missing-script check, and `Karachi_Main` Play Mode regression test are still pending. Do not mark Phase 8 fully validated until those checks are reported.


### Phase 8 final Editor validation — 2026-12-27

The user confirms that the ScriptableObject reference verification and `Karachi_Main` Play Mode regression check both pass, with no errors or Missing Script warnings reported.

**Verification boundary:** this is a user-reported local Unity Editor result. It clears the Phase 8 Editor validation gate, but does not establish Windows or Android standalone build success, device compatibility, sustained-session stability or measured performance. No additional code or asset changes are implied by this validation report.

**Next Stage 1 work:** review and implement the next approved foundation task only after tracing current runtime dependencies. Preserve the validated scene, building geometry and 657-sector streaming setup.


### Phase 9 — Centralized runtime session state (implemented; end-of-stage validation deferred)

**Implementation:**
- Added `GameStateService` as the single source of truth for Booting, Loading, Title, Playing and Paused states. The existing enum numeric values for Title, Playing and Paused are preserved.
- Centralized all global `Time.timeScale` changes in the state service. It resets cleanly for a new Play session, including when Unity domain reload is disabled.
- Reworked `GameBootstrap` into the scene composition root: it loads the save, applies graphics settings, wires the serialized world/player references, refreshes the streamer, and then enters Playing. It exposes state-change events and saves on application pause/quit and teardown.
- Added the bootstrap component to the existing Main Camera GameObject in `Karachi_Main.unity`, with explicit references to the existing City Database asset, WorldStreamer, PlayerController and Camera. No new scene root, sector reference, prefab, building asset or transform was introduced.
- Updated `KarachiCameraRig` so pause, resume, menu visibility, cursor focus and quit flow delegate to the central state service rather than writing `Time.timeScale` locally.
- Gated on-foot movement, vehicle input, weapon firing and reload/timers while the session is not Playing.

**Files changed:**
- `Assets/Karachi/Scripts/Core/KarachiTypes.cs`
- `Assets/Karachi/Scripts/Core/GameStateService.cs` and its metadata
- `Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs`
- `Assets/Karachi/Scripts/Gameplay/KarachiCameraRig.cs`
- `Assets/Karachi/Scripts/Gameplay/PlayerController.cs`
- `Assets/Karachi/Scripts/Vehicles/VehicleInputAndTelemetry.cs`
- `Assets/Karachi/Scripts/Gameplay/WeaponSystem.cs`
- `Assets/Scenes/Karachi_Main.unity`

**Validation policy:** per the user's instruction, Unity compilation, scene/Play Mode checks and platform builds are deferred until the end of the planned Stage 1 implementation pass. No Unity Editor or player build was run during this remote code change.

**Next:** continue the remaining Stage 1 foundation tasks after another source/dependency review; keep the validated OSM sectors, building geometry and map data unchanged.


### Phase 10 — Remove scene-wide runtime lookup (implemented)

- Replaced the vehicle interaction component's repeated `FindAnyObjectByType` searches for the player and camera with references resolved through `GameBootstrap.Instance` and the bootstrap's serialized camera/player links.
- Cached the references on the interaction component; it no longer searches the scene every frame or after entering/exiting a vehicle.
- Vehicle entry prompts and interaction are disabled unless the central state service reports Playing.
- Other runtime C# scripts inspected during this pass had no additional `FindObjectOfType`, `FindObjectsOfType`, `FindFirstObjectByType`, `FindAnyObjectByType` or `GameObject.Find` calls identified. Editor-only scene tooling is outside this runtime lookup cleanup.
- Unity validation remains deferred until the end of Stage 1, as requested.


### Phase 11 — Gameplay Input System action map and rebinding (implemented; end-of-stage validation deferred)

- Added a runtime-created `Gameplay` Input Action Map for keyboard, mouse and gamepad movement, looking, jumping, sprinting, interaction, pause, camera switching and vehicle controls.
- Added interactive rebinding for primary bindings, Escape cancellation, a visible per-binding RESET control, and persistence by stable action name and binding index. This avoids relying on transient GUIDs generated when the runtime action asset is reconstructed.
- Connected Fire and Reload actions to `WeaponSystem` when an aim Camera is assigned. Touch/UI callers can continue using the existing `TryFire(Ray)` and `StartReload()` methods.
- Migrated the camera rig, on-foot player controller, vehicle input adapter and vehicle enter/exit interaction away from legacy `Input.GetKey` / `Input.GetAxis` polling.
- Added a scrollable **Controls / Rebind** page to the pause menu. It displays current primary bindings and allows them to be changed.
- Kept mobile virtual-touch controls unchanged. They continue to provide `VirtualInputState` to the player and vehicle adapter.
- Bootstrap initializes the shared action map and saves/disposes it on application pause, quit and scene teardown. The existing Legacy Input Manager settings and `activeInputHandler: Both` are deliberately retained as a compatibility fallback during the final validation pass.
- Unity documents code-created `InputActionAsset` / `InputActionMap` objects and action bindings: https://docs.unity.cn/Packages/com.unity.inputsystem%401.11/api/UnityEngine.InputSystem.InputActionAsset.html and https://docs.unity.cn/Packages/com.unity.inputsystem%401.11/manual/Actions.html
- Unity compilation, keyboard/gamepad checks, mouse-look feel, binding persistence, and Android touch/device checks are deferred until the end of Stage 1, as requested.


### Phase 12 — Unity 6.7 static-lifecycle warnings cleanup

- Added the project's existing `NoAutoStaticsCleanup` lifecycle annotation to `GameStateService`, `KarachiInputService` and `GameBootstrap`. These services already implement explicit reset, shutdown or instance release paths, so Unity's automatic static cleanup must not register a second lifecycle policy.
- Removed the duplicate `using Karachi.Core;` directive from `KarachiVehicleTestInteraction.cs`.
- The reported UAL0010/UAL0013 and CS0105 warnings are addressed in source. They still need a local recompile to confirm the Console is clean.
- The Unity AI Toolkit message stating its Account API was not accessible within 30 seconds is an Editor service/network warning, not a C# compiler warning. It was not changed by this code patch.


### Phase 14 — Development console and world-scale fixture (implemented; generated scene and runtime tests deferred)

- Added a console toggled by F2 that is only instantiated and active in the Editor or a Development Build (runtime-gated). It pauses gameplay while open, preserves/restores cursor state, and supports `help`, `status`, `clear`, `save`, `quality`, `time` and `weather` commands. The time/weather commands report unavailable when the optional sky controller is not assigned.
- Wired the console to the bootstrap only when `Application.isEditor || Debug.isDebugBuild`; it is not instantiated in ordinary release builds. The component has a second runtime self-guard.
- Added an Editor menu to generate a separate world-scale calibration scene with a 7m two-lane street, sidewalks, 1m cube, 1.8m human proxy, 1.15m x 2.1m doorway, 4.2m passenger-car envelope, 9m bus envelope and 12m building reference. The generated scene is saved under `Assets/Karachi/Tests/` and does not alter `Karachi_Main`.
- Added an Editor configuration check that verifies the active physical-layer collision pairs and the presence of Low/Medium/High/Ultra Unity quality levels.
- These are tools/fixtures only; no generated scale scene or test objects are added to the main game scene.
- All generation, runtime and platform tests remain deferred until the end of Stage 1.


### Stage 1 rendering-pipeline compatibility note

The current repository has a URP global-settings asset, but no `UniversalRenderPipelineAsset` is present and both `GraphicsSettings.asset` and the quality-level entries leave the active pipeline asset unassigned. The project therefore has not completed a URP activation/migration. This pass corrects the four named Unity quality levels and the runtime quality applier without switching render pipelines or rewriting existing materials. URP activation remains a separate migration requiring shader/material compatibility review before assigning a pipeline asset. Unity's official migration guide confirms that URP must be assigned in Graphics settings and that per-quality pipeline overrides are optional: https://docs.unity.com/en-us/engine/6000.7/manual/render-pipelines/universal-render-pipeline/introduction/installing-and-configuring-urp/upgrading-from-birp/install-urpinto-aproject


- Follow-up input polish: the on-screen controls guide and vehicle-entry prompt now display the active remapped bindings. F2 console mode suppresses the pause menu underneath it and prevents Escape from resuming the game until the console closes.


### Phase 15 — Stage 1 implementation pass complete; final validation pending

The Stage 1 implementation pass is now complete for the current project configuration. The accumulated changes are committed on `feature/greater-karachi-osm-expansion`; no tests, builds or device runs have been claimed for these latest changes.

**Included implementation areas**
- Main-scene startup composition root and serialized `GameBootstrap` references.
- Centralized Booting/Loading/Title/Playing/Paused state and time-scale ownership.
- Mission, stunt-jump, speed-trap, cash-pickup and mission-save cleanup (Phase 8).
- Removal of runtime scene-wide object searches from vehicle interaction.
- Shared Input System Gameplay actions for keyboard/mouse/gamepad, mobile touch preservation, persistent rebind/reset UI.
- Static lifecycle annotations addressing reported UAL0010/UAL0013 warnings and removal of the duplicate Core import.
- Explicit 32-layer physics matrix for the currently used world layers; all other layers are excluded from collision contacts.
- Low/Medium/High/Ultra mapping to the correct named Unity quality levels, runtime settings application and Pause > Settings quality selector.
- F2 development console limited to Editor/Development Builds.
- Editor-generated world-scale scene containing street/sidewalk dimensions, human/door/car/bus/building references and a rigidbody drop zone using Ground, Buildings and Vehicles layers.
- Editor verification menu for the complete physics matrix and all four named quality mappings.

**Render-pipeline boundary**
- The repository currently contains no active `UniversalRenderPipelineAsset`. Existing project materials reference Unity's built-in Standard shader. This implementation therefore keeps the current rendering pipeline and configures Unity's existing named quality levels. Activating URP is deliberately not included; it requires a separate shader/material conversion and visual review.

**End-of-Stage 1 validation checklist (run after pulling the complete branch)**
1. Open Unity 6000.7.1f1, allow a full import/recompile, and inspect all Console errors and warnings. The earlier AI Toolkit Account API timeout is an Editor network/service warning and should be distinguished from C# diagnostics.
2. Run `Tools > Karachi > Stage 1 > Verify Physics and Quality Configuration`. Expected: no matrix mismatches and all four game quality tiers resolve to Low, Medium, High and Ultra by name.
3. Run `Tools > Karachi > Stage 1 > Create World Scale Validation Scene`; inspect the street, doorway, height and vehicle envelopes against the imported Karachi buildings. Enter Play Mode and confirm the Vehicles-layer drop test collides with Ground and Buildings.
4. Run the existing sector streaming cycle test and the ScriptableObject reference verification. Confirm the main scene retains all 657 sector bindings and no missing scripts.
5. In `Karachi_Main`, verify startup, mouse look, on-foot movement, vehicle entry/exit, driving, camera cycling, pause/resume, audio settings, quality switching, save persistence and no mission/reward UI. Test keyboard and any available gamepad.
6. Rebind controls, reset at least one binding, restart the Editor/player and confirm saved bindings persist. Confirm the controls guide and vehicle prompt show the remapped key.
7. In Editor/Development Build, test F2 console commands (`help`, `status`, `save`, `quality`, and where a sky controller is assigned, `time` and `weather`). Confirm the console is not instantiated or active in a non-development release build.
8. Produce a Windows Development Build, then an Android Development Build and test on-device. Check startup, input/touch, rendering quality, world streaming, vehicle physics, memory/performance and save data.

**Validation status:** pending. Latest edits have been committed remotely but have not been compiled or run in the local Unity Editor. No Windows or Android build has been produced for this implementation pass.


### Phase 16 — Restore graphics-quality API and remove deprecated build symbol (implemented; Editor compile pending)

**Compile errors fixed in source:**
- Added GameBootstrap.SetGraphicsQuality(GraphicsQuality), matching both existing call sites in the pause-menu settings and developer console.
- The method validates the enum value, updates the save's selected quality, regenerates the matching scalability preset, applies the preset through ScalabilityManager, and persists the updated save.

**Unity 6.7 diagnostic cleanup:**
- Removed DEVELOPMENT_BUILD from all three reported source locations.
- The bootstrap now adds the developer console only when Application.isEditor || Debug.isDebugBuild.
- The developer-console component has a runtime self-guard in case it is manually added to a non-development release scene.
- The camera menu uses the runtime console-open flag without a deprecated preprocessor check.
- The progress log now describes runtime instantiation/activation rather than claiming the console source is excluded at compile time.

**Validation boundary:** source changes are committed, but Unity compilation and the Editor Console have not yet been rechecked locally. The user must pull the new commit and report the resulting Console output. No Play Mode, Windows build or Android build is claimed.

### Phase 17 — Fix editor scene-save confirmation API (implemented; Editor compile pending)

- Corrected the world-scale fixture menu's scene-save confirmation call to `EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()`.
- The previous call omitted the final `To` suffix, so Unity 6000.7.1f1 could not resolve the method.
- This preserves the existing behavior: the tool asks whether modified open scenes should be saved and aborts scene replacement if the user cancels.
- No scene assets, sector prefabs, building geometry or project settings were changed.

**Validation boundary:** source has been committed remotely. Unity recompilation and the Editor Console check remain pending.

### Phase 18 — Remote Stage 1 regression audit and Unity 6.7 editor API correction

**Remote source inspection performed before editing:**
- Re-read the Stage 1 progress history, GameBootstrap, KarachiDevelopmentConsole, KarachiStage1FoundationTools, GameStateService, KarachiInputService, SaveAndScalability, and the relevant project settings on feature/greater-karachi-osm-expansion.
- Confirmed GameBootstrap.SetGraphicsQuality(GraphicsQuality) is present in the current branch source and matches the console call. The earlier CS1061 report is not reproducible from the currently fetched branch file; if it persists after pulling this commit, capture the exact compiler output and check for a stale/duplicate assembly or an incomplete local checkout.
- Confirmed the Editor fixture still called EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo(), despite Phase 17's claim that this had been fixed. The user's reported CS0117 therefore corresponds to the current source and required a further correction.
- Confirmed the current runtime input service creates one Gameplay map rather than the required separate OnFoot, Driving, Boat, UI and Camera maps. The progress claim that the full context-map requirement is complete is too broad; this remains an outstanding Stage 1 gap.
- The scale fixture is a visual reference street, not the requested complete physics traversal test. It currently does not generate the ramp, kerbs, stairs, wall obstacle course and slope sequence.
- The generated fixture still contains hard-coded dimensions/material settings instead of sourcing all tunable test dimensions from a dedicated ScriptableObject.
- The current project uses a world projection scale of 0.20 in GeoProjection; this agrees with the TypeScript reference but has not been validated against full-size Unity vehicle dimensions in a comparative street test. No global scale change was made.
- The serialized physics timestep is effectively 0.02 seconds. The project collision matrix is no longer the all-enabled matrix noted in Phase 5; the Editor verifier is the authoritative local check still to be run.
- The project has quality levels named Low, Medium, High and Ultra and a runtime quality applier. This is not equivalent to four separate URP pipeline assets. URP remains unassigned because the current materials/rendering setup has not been migrated.

**Code correction committed:**
- Assets/Karachi/Scripts/Editor/KarachiStage1FoundationTools.cs: removed the unavailable SaveCurrentModifiedScenesIfUserWantsTo() call. The generator now checks whether any open scene is dirty, presents an explicit Save Scenes / Cancel dialog, and calls EditorSceneManager.SaveOpenScenes() only after confirmation. If the user cancels or saving fails, the generator exits without replacing the open scene.
- No Karachi_Main scene, OSM sector prefab, building geometry, package manifest, lock file or project setting was changed.

**Commit:** d583921 — fix(editor): use supported scene save workflow for scale fixture.

**Files changed:** one C# Editor file.
**New files:** none.
**Deleted files:** none.

**Validation boundary:** the API correction is based on the reported Unity 6.7 compiler failure and a source-level replacement. No Unity Editor compilation was run remotely. Confirm locally after pulling.

**Remaining Stage 1 work before it can be called complete:**
1. Split the runtime Input System actions into the required OnFoot, Driving, Boat, UI and Camera maps while retaining touch UI integration and stable rebinding.
2. Complete the generated traversal/physics test scene (ground, ramp, kerbs, stairs, walls and slopes) and move its tunable dimensions into a dedicated ScriptableObject created by the Editor tool.
3. Complete a scale comparison fixture using the single authoritative 0.20 projection factor and full-size vehicle/player envelopes; do not alter the production factor until the test demonstrates the correct choice.
4. Reconcile any remaining legacy input polling in runtime consumers after tracing the virtual-touch path.
5. Run the Editor verifier, generated test scene, main-scene regression, Windows Development Build and Android device build. These are still unverified and cannot be marked complete remotely.

No Stage 2 or later work was started.

### Phase 19 — Clarify Unity 6.7 scene-save API diagnosis

- Rechecked the reported compiler symbol carefully against the exact error text and the official Unity 6000.7 Script Reference.
- The reported missing symbol was SaveCurrentModifiedScenesIfUserWants (without the final To). The current branch already had SaveCurrentModifiedScenesIfUserWantsTo(), which is the documented Unity 6.7 API. The previous Phase 18 patch replaced a valid API call unnecessarily.
- Reverted that unnecessary replacement. KarachiStage1FoundationTools now uses EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo(), preserving Unity's built-in Save / Don't Save / Cancel confirmation workflow.
- Official API reference: https://docs.unity.com/en-us/engine/6000.7/script-reference/unityeditor/scenemanagement/editorscenemanager/savecurrentmodifiedscenesifuserwantsto
- The actual remaining code fix for this error is therefore the missing To suffix in any stale/local copy; pull the latest branch and confirm the file contains the full method name.

**Commit:** e8fb876 — fix(editor): use Unity 6.7 scene save confirmation API.

**Validation boundary:** official API existence was verified against Unity 6000.7 documentation. No local Unity compilation was run remotely.

### Phase 20 — Complete Stage 1 input contexts and physics traversal fixture (implemented remotely; Unity validation pending)

**Input architecture**
- Replaced the single runtime `Gameplay` map with five explicit Input System maps: `OnFoot`, `Driving`, `Boat`, `UI` and `Camera`.
- On-foot, driving and boat maps have separate movement/control actions. Only the active movement context is enabled; camera look is independently enabled during play; the UI map owns pause, pointer position, controls-guide and development-console actions.
- `PlayerController.EnterVehicle`, `EnterBoat` and `ExitVehicle` switch the active movement context. The public `KarachiInputService` input properties remain available to existing consumers, so the camera, vehicle adapter, weapon system, vehicle interaction and UI do not need to query action maps directly.
- Keyboard and gamepad bindings are defined for the relevant actions. Existing mobile touch controls remain supported through `MobileTouchControls` and `VirtualInputState`; touch UI does not depend on a hardware keyboard or gamepad.
- Rebinding remains available by action name. Rebinding a shared movement/interaction action propagates its override to matching actions in the other movement maps. The serialized format now stores map names, while legacy entries from the original single-map format are still accepted.
- Added a structural verifier for all five maps and their required actions. The Editor verifier disposes a temporary runtime action asset when it had to create one for an Edit Mode check.

**Physics traversal fixture**
- Added `KarachiFoundationTestProfileSO`, a ScriptableObject containing tunable dimensions for the generated traversal course and its rigidbody drop test.
- Extended the existing disposable world-scale validation scene generator with a profile-driven ground course, ramp, kerb, multi-step stair set, collision wall, angled slope and rigidbody vehicle-envelope drop test.
- Added side-by-side 0.20x projected-road and 1.00x reference-road comparison bays, each with the same full-size vehicle envelope. This is a visual calibration fixture only; it does not change the production projection factor.
- The profile is created through the Editor tool if it does not already exist. The scene and profile are generated by Unity Editor APIs; no hand-authored scene YAML or metadata files were added.
- The fixture remains separate from `Karachi_Main`. It does not change the OSM projection factor, sector bindings, production building prefabs or world-streaming setup. The 0.20x profile default records the current audited projection factor and can be adjusted in the test profile if the source factor changes.

**Files changed in this phase**
- Modified: `Assets/Karachi/Scripts/Core/KarachiInputService.cs`
- Modified: `Assets/Karachi/Scripts/Core/KarachiTypes.cs`
- Modified: `Assets/Karachi/Scripts/Gameplay/PlayerController.cs`
- Modified: `Assets/Karachi/Scripts/Gameplay/KarachiVehicleTestInteraction.cs`
- Modified: `Assets/Karachi/Scripts/UI/KarachiUiControllers.cs`
- Modified: `Assets/Karachi/Scripts/Editor/KarachiStage1FoundationTools.cs`
- Added: `Assets/Karachi/Scripts/Core/KarachiFoundationTestProfileSO.cs`
- Modified: `PROGRESS.md`

**Source-level checks performed remotely**
- Re-read the bootstrap and confirmed `GameBootstrap.SetGraphicsQuality(GraphicsQuality)` exists and matches the current pause-menu and development-console call sites.
- Re-read the Editor fixture tool and confirmed the current source calls the Unity 6.7 API `EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()` with the required final `To` suffix.
- Confirmed vehicle entry/exit changes the active input context, touch controls continue to target the player/car/boat adapters, and the new touch-interact edge is consumed by the nearby-vehicle interaction component.
- No scene, prefab, sector manifest, sector binding, building mesh, production material, package manifest or package lock file was modified.

**Validation boundary and remaining Stage 1 exit gate**
- These are remote source changes only. No Unity compiler, Editor, Play Mode, Windows player build or Android device build was available in this session; none is claimed.
- After pulling, run `Tools > Karachi > Stage 1 > Verify Physics and Quality Configuration`. It now also checks the five input maps.
- Generate `KarachiWorldScaleValidation.unity`, inspect the new course and verify traversal/collision behavior with a character controller and a suitable test vehicle. Adjust only the ScriptableObject profile if dimensions need calibration.
- Verify on-foot controls, vehicle enter/exit, boat context, camera look, pause/resume, console, rebind persistence and mobile touch. Then run the existing 657-sector and ScriptableObject checks, Windows Development Build and Android device build.
- Stage 1 remains **implementation complete, final local validation pending**. Do not start Stage 2 until the user confirms the Stage 1 exit checklist.


### Phase 21 — Stage 2 full OSM data and sector-prefab audit tool (implemented remotely; Editor execution pending)

**Purpose:** the earlier sector coverage menu checks prefab coordinate counts, but does not independently compare every sector JSON payload against the manifest or validate every building topology. Added a read-only, full-data audit to close that verification gap before any rebake or production world changes.

**New menu item:** `Tools > Karachi > 9. Audit All OSM Sector Data (Read Only)`

**Checks performed by the tool:**
- Loads the OSM manifest and verifies its declared total counts against the sum of all sector entries. The data model now includes the explicit `roadFragments`, `railwayFragments`, `waterwayFragments` and `coastlineFragments` totals; clipped fragment arrays are compared with those fields rather than the distinct source-feature totals (which are expected to be smaller).
- Iterates every manifest sector and verifies its JSON file exists and deserializes.
- Checks each payload's embedded sector coordinates against its manifest coordinate.
- Compares the manifest count against the actual JSON array length for roads, buildings, parks, water, land use, railways, waterways, coastlines and POIs.
- Checks road/linear feature point counts, finite coordinates and widths.
- Converts and sanitizes every building geometry, including multipart components and courtyard rings; reports invalid topology with sector and feature index/ID.
- Checks polygon and POI records for null entries, minimum point counts and finite coordinates.
- Checks the baked sector prefab set for missing, extra and duplicate coordinates, valid prefab loads and corresponding .meta files.
- Supports cancellation with a partial report. It is read-only and does not modify JSON, prefabs, scene bindings, meshes or source assets.

**Changed files:**
- Modified: `Assets/Karachi/Scripts/Editor/BuildingGeometryValidator.cs` (added `KarachiWorldDataAudit` alongside the existing in-memory geometry fixtures; corrected linear-feature fragment validation).
- Modified: `Assets/Karachi/Scripts/GeoOsm/OsmModels.cs` (modelled source-feature versus clipped-fragment totals explicitly).
- Modified: `PROGRESS.md`.

**Remote source checks:** the modified C# file was re-fetched after commit; brace and parenthesis balances are zero and the audit menu/data-validation/prefab-coverage entry points are present. This is a static text check, not a C# compile.

**Local execution required:** run the new menu item in Unity 6000.7.1f1. The audit can be CPU-intensive because it visits every building feature and validates polygon topology. Let it complete, then provide the Console report if it finds any invalid features. Do not rebake the 657 sector prefabs until the audit identifies what needs correction.

**Preservation:** no source OSM JSON, generated mesh, sector prefab, main scene, streamer binding, building mesh generator or production material was modified. Existing 657-sector work remains intact.

**Stage 2 status:** audit capability implemented; actual 657-sector audit result, geometry visual inspection and Play Mode streaming checks remain pending.


### Phase 22 — Stage 3 Karachi facade and rooftop detail pass (implemented remotely; visual review pending)

**Art direction:** add restrained, deterministic Karachi-specific facade detail without replacing or changing OSM footprint/collision geometry.

**Implemented in the shared facade mesh builder:**
- Window frames and central mullions rather than single flat window quads.
- Selective shopfront awnings with deterministic variation on commercial facades.
- Sparse facade-mounted AC condenser units on selected residential floors.
- Deterministic rooftop equipment on flat-roof buildings, including water-tank silhouettes and raised lids; equipment is placed only when a polygon-interior point can be found outside courtyard holes.
- New ScriptableObject style-profile tunables for frame thickness, awning projection/height, rooftop tank dimensions and equipment frequency, plus feature toggles. Category defaults vary residential, commercial, industrial and landmark treatment.
- Detail geometry remains visual-only; existing building collision meshes and OSM footprints are unchanged. Meshes continue to be combined by the existing sector baker.

**Regression fixture:** added an in-memory geometry test for facade frames/awnings and rooftop equipment, including a check that roof equipment extends above the flat roof and that detailed commercial facades produce more detail geometry than the plain-profile baseline.

**Changed files:**
- Modified: `Assets/Karachi/Scripts/Buildings/BuildingStyleLibrarySO.cs`
- Modified: `Assets/Karachi/Scripts/Buildings/BuildingFacadeBuilder.cs`
- Modified: `Assets/Karachi/Scripts/Editor/BuildingGeometryValidator.cs`
- Modified: `Assets/Karachi/Scripts/GeoOsm/OsmModels.cs` (fragment-aware full-data audit support from Phase 21).
- Modified: `PROGRESS.md`.

**Validation boundary:** no Unity compile, mesh preview, sector rebake, screenshot review, or device profiling was performed remotely. Run `Tools > Karachi > 8. Validate Building Geometry Pipeline` and visually inspect a representative Saddar commercial block, a residential block and an industrial/port block before rebaking the 657 sector prefabs. Rebuild only after the full-data audit and visual inspection establish a safe baseline.

**Preservation:** no OSM payloads, sector prefab files, sector bindings, building render/collision mesh generator, source materials or main scene were changed. Existing production facades will show the new details after the sector baker is rerun in Unity.

**Stage 3 status:** first procedural facade-detail pass implemented; original standalone street prop/landmark/vehicle/character/audio asset production remains.


### Phase 23 — Stage 4 player movement, vehicle handling and mobile control foundation (implemented remotely; device validation pending)

**Player locomotion**
- Added PlayerMovementProfileSO for walk/sprint speed, ground acceleration/deceleration, air control, turn rate, jump/gravity, grounded stick force and stamina rates.
- Updated PlayerController to use profile values when assigned, with existing serialized values retained as backward-compatible fallback.
- Added acceleration/deceleration smoothing and reduced air control; jump touch input is now edge-triggered so holding a touch button does not repeatedly auto-jump on landing.
- Added an Editor menu to generate and assign the profile to the main-scene player without hand-editing scene YAML.

**Vehicle handling profiles**
- Moved steering response, high-speed steering reduction, anti-roll stiffness, brake/handbrake multipliers, ABS/traction-control thresholds and reductions, friction multipliers, wet-grip penalty, boost multiplier, torque delivery and suspension mass factors into VehicleProfileSO.
- KarachiVehicleController now reads those values from the assigned vehicle profile. Existing hidden controller fields remain only as serialized compatibility fallbacks for old scene data.
- Added profile validation for mass, gearing, brake/suspension values, speed and wheel dimensions, and guarded empty gear-ratio arrays.

**Camera and mobile UI**
- Mouse look now requires holding the right mouse button; the controls guide reflects that default.
- Added a mobile camera drag input bridge and a safe-area fitter for notched/rounded displays.
- Added mobile virtual joystick, hold-button and camera-look components. The joystick feeds both on-foot movement and vehicle steering; buttons cover jump, sprint, interaction, throttle, brake, handbrake, boost and horn.
- Added an Editor menu to generate a responsive mobile Canvas, EventSystem, safe-area groups and context-specific on-foot/driving/boat controls in Karachi_Main.
- Controls groups are shown on mobile according to the player's current context; they remain hidden on desktop.

**Vehicle interactions**
- Added boat enter/exit interaction, matching the existing car interaction flow.
- Centralized keyboard/gamepad and touch interaction consumption so a single interaction press is not processed by multiple nearby vehicle components in the same frame.

**Changed files:**
- Added: Assets/Karachi/Scripts/Gameplay/PlayerMovementProfileSO.cs
- Modified: Assets/Karachi/Scripts/Gameplay/PlayerController.cs
- Modified: Assets/Karachi/Scripts/Gameplay/KarachiCameraRig.cs
- Modified: Assets/Karachi/Scripts/Gameplay/KarachiVehicleTestInteraction.cs
- Modified: Assets/Karachi/Scripts/Core/KarachiInputService.cs
- Modified: Assets/Karachi/Scripts/Vehicles/VehicleProfileSO.cs
- Modified: Assets/Karachi/Scripts/Vehicles/KarachiVehicleController.cs
- Modified: Assets/Karachi/Scripts/UI/KarachiUiControllers.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs
- Modified: PROGRESS.md.

**Unity setup menus to run after pulling:**
1. Tools > Karachi > Stage 4 > Generate and Assign Player Movement Profile.
2. Tools > Karachi > Stage 4 > Generate Mobile Touch Controls.

**Validation boundary:** the Editor menu scripts will create the profile asset and Canvas/EventSystem when run locally. They have not been executed remotely. No player animation, vehicle model, camera collision, suspension travel, vehicle handling, touch usability or device behavior has been visually tested or measured. The generated mobile UI uses built-in UI Text/Image styling and is a functional control scaffold, not final shipping UI art.

**Stage 4 status:** first implementation pass complete for movement/input/handling architecture; animation, vehicle archetype tuning, obstruction-safe exit placement and physical validation remain.


### Phase 24 — Stage 5 city-life runtime and scene wiring (implemented remotely; content/Editor validation pending)

**Traffic**
- Replaced Transform-per-frame ambient traffic motion with kinematic Rigidbody movement on the fixed physics clock, interpolation and continuous-speculative collision detection.
- Added forward obstacle braking with an explicit Buildings/Vehicles/Props/NPC mask fallback, profile-driven stopping distance, acceleration, braking and steering response.
- Added next-edge selection that avoids immediate U-turns when alternatives exist.
- TrafficManager now builds a bounded local road graph from road-only JSON arrays for the player's current sector window; it does not parse all 657 sectors or building arrays at startup.
- Added local spawn-radius selection, mobile/desktop population budgets, density schedule updates and pool re-positioning when the player changes sector or agents move beyond the configured radius.

**Pedestrians**
- Added a NavMesh-backed pooled population path with mobile/desktop budgets, time/rain density scheduling, random NavMesh spawn sampling, wander behavior, threat response and distance-based repositioning.
- The manager deliberately stays dormant when no pedestrian prefabs or valid nearby NavMesh are available; it logs a clear warning rather than spawning agents onto arbitrary geometry.

**Configuration and bootstrap**
- Added CityLifeProfileSO for traffic/pedestrian budgets, local graph radius, spawn/despawn radii, braking/turning, pedestrian speeds/repath intervals and density refresh.
- GameBootstrap now configures the traffic and pedestrian managers with the world streamer, player and sky references, and routes player vehicle engine/horn events through an optional KarachiAudioManager.
- Added an Editor menu to add/configure traffic, pedestrian, sky and audio manager components on the existing bootstrap object, create the CityLife profile asset, connect the scene directional light, create a moon light and prepare audio sources.

**New Editor menu:** Tools > Karachi > Stage 5 > Setup City Life Systems.

**Changed files:**
- Added: Assets/Karachi/Scripts/AI/CityLifeProfileSO.cs
- Modified: Assets/Karachi/Scripts/AI/TrafficAndPedestrians.cs
- Modified: Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs
- Modified: PROGRESS.md.

**Required content still missing:** no traffic vehicle prefabs, pedestrian character prefabs, baked NavMesh, original engine/horn/ambience clips or rain particle asset were committed in this phase. The managers and scene setup are ready to receive those assets, but they intentionally do not create placeholder traffic or pedestrians. Day/night sky and source routing are configured by the menu; actual audio remains silent until clips are assigned.

**Runtime data caveat:** local traffic graph loading currently uses GeoJsonLoader's existing filesystem path under Application.dataPath. This works for the Editor project layout but is not yet a verified Android data-delivery path. Stage 6 must replace/abstract that provider for packaged builds before Android release.

**Validation boundary:** no Unity compile, scene-menu execution, NavMesh bake, Play Mode traffic test, audio playback test or device profiling was performed remotely. After pulling, run the setup menu, assign original assets and bake a NavMesh in walkable street/footpath areas before testing city-life behavior.

**Stage 5 status:** runtime architecture and scene setup implemented; original content assignment, NavMesh and audio authoring, and local validation remain.


### Phase 25 — Stage 6 platform data delivery and performance budgets (implemented remotely; build/device verification pending)

**Android/Windows runtime OSM data delivery**
- Added a compact road-only sector payload model. The full OSM sector JSON remains the editor/baking source; runtime traffic does not need buildings, parks, water, land use or POI arrays.
- Added an Editor build preprocessor that validates the source manifest and all referenced sector JSON files, then writes a manifest plus road-only sector payloads to `Assets/StreamingAssets/KarachiRoads` before a Windows/Android build.
- Generated road cache files and their metadata are ignored by Git and recreated by the pre-build processor; source OSM JSON is not duplicated or modified.
- TrafficManager uses the original synchronous source files in the Editor, but loads the compact StreamingAssets manifest/road sectors asynchronously in player builds through UnityWebRequest. Windows file URIs are created through System.Uri; Android uses the platform StreamingAssets URI. Sector payloads are deserialized incrementally across frames.
- Missing runtime data produces a clear warning and disables ambient traffic rather than failing the whole game.

**World streaming and collision budget**
- Added WorldStreamingProfileSO with independent desktop/mobile near/mid/far sector radii, per-frame sector changes, update cadence and collision-residency switches.
- WorldStreamer applies the profile on Awake and supports reapplying it to already loaded sectors.
- Building colliders and road MeshColliders are cached once per sector. Near/mid tiers keep their configured collision shells; far tiers can disable both building and road collision components while preserving visible meshes. With no profile assigned, the previous all-loaded-colliders-enabled behavior is retained.
- Added an Editor menu to generate and assign the streaming profile to Karachi_Main.

**Graphics budgets**
- Dynamic-resolution scale is now applied through ScalableBufferManager and Camera.allowDynamicResolution where supported.
- Shadow distance and camera far clip now account for the project's 0.20 world projection scale instead of treating source-map metres as Unity units.
- Mobile target frame rate is capped at 30 FPS even if a saved graphics preset requests 60 FPS; fresh mobile saves start at a reduced resolution scale.

**Changed files:**
- Added: Assets/Karachi/Scripts/WorldStreaming/WorldStreamingProfileSO.cs
- Modified: Assets/Karachi/Scripts/WorldStreaming/WorldStreamer.cs
- Modified: Assets/Karachi/Scripts/AI/TrafficAndPedestrians.cs
- Modified: Assets/Karachi/Scripts/GeoOsm/OsmModels.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs
- Modified: Assets/Karachi/Scripts/Core/SaveAndScalability.cs
- Modified: .gitignore
- Modified: PROGRESS.md.

**New Editor menu:** Tools > Karachi > Stage 6 > Generate and Assign Streaming Profile. The StreamingAssets road package is generated automatically at build time; do not manually copy or edit the generated cache.

**Validation boundary:** no Windows build, Android build, device runtime, memory measurement, FPS measurement, heat test or dynamic-resolution support check was performed remotely. Unity 6.7 and the target graphics APIs/devices must be used to confirm dynamic resolution and StreamingAssets packaging. The prebuild processor must complete successfully before the Android/Windows build can be considered valid.

**Known limitation:** this phase fixes runtime road-graph data delivery for ambient traffic. The full OSM source data remains editor-only; other future runtime systems must use the same packaged provider or a separate async provider rather than calling GeoJsonLoader's synchronous Application.dataPath methods in a player build.

**Stage 6 status:** platform data packaging and performance policy implemented; actual build, device profiling and release hardening remain.


### Phase 26 — Stage 3 original modular Karachi street prop kit (factory implemented; assets generated when Unity menu runs)

- Added a Unity Editor factory at `Tools > Karachi > Stage 3 > Generate Original Street Prop Kit`.
- The factory generates seven project-owned, metre-sized mesh/prefab assets: rooftop water tank, rooftop AC unit, satellite dish, streetlight, utility pole with insulators/wire geometry, shop awning and shop signboard.
- Meshes are custom generated from vertices/triangles with UVs and recalculated normals; props use separate material parts and simple collision bounds. They are not built from Unity primitive placeholder objects.
- Added KarachiStreetPropLibrarySO to hold the generated prefab references. The factory creates the library asset and assigns each generated prefab.
- Materials are project-owned and use URP/Lit when available, falling back to the built-in Standard shader; no external copyrighted asset is imported.
- Assets are authored in metre-sized local space. Placement on OSM-projected geometry must use the selected world-scale policy; the factory does not scatter props into production sectors or alter the unresolved 0.20 scale decision.

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiOriginalStreetPropFactory.cs
- Added: Assets/Karachi/Scripts/WorldStreaming/KarachiStreetPropLibrarySO.cs
- Modified: PROGRESS.md.

**Important:** the factory has been committed but cannot create its Unity-generated Mesh/Material/Prefab/ScriptableObject assets until the user runs the menu in the Editor. No generated prefab or .meta file is claimed to exist yet. After generation, inspect each prefab and material before using it in the main world.


### Phase 27 — Stage 3 pedestrian models and Stage 5 bounded NavMesh support (factory/runtime implemented; local generation pending)

**Original pedestrian content**
- Added an Editor factory menu: `Tools > Karachi > Stage 3 > Generate Original Pedestrian Models`.
- The factory generates three project-owned low-poly pedestrian prefab variants (two civilian clothing variants and one vendor variant) from custom mesh geometry, with separate clothing/skin/shoe materials, capsule collision, NavMeshAgent, PedestrianAgent and PedestrianProceduralAnimation.
- Added a lightweight procedural limb cycle driven by NavMeshAgent velocity: alternating arm/leg swing, idle sway and a small torso bob. No external character model or animation package is required.
- Generated meshes, materials and prefabs are saved under the project's Karachi asset folders and are referenced by the pedestrian manager after the Stage 5 setup menu is rerun.

**Runtime NavMesh streaming**
- Added KarachiNavMeshStreamer using the built-in UnityEngine.AI NavMeshBuilder API. It collects Ground-layer render meshes and builds/updates a bounded volume around the player after the sector streamer has had time to load the new sector window. No external AI Navigation package is required.
- CityLifeProfileSO now contains separate desktop/mobile NavMesh volume dimensions and refresh delay.
- Stage 5 scene setup now creates/configures KarachiNavMeshStreamer, restricts collection to the existing Ground layer (the baked OSM road meshes use that layer), and connects the pedestrian manager/profile. The project package manifest and lock file remain unchanged.
- Stage 5 setup automatically discovers and assigns generated pedestrian prefabs, and any traffic prefabs present in the Traffic folder.

**Changed files:**
- Added: Assets/Karachi/Scripts/AI/PedestrianProceduralAnimation.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiPedestrianFactory.cs
- Added: Assets/Karachi/Scripts/WorldStreaming/KarachiNavMeshStreamer.cs
- Modified: Assets/Karachi/Scripts/AI/CityLifeProfileSO.cs
- Modified: Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs
- Modified: PROGRESS.md.

**Limitations:** the factory is committed but Unity-generated pedestrian mesh/material/prefab assets do not exist until the user runs the menu. NavMeshSurface is built at runtime around loaded Ground-layer OSM road meshes; no sidewalk mesh has been generated yet, so pedestrians will initially use the available road surface NavMesh rather than dedicated footpaths. This needs visual and safety review. No NavMesh bake, agent path test, Play Mode test or Android test has been run remotely. The built-in NavMeshBuilder APIs are documented for Unity 6000.7: https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/ai/navmeshbuilder/buildnavmeshdata and https://docs.unity.com/en-us/engine/6000.7/script-reference/unityengine/ai/navmeshbuilder/updatenavmeshdataasync.


### Phase 28 — Stage 3 original ambient traffic vehicle models (factory implemented; prefab generation/scale review pending)

- Added an Editor factory menu: `Tools > Karachi > Stage 3 > Generate Original Traffic Vehicles`.
- The factory creates four original low-poly traffic vehicle prefabs: compact sedan, microbus, auto-rickshaw and motorcycle. Each uses custom mesh geometry, separate paint/glass/trim/light/rubber materials, root rigidbody and approximate collision bounds.
- Added TrafficWheelAnimator and connected it to TrafficAgent so the wheel visuals rotate from the ambient road-following speed.
- The generated models are authored in metre-sized local space and saved under Assets/Karachi/Prefabs/Traffic. The Stage 5 setup menu discovers prefabs in that folder and assigns them to TrafficManager.
- Traffic obstacle braking now includes the Traffic layer so pooled agents can react to other ambient vehicles.

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiTrafficVehicleFactory.cs
- Added: Assets/Karachi/Scripts/AI/TrafficWheelAnimator.cs
- Modified: Assets/Karachi/Scripts/AI/TrafficAndPedestrians.cs
- Modified: PROGRESS.md.

**Scale gate:** these ambient vehicles are full-size source models. Do not treat the 0.20 projected-road scale as validated. The world-scale comparison fixture must be inspected before enabling the traffic population in the main scene; otherwise full-size vehicles may not fit the currently projected road widths. No generated prefab files exist until the Editor factory is run.


### Phase 29 — Stage 3 fictional vehicle naming and save migration

- Replaced real-brand-based VehicleId enum identifiers with original fictional identifiers while preserving the exact enum numeric order so existing serialized VehicleProfileSO enum values remain stable.
- Updated the default vehicle catalog and district recommendations to use the new enum identifiers. The three-wheel vehicle is now displayed as “Three-Wheel Rickshaw” rather than a brand name.
- Changed persisted vehicle keys to original project names (khyber_800, saddar_kei, indus_classic, clifton_rs, commuter_70, street_125, w11_coach, three_wheel_rickshaw, harbour_speedboat).
- Bumped SaveData to version 4 and added migration of legacy saved unlock keys, selected vehicle and saved vehicle colors. The parser continues accepting old keys for compatibility but writes the new fictional keys after the next save.
- Renamed the editor test setup script/class/menu from the brand-named compact-car tool to KarachiCompactTestVehicleSetup / Generate Compact Test Vehicle. Updated the nearby-vehicle prompt default to “Compact Car”.

**Changed files:**
- Modified: Assets/Karachi/Scripts/Core/KarachiTypes.cs
- Modified: Assets/Karachi/Scripts/Core/SaveAndScalability.cs
- Modified: Assets/Karachi/Scripts/Vehicles/KarachiVehicleDefaults.cs
- Modified: Assets/Karachi/Scripts/Core/KarachiCityDataDefaults.cs
- Modified: Assets/Karachi/Scripts/Gameplay/KarachiVehicleTestInteraction.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiCompactTestVehicleSetup.cs
- Deleted: Assets/Karachi/Scripts/Editor/KarachiMehranTestVehicleSetup.cs

**Migration note:** enum numeric order is intentionally unchanged; save migration is applied when SaveData.Sanitize runs. Verify that existing profile assets still resolve to the same vehicle after pulling, and verify selected vehicle/unlocks/colors after the first save.


### Phase 30 — Stage 5 original procedural audio foundation

- KarachiAudioManager now creates original runtime AudioClips when recorded project clips are not assigned: a phase-continuous engine loop, dual-tone horn, soft city traffic ambience bed and four distinct original instrumental radio loops.
- Engine pitch/volume follows vehicle RPM; the same engine layer remains active while operating a boat. Horn playback is edge-triggered from GameBootstrap so it does not retrigger every frame.
- City ambience and radio sources are looped and routed through the existing mute state. GameBootstrap restores the saved radio station and mute preference at startup.
- Existing assigned radio clips are preserved; only missing station slots are filled with generated clips. No external song, sample, artist recording or API key is bundled.
- The Stage 5 setup menu now creates audio-source children using the names expected by KarachiAudioManager, avoiding duplicate runtime sources.

**Changed files:**
- Modified: Assets/Karachi/Scripts/Audio/KarachiAudioManager.cs
- Modified: Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiSetupMenus.cs
- Modified: PROGRESS.md.

**Audio limitation:** these are deliberately restrained synthesized sound beds, not final recorded engine, horn, traffic, pedestrian, radio-performance or NPC voice assets. They establish working sound routing without copyrighted material; final mix, loudness, variation and mobile speaker testing remain.


### Phase 31 — Stage 6 local release audit and Development Build entry points

- Added a release audit menu that opens Karachi_Main and checks scene composition (single bootstrap/player/world streamer), serialized references, physics timestep, required layers, four quality levels, five input maps, OSM manifest, profile assets, build scene order and generated content folders.
- Audit output distinguishes errors from warnings and explicitly states that configuration checks do not replace Play Mode/build/device validation.
- Added Windows x64 Development Build and Android Development Build menu entries. They use enabled Build Settings scenes, require Karachi_Main first, create output directories under Builds/Karachi, and invoke the existing build pipeline so the OSM StreamingAssets preprocessor runs automatically.
- No build was run remotely. The new menus are local Unity Editor workflows for the user to execute after pulling.

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiReleaseAudit.cs
- Modified: PROGRESS.md.

**New menus:**
- Tools > Karachi > Stage 6 > Run Project Release Audit
- Tools > Karachi > Stage 6 > Build Windows Development
- Tools > Karachi > Stage 6 > Build Android Development

**Validation boundary:** these menu scripts are source-level additions only. They have not been compiled or run in Unity 6.7. The Windows and Android builds remain unverified; the Android SDK/NDK and Windows build modules must be installed locally.


### Phase 32 — Stage 1 runtime keyboard/gamepad rebinding interface

- Added KarachiControlRebindingPanel, a runtime UI controller that displays current bindings, starts interactive rebinding, reports completion/cancellation and resets defaults.
- Added an Editor generator at `Tools > Karachi > Stage 1 > Generate Controls Rebinding UI`. It creates a scrollable control panel, top-right Controls button, rebind rows for keyboard/gamepad actions, reset and close controls, and ensures an EventSystem exists.
- The rebinding controller stays active on the Canvas while the panel is hidden, so the open button remains functional. Button listeners are wired after the Editor generator assigns row data.
- Rebinding covers movement directions/stick, jump, sprint, interaction, fire, reload, handbrake, boost, horn, pause and camera cycling. Touch controls remain virtual UI controls and are not keyboard/gamepad rebinding targets.

**Changed files:**
- Added: Assets/Karachi/Scripts/UI/KarachiControlRebindingPanel.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiControlsRebindingSetup.cs
- Modified: PROGRESS.md.

**Local validation:** run the menu in Karachi_Main, open the Controls button, rebind a keyboard key and gamepad control, cancel with Escape, reset defaults, and verify bindings persist after restarting the player. No UI generation or input device test was performed remotely.


### Phase 33 — Stage 3 custom-mesh player compact vehicle prefab

- Added `Tools > Karachi > Stage 3 > Generate Player Compact Vehicle Prefab`.
- The factory reads the Khyber800 VehicleProfileSO and generates a custom-mesh player compact car prefab with chassis, cabin glazing/roof, bumpers, grille, head/tail lamps and four wheel visual pivots. It does not use Unity primitive meshes.
- Reworked `KarachiCompactTestVehicleSetup` to instantiate this prefab, create WheelColliders from the profile wheel mounts, and attach the production VehicleInputAdapter, KarachiVehicleController and nearby-interaction component.
- The test setup now fails with a clear message if the profile or generated prefab is missing; it no longer constructs a placeholder cube/cylinder vehicle.
- Existing vehicle profile dimensions, drivetrain, wheel positions and enum serialized values are retained. The custom prefab is generated by Unity's Editor API and no `.unity` or `.meta` files are hand-authored.

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiPlayerVehicleFactory.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiCompactTestVehicleSetup.cs
- Modified: PROGRESS.md.

**Local generation order:** run the existing default vehicle-profile setup first, then `Generate Player Compact Vehicle Prefab`, then `Generate Compact Test Vehicle`. The prefab factory requires exactly four valid wheel mount specs. Visual fit and WheelCollider alignment still require Play Mode testing.


### Phase 34 — Stage 2 all-sector building render/collision mismatch audit

- Added `Tools > Karachi > Stage 2 > Audit All Baked Building Colliders`.
- The read-only audit loads each baked sector prefab from `Assets/Karachi/Prefabs/Sectors`, checks the LOD0 palette render meshes, checks the `BuildingColliders` MeshCollider mesh, verifies non-convex/enabled collider configuration, and compares the union bounds of rendered building geometry against collision bounds.
- A bounds mismatch larger than 0.05 Unity units is reported as a possible invisible-wall or missing-collision issue. Empty building sectors are accepted when both render and collision geometry are absent.
- The audit also reports missing scripts on sector prefab components. It does not alter or rebake any sector assets.
- This complements the existing in-memory BuildingGeometryValidator suite (concave polygons, courtyards, multipart geometry, roof closure, tight spacing, collider mesh generation and layer collision matrix).

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiBuildingPrefabAudit.cs
- Modified: PROGRESS.md.

**Local action:** run both `Tools > Karachi > 8. Validate Building Geometry Pipeline` and `Tools > Karachi > Stage 2 > Audit All Baked Building Colliders`. If the audit flags sectors, inspect the reported prefab and diagnostics before deciding whether to rebake. No 657-sector audit was executed remotely.


### Phase 35 — Stage 3 original player character avatar

- Added `KarachiPlayerAvatarFactory` with the menu `Tools > Karachi > Stage 3 > Generate and Attach Player Avatar`.
- The factory creates a project-owned low-poly player avatar from custom mesh assets: torso, neck, head, hair, face details, separate arm/hand pivots, leg pivots and shoes. It uses original project materials and no imported character model or Unity primitive mesh.
- Added `KarachiPlayerAvatarAnimation`, a lightweight walk/idle cycle driven by the parent CharacterController velocity, with alternating arm/leg swing and torso bob.
- The Editor factory generates the prefab under `Assets/Karachi/Prefabs/Characters` and attaches it under the PlayerController in Karachi_Main. Re-running the menu replaces the previous generated child.
- Release audit now checks the generated player avatar prefab folder.

**Changed files:**
- Added: Assets/Karachi/Scripts/Gameplay/KarachiPlayerAvatarAnimation.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiPlayerAvatarFactory.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiReleaseAudit.cs
- Modified: PROGRESS.md.

**Local review:** run the factory, verify avatar scale/ground contact/face orientation, then test walking, sprinting, jumping, vehicle enter/exit and mobile performance. The generated mesh/prefab and animation have not been created or run remotely.


### Phase 36 — Stage 4 pause menu, on-screen pause and persistent settings

- Added `KarachiPauseMenuController` for resume, controls/rebinding, graphics quality, time preset, weather, radio station, mute and automatic time-cycle settings.
- Added GameBootstrap APIs for those settings; each change updates the active system and persists SaveData immediately.
- Added keyboard/gamepad pause handling in GameBootstrap. Escape/Start toggles Playing/Paused; it is suppressed while the developer console or an interactive rebind is active.
- Desktop cursor is unlocked and shown while paused, locked/hidden during play, and released when GameBootstrap is destroyed. Mobile cursor behavior is unchanged.
- Added `Tools > Karachi > Stage 4 > Generate HUD Pause and Settings UI`. It creates the pause button for touch, settings panel, controls shortcut, toggles and cycling setting buttons on the runtime Canvas.
- The controls panel remains a separate Stage 1 generator; the pause menu links to it when present. The UI uses cycle buttons instead of legacy Dropdown templates to reduce runtime UI complexity. The same generator also creates a free-roam HUD for cash, environment/time/weather, movement mode and speed, plus an on-screen pause button for touch devices.

**Changed files:**
- Added: Assets/Karachi/Scripts/UI/KarachiPauseMenuController.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiPauseMenuSetup.cs
- Added: Assets/Karachi/Scripts/UI/KarachiRuntimeHudController.cs
- Modified: Assets/Karachi/Scripts/Gameplay/GameBootstrap.cs
- Modified: Assets/Karachi/Scripts/Core/KarachiInputService.cs
- Modified: Assets/Karachi/Scripts/Editor/KarachiReleaseAudit.cs
- Modified: PROGRESS.md.

**Local validation:** generate controls UI first, then pause/settings/HUD UI. Verify Escape/gamepad Start and the on-screen pause button, cursor unlock, resume, controls shortcut, all setting cycles, save persistence, and mobile touch. No generated Canvas or Play Mode UI test has been run remotely.


### Phase 38 — Stage 3/5 harbour speedboat model and boarding workflow

- Added an original custom-mesh harbour speedboat prefab factory: `Tools > Karachi > Stage 3 > Generate Harbour Speedboat Prefab`.
- The model includes a custom hull/deck, cockpit, driver console, windshield, rear engine cover, safety rails and bow lights. It is authored in the same full-size local dimensions used by the four-point buoyancy controller.
- Added `KarachiBoatTestInteraction` for keyboard and mobile touch boarding/exiting. It switches the PlayerController into the Boat input context and exits through the shared vehicle exit path.
- Added `Tools > Karachi > Generate Harbour Speedboat Test Vehicle`, which instantiates the generated prefab with Rigidbody, hull collider, VehicleInputAdapter, BoatBuoyancyController and boarding interaction.
- The existing mobile controls generator already creates Boat thrust/reverse/horn/exit controls; the new interaction component now consumes the exit/enter touch event.

**Changed files:**
- Added: Assets/Karachi/Scripts/Editor/KarachiBoatVehicleFactory.cs
- Added: Assets/Karachi/Scripts/Editor/KarachiBoatTestSetup.cs
- Added: Assets/Karachi/Scripts/Gameplay/KarachiBoatTestInteraction.cs
- Modified: PROGRESS.md.

**Limitations:** the boat only receives buoyancy/thrust in the existing OSM coastal-water mask. The setup tool places it near the current player, so move it to the Sea View/coastal water before expecting it to move. Verify hull clearance, boarding position, water sampling and mobile controls in Play Mode.
