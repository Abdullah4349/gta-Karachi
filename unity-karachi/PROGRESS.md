# Karachi Streets — Progress

**Last updated:** 2026-12-27  
**Unity project:** unity-karachi/  
**Audit branch:** feature/greater-karachi-osm-expansion  
**Audited HEAD:** c8a60bb52295d963449791c74a1b3f836d8a0f88  
**Unity editor recorded in project:** 6000.7.1f1

## Project direction

Third-person, single-player open-world free roam in Karachi for Android and Windows. No missions and no story. Game names, vehicle identities, signs, models, audio and other content must be original. No GTA content and no real vehicle brands.

## Stage status

| Stage | Status | Notes |
|---|---|---|
| Stage 0 — Audit and design | Approved by user | DESIGN.md and STAGE0_AUDIT.md reviewed and approved on 2026-12-27. |
| Stage 1 — Package/input/build foundation | In progress — Phase 1 inspected; awaiting local Unity validation | Read-only GitHub inspection completed. No package, scene, project setting or runtime code changed. See Stage 1 log below. |
| Stage 2 — Building/world pipeline verification | Not started | Requires Stage 0 approval. |
| Stage 3 — Environment art and original assets | Not started | Requires Stage 0 approval. |
| Stage 4 — Player, camera and vehicle feel | Not started | Requires Stage 0 approval. |
| Stage 5 — Traffic, pedestrians, weather, audio and city life | Not started | Requires Stage 0 approval. |
| Stage 6 — Performance, platform QA and release hardening | Not started | Requires Stage 0 approval. |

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

Stage 0 is prepared for review, not yet approved. Do not begin Stage 1 until the user explicitly approves both DESIGN.md and PROGRESS.md.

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
5. No source code, package manifest, lock file, scene, prefab, or ProjectSettings file has been changed in Stage 1 Phase 1.
6. No Unity compilation, Play Mode test, Android build, or Windows build has been run remotely. These require the user's local Unity Editor/toolchain.

### Next action — local validation gate

Open the project in Unity 6000.7.1f1, allow Package Manager resolution to finish, then provide:
- the complete Console errors (if any);
- Package Manager > In Project package status, especially errors for the listed mismatched packages;
- confirmation whether `Karachi_Main.unity` opens without missing scripts or package errors.

Do not click Update All, Reset Packages to Defaults, delete `packages-lock.json`, or change package versions yet.

