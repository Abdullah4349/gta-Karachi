# Greater Karachi OSM Coverage and Build Report

**Dataset build:** 2026-12-26  
**Unity project:** Unity 6.7.1 LTS (6000.7.1f1)  
**Feature branch:** feature/greater-karachi-osm-expansion  
**Dataset commit:** e80c266 (audited sector data, map atlas and map manifest)

This report distinguishes the old central-city extract from the new seven-district
OSM build. The new data is committed under Assets/Karachi/Data/Osm/; the
browser game's public/assets/osm/ data and browser game implementation were
not replaced.

## 1. Active committed Greater Karachi dataset

The new data was extracted from the Geofabrik Pakistan OSM PBF, clipped against
the union of seven OSM district polygons, partitioned into Unity's 500-unit
sectors, and checked by the strict dataset auditor.

| Feature | OSM source features | Stored in sector data |
|---|---:|---:|
| Road ways | 102,944 | 115,414 clipped road fragments |
| Building footprints | 100,853 | 100,853 |
| Railway ways | 481 | 642 clipped fragments |
| Waterway lines | 1,065 | 1,579 clipped fragments |
| Coastline ways | 97 | 261 clipped fragments |
| Parks/open spaces | 3,208 | 3,208 |
| Water polygons | 276 | 276 |
| Land-use polygons | 1,889 | 1,889 |
| Named points of interest and place labels | 39,980 | 39,980 |
| Unity sectors | — | **657** |

**Building loss: 0.** The previous hidden 900-building-per-sector cap has been
removed. The 100,853 footprints parsed by the extractor are all written to
sector data.

The stored feature envelope is approximately:

- Latitude: **24.47507° N to 25.66383° N**
- Longitude: **66.30810° E to 67.55538° E**
- Approximately **126 km east-west by 132 km north-south**

This is the envelope of the mapped features, not a claim that every location
inside it has complete OSM coverage. The selected OSM boundary union extends
from 66.286231° E to 67.582775° E and 24.427352° N to 25.676796° N. The
extractor clips OSM features to the actual union polygons; the envelope is
only a convenient summary.

## 2. Geographic boundary used

The boundary snapshot is stored at:

Assets/Karachi/Data/Boundaries/karachi-districts.geojson

It contains seven OSM-derived district relations:

| District area | OSM relation |
|---|---:|
| West / Orangi | 16347667 |
| Central / Nazimabad | 16349281 |
| East / Gulshan | 16350242 |
| Korangi | 16350632 |
| South / Karachi | 16350836 |
| Keamari | 16351022 |
| Malir | 16351916 |

The boundary snapshot is dated **2026-08-13** and identifies OpenStreetMap
contributors and ODbL 1.0. Its precision statement describes the polygons as
administrative orientation boundaries, not cadastral or statistical survey
data. They are a practical playable-world coverage boundary, not a legal
land-survey boundary. The official Commissioner Karachi area/maps page is a
separate source for the seven-district administrative structure:
https://www.commissionerkarachi.gos.pk/area-maps.

The PBF used in this build was the Geofabrik Pakistan extract with
Last-Modified Fri, 25 Dec 2026 23:38:23 GMT and verified MD5
ba233ce4f0e97ecf443fb87f85261224. Source details are recorded in
Assets/Karachi/Data/Osm/extract-metadata.json.

## 3. Sector integrity audit

The final build reports:

- **657** manifest sectors; the directory is regenerated from the manifest.
- **100,853 / 100,853** building footprints stored; zero omitted.
- **0 / 676,850** road-fragment points outside their assigned sector cell.
- All **652,135 source road vertices** are retained; sector clipping adds
  boundary points without dropping source vertices.
- Railway points: **0 / 4,260** outside their sector; waterway points:
  **0 / 10,223**; coastline points: **0 / 3,538**.
- The generated 2,180 × 2,304 atlas contains 7 district labels and up to 80
  collision-spaced neighbourhood/locality labels sourced from named OSM place features.
- No missing sector file or manifest/file count mismatch.
- No feature geometry outside the selected district union's bounding envelope.
- No failed fetch tiles; coverage metadata is marked complete for the selected
  boundary extraction.

The extractor's boundary-clipping metadata records 251 source ways split by
the district boundary, 3 ways clipped away, 108,781 line pieces and 142,194
polygon pieces. One named POI node outside the boundary was excluded. The
strict auditor completed successfully:

PASS: counts, files, sector assignments, and declared coverage checks are consistent.

Roads, railways, waterways and coastline references are clipped again at
sector boundaries. That preserves the common 500-unit Unity grid and avoids
copying an entire long road into each intersected sector.

## 4. Build pipeline

The reproducible extraction pipeline is:

1. scripts/extract-karachi-osm.py downloads (or accepts) a Geofabrik
   Pakistan PBF, verifies the download checksum, validates the seven district
   relation IDs, clips the PBF and writes streamed NDJSON plus source metadata.
2. PyOsmium reads road, building, park, water, railway, coastline, land-use and
   named POI geometry. Shapely clips lines and polygons to the district union.
3. scripts/build-karachi-osm.mjs --input-ndjson streams source features into
   stable Unity sectors. It preserves all road vertices so real intersections
   survive, splits line features at sector cells and does not silently cap
   buildings.
4. scripts/audit-karachi-osm.mjs --strict checks counts, sector bounds,
   coverage metadata, building loss, ODbL attribution and orphan files.
5. scripts/build-karachi-world-map.py creates a north-up map atlas from the
   same sector data, with road hierarchy, parks, water, railways, coastline
   references and district labels.
6. The GitHub Actions workflow uploads the atlas/data artifact and commits the
   audited Unity OSM data to the feature branch.

To rebuild locally on Linux, WSL or Git Bash with Python and Node installed:

    sudo apt-get update
    sudo apt-get install -y osmium-tool
    python -m pip install osmium shapely pillow

    python scripts/extract-karachi-osm.py --out-json build/karachi-districts.osm.ndjson --work-dir build/osm-work

    node scripts/build-karachi-osm.mjs --input-ndjson build/karachi-districts.osm.ndjson --metadata build/karachi-districts.osm.ndjson.metadata.json --out-dir build/greater-karachi-osm

    node scripts/audit-karachi-osm.mjs --osm-dir build/greater-karachi-osm --strict

    python scripts/build-karachi-world-map.py --osm-dir build/greater-karachi-osm --boundary unity-karachi/Assets/Karachi/Data/Boundaries/karachi-districts.geojson --output-png unity-karachi/Assets/Karachi/Textures/GreaterKarachiWorldMap.png --manifest-out build/greater-karachi-osm/map-manifest.json

**Important:** --out-dir is a replacement build target, not a merge target.
Build the whole selected district coverage before replacing the active Unity
dataset. The browser game's default public/assets/osm/ path is preserved.

## 5. Unity integration

### Sector geometry

The Editor baker now reads every sector in the manifest. It generates combined
road/building meshes, a simplified oriented-box building LOD for distant views,
optional combined static building colliders per sector, railway/waterway
ribbons, OSM water-polygon meshes (when a water material is assigned), park
meshes and the existing bridge/roundabout prefab. Far streamed sectors force
the simplified building LOD; near/mid sectors return to automatic LOD selection.
Temporary per-feature meshes are released immediately after combination to
limit Editor memory growth. The WorldStreamer queues sector transitions in
small batches (three changes per frame by default), destroys out-of-range
sector instances instead of retaining all visited sectors as inactive objects,
and forces simplified building LOD in far sectors.

After opening unity-karachi in Unity 6000.7.1f1:

1. Let Unity import the updated OSM JSON and GreaterKarachiWorldMap.png.
2. Run Tools > Karachi > 1. Configure URP & Physics Layers.
3. Run Tools > Karachi > 2. Generate Default ScriptableObject Assets if the
   ScriptableObject assets are not already present.
4. Open Tools > Karachi > 3. Open OSM Sector Baker Window.
5. Assign road, building, park, rail, waterway and water-polygon materials.
6. Bake all OSM sectors. This creates Sector_x_z.prefab files under
   Assets/Karachi/Prefabs/Sectors/.
7. Run Tools > Karachi > 6. Create & Bind World Streamer.
8. Assign the player Transform to KarachiWorldStreamer.
9. Run Tools > Karachi > 7. Create Full-City World Map UI. The editor installer
   creates the map Canvas, aspect-correct atlas, MAP toggle, player/destination
   markers, route overlay and KarachiRoadNavigator in the open scene. It
   assigns the player automatically if a GameObject tagged Player is found;
   otherwise assign Player Transform on both map components in the Inspector.
10. Save the scene. In Play Mode open MAP, press LOAD ROADS, then click the
    atlas to choose a destination and draw a road-network route.

### Full-city map UI

The full-city atlas is:

Assets/Karachi/Textures/GreaterKarachiWorldMap.png

Its coordinate metadata is:

Assets/Karachi/Data/Osm/map-manifest.json

Use the editor installer rather than creating the Canvas manually:

1. Open the gameplay scene in Unity 6000.7.1f1 and let the map PNG and JSON
   manifest finish importing.
2. Run Tools > Karachi > 7. Create Full-City World Map UI.
3. The tool creates a map panel, north-up atlas RawImage with preserved aspect
   ratio, MAP toggle button, player/destination markers, route overlay,
   navigation status label and KarachiRoadNavigator.
4. It assigns the player automatically when a GameObject tagged Player is
   found. Otherwise assign the player Transform to both the map controller and
   road navigator in the Inspector.
5. Enter Play Mode, open MAP, press LOAD ROADS and click a destination.

KarachiRoadNavigator loads only the roads arrays from the sector JSONs,
builds the graph incrementally, uses the road-grid spatial index to snap the
player/destination, and uses A* to draw a route. The OSM builder preserves all
road vertices so junction nodes are not discarded by visual simplification.
The route is a road-network path, not turn-by-turn voice guidance; route
quality still depends on OSM connectivity, bridge/layer tags and the selected
road snap radius. Profile graph build time, memory and route quality in Unity.

## 6. Known limitations and remaining production work

- OSM coverage and feature detail vary by neighbourhood. A district boundary
  does not imply every street, building, alley, footpath or parcel is mapped.
- The boundary snapshot is for administrative orientation, not an official
  cadastral or statistical survey.
- PyOsmium recorded 362 inner rings across multipolygon features. The current
  Unity polygon schema stores outer rings but does not reconstruct those holes;
  this can simplify park, water and land-use geometry.
- Coastline ways are stored and shown in the atlas, but are not yet converted
  into a verified continuous 3D ocean floor/terrain/coastal mesh for the full
  seven-district extent.
- Land-use polygons are in the dataset and atlas; district-specific 3D zoning
  styles and industrial/residential building treatments still need to be baked.
- Railway and waterway ribbons are generated by the baker. Detailed stations,
  rail sleepers, bridges, culverts and underpass collision still need review.
- Unique hero models and verified scene placements for Empress Market,
  Mazar-e-Quaid, Frere Hall, Mohatta Palace, Masjid-e-Tooba, Dolmen Mall,
  Bahria Icon Tower and other landmarks remain separate art/placement work.
- The existing Unity minimap is camera-based. The new full map controller
  supports a live player marker, destination selection and route overlay. The
  A* navigator is integrated against the OSM road graph but still needs Unity
  profiling and route-quality testing on the full sector set.
- The repository's cloud workflow cannot run Unity Editor. The project has not
  been compiled or opened in Unity here. Prefab baking, scene setup, Play Mode,
  visual boundary checks, continuous driving across the expanded districts,
  collider checks, streaming/memory tests and performance profiling must be
  performed in Unity 6000.7.1f1.

## 7. Licensing

Keep the following with every redistributed OSM-derived dataset and atlas:

- **© OpenStreetMap contributors**
- **Open Database License (ODbL) 1.0**

OSM copyright and license information: https://www.openstreetmap.org/copyright.  
Geofabrik Pakistan extract: https://download.geofabrik.de/asia/pakistan.html.
