# GTA Karachi — Asset Directory Contract

Place real, licensed (CC0 / CC-BY) local 3D assets into these folders and flip `"available": true` + `"status": "ready"` inside `/public/assets/manifest.json`. The game's `AssetPipeline` automatically loads available assets using `GLTFLoader` + `DRACOLoader` + `KTX2Loader` + `HDRLoader`, caches them, maps wheels/steering/headlights/animations, and falls back gracefully when a file is absent.

## Folders
- `vehicles/` — Mehran, Qingqi, CD 70, W-11 Bus, Corolla, Civic, Alto, Yamaha (`.glb`, facing `+Z`, wheels resting at `Y=0`, node names listed in `manifest.json`)
- `characters/` — Rigged humanoid GLBs with skeletal clips (`Idle`, `Walk`, `Run`, `Jump`)
- `buildings/` — Modular Saddar colonial facades & district buildings (`Building_LOD0` / `Building_LOD1`)
- `landmarks/` — Hero GLB landmarks (`empress_market.glb`, `mazar_e_quaid.glb`)
- `street-props/` — Vendor carts, transformers, bus stops, benches, bollards
- `vegetation/` — Palm trees and neem street trees
- `textures/` — Seamless 1K/2K PBR maps (`_albedo`, `_normal`, `_rough`, `_ao`)
- `hdr/` — Outdoor equirectangular `.hdr` environment maps (`karachi_golden.hdr`, etc.)
