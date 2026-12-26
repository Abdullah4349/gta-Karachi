# Greater Karachi OSM Coverage and Build Pipeline

Audit baseline: 2026-12-26, from the committed main branch before the
feature/greater-karachi-osm-expansion changes. The new district-boundary
extractor is documented below; its output must still pass the build audit
before it is treated as the active Unity map.

## 1. Existing committed dataset (baseline)

The current Unity OSM manifest has 20 sectors and identifies 13 source tiles
focused on Empress Market/Saddar, M.A. Jinnah Road, Tower/Chundrigar,
Kharadar/Mithadar, Lyari, the western Karachi Port area, Clifton/Teen Talwar,
Clifton Block 4 and the Sea View promenade.

| Feature | Original manifest count |
|---|---:|
| Road ways | 4,538 |
| Building footprints parsed | 10,554 |
| Building footprints stored in sector files | 4,903 |
| Parks | 512 |
| Water polygons | 6 |
| POIs | 4,113 |
| Sectors | 20 |

The original extractor silently capped individual sectors at 900 buildings.
That means **5,651 parsed building footprints are absent** from the committed
20-sector data. The manifest's original totals.buildings describes parsed
source features, not the number persisted in the sector JSON files.

The stored feature envelope is approximately:

- Latitude: **24.77874° N to 24.88828° N**
- Longitude: **66.97661° E to 67.05437° E**
- Approximately **7.9 km east-west by 12.2 km north-south**

This is a feature-data envelope, not a city boundary. The current committed
sector files do not demonstrate coverage of Orangi, North Nazimabad, Federal B
Area, Gulshan-e-Iqbal, Gulistan-e-Jauhar, Korangi, Landhi, Shah Faisal Town,
Malir, Port Qasim or other outer settlements.

## 2. Greater Karachi district boundary source

The feature branch adds:

**Assets/Karachi/Data/Boundaries/karachi-districts.geojson**

It contains seven OSM-derived district polygons and records their OSM relation
IDs and snapshot metadata:

| District polygon | OSM relation |
|---|---:|
| West / Orangi | 16347667 |
| Central / Nazimabad | 16349281 |
| East / Gulshan | 16350242 |
| Korangi | 16350632 |
| South / Karachi | 16350836 |
| Keamari | 16351022 |
| Malir | 16351916 |

The file identifies OpenStreetMap contributors as its source, declares ODbL 1.0
and records a **2026-08-13** snapshot. Its own precision note says it is for
administrative orientation, not cadastral or statistical measurement. It is a
practical OSM coverage boundary for the game build, not a legal land-survey
boundary. The official Commissioner Karachi area/maps page is a separate
reference for the seven-district administrative structure:
https://www.commissionerkarachi.gos.pk/area-maps.

The union's coordinate envelope is approximately 66.28623° E to 67.58278° E
and 24.42735° N to 25.67680° N. This is the boundary file's envelope, not a
promise that every location inside it has mapped buildings or roads.

## 3. New Greater Karachi extraction pipeline

The feature branch adds a reproducible pipeline:

1. **scripts/extract-karachi-osm.py** downloads the current Geofabrik Pakistan
   OSM PBF (or accepts a supplied PBF), verifies the download's MD5 sidecar,
   validates the seven OSM district relation IDs, unions the polygons with
   Shapely and clips the PBF using osmium extract --strategy smart.
2. PyOsmium reads the clipped PBF with node locations and area processing. It
   writes line-delimited JSON (NDJSON) as a stream, rather than one giant
   in-memory JSON array. A sidecar records the PBF URL/hash/timestamp, boundary
   relations, source counts, attribution and license.
3. **scripts/build-karachi-osm.mjs --input-ndjson** reads one source record at a
   time and appends the relevant feature to stable Unity sectors.
4. The builder clips road, railway, waterway and coastline linework to the
   sector cell. It stores building footprints, parks/open space, water
   polygons, land-use polygons and named POIs in the sector files.
5. **scripts/audit-karachi-osm.mjs --strict** checks manifest/file counts,
   buildings omitted, line-feature sector bounds, source totals, ODbL metadata
   and orphan sector files before the output can be accepted.

The new Unity schema includes railway, waterway, coastline-reference and
land-use collections. The sector baker builds combined railway and waterway
ribbons; coastline references remain data for shoreline/terrain generation
rather than being rendered as an arbitrary wide line. The baker also uses one
combined static building mesh collider per sector instead of one collider
GameObject for every building.

### Run locally (Linux, WSL or Git Bash environment)

Install the command-line and Python dependencies:

    sudo apt-get update
    sudo apt-get install -y osmium-tool
    python -m pip install osmium shapely

Run the extract, sector build and strict audit:

    python scripts/extract-karachi-osm.py --out-json build/karachi-districts.osm.ndjson --work-dir build/osm-work
    node scripts/build-karachi-osm.mjs --input-ndjson build/karachi-districts.osm.ndjson --metadata build/karachi-districts.osm.ndjson.metadata.json --out-dir unity-karachi/Assets/Karachi/Data/Osm
    node scripts/audit-karachi-osm.mjs --osm-dir unity-karachi/Assets/Karachi/Data/Osm --strict

**Warning:** The out-dir is a replacement build target. The builder
regenerates that directory's manifest and sector JSONs; it does not merge a
partial regional extract with older sector files. Build the full intended
boundary before replacing the active Unity dataset.

### Run through GitHub Actions

The new workflow is
.github/workflows/karachi-greater-osm-extract.yml. It is configured for a
feature-branch push and manual dispatch. A manual run can optionally set
commit_generated_data=true to commit the strictly audited manifest and
sector files to the selected branch; by default the workflow uploads an
artifact and does not replace the committed Unity dataset.

The workflow runs syntax checks, PBF extraction, NDJSON sector baking and the
strict auditor before it uploads the artifact. It does not open Unity or run
Play Mode tests.

## 4. Important limitations and remaining map work

- The new PBF extraction workflow must complete and the output must pass the
  strict audit before the expanded sectors are installed into the Unity
  project. The current 20 committed JSON files are still the original baseline
  until that build output is committed.
- OSM geometry quality varies by neighbourhood. A district polygon does not
  imply that every street, building, footpath or industrial parcel is mapped.
- OSM multipolygon inner rings are counted in extraction metadata but not
  reconstructed into the current single-ring Unity polygon model. This can
  simplify holes in parks, buildings, water and land-use polygons.
- Coastline ways are retained as reference geometry. They are not yet converted
  into a verified continuous ocean/terrain mesh for all seven districts.
- Railway and waterway linework are included and their render ribbons are
  generated by the sector baker. Dedicated station platforms, track sleepers,
  bridges, culverts and underpasses still need detailed geometry and collision
  review.
- The current Unity UI has HUD/touch foundations; a fully interactive
  geographic full-screen map, neighbourhood labels and route selection still
  need to be implemented.
- District-wide hero landmarks and unique meshes still need their own verified
  position/model work.
- The repository has not been compiled or opened in Unity by this cloud
  workflow. Unity 6000.7.1f1 compilation, prefab baking, Play Mode, visual
  shoreline inspection, driving across sectors, collision tests and frame-time
  profiling must be performed in the Unity Editor.

## 5. Unity integration checklist

After a strict data audit passes:

1. Open unity-karachi with Unity **6000.7.1f1**.
2. Run Tools > Karachi > 3. Open OSM Sector Baker Window and bake every
   sector listed in the generated manifest.
3. Assign road, building, park, railway and waterway materials in the baker.
4. Run Tools > Karachi > 6. Create & Bind World Streamer.
5. Assign the player Transform to KarachiWorldStreamer.
6. Verify road endpoints at adjacent sector borders, bridges/overpasses,
   railway alignment, waterway height, building collisions, shoreline gaps,
   sector unload/reload and vehicle handling in Play Mode.
7. Only then consider the expanded map active and commit the generated prefab
   and mesh assets according to the repository's asset-size policy.

## 6. Attribution and licensing

Keep the following with every redistributed OSM-derived dataset:

- **© OpenStreetMap contributors**
- **Open Database License (ODbL) 1.0**

OSM copyright and license information: https://www.openstreetmap.org/copyright.
Geofabrik extracts: https://download.geofabrik.de/asia/pakistan.html.
