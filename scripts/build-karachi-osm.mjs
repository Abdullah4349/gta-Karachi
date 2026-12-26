#!/usr/bin/env node
/**
 * Reproducible OpenStreetMap Extractor & 500-Unity-unit Sector Partitioner for Karachi Streets.
 *
 * Uses the exact same projection as src/game/geoCoords.ts:
 *   Origin: Empress Market (24.8615° N, 67.0289° E)
 *   WORLD_GEO_SCALE = 0.20 (+X = East, -Z = North, +Z = South)
 *   SECTOR_SIZE = 500 Unity units (2,500 real-world metres at WORLD_GEO_SCALE 0.20; center at sx * 500, sz * 500)
 *
 * Data source:
 *   Official OpenStreetMap API v0.6 JSON (https://api.openstreetmap.org/api/0.6/map.json)
 *   (or --input <file.osm.json> for offline Overpass/OSM JSON extracts).
 *
 * Usage:
 *   node scripts/build-karachi-osm.mjs --fetch
 *   node scripts/build-karachi-osm.mjs --fetch --bbox SOUTH,WEST,NORTH,EAST --tile-degrees 0.01
 *   node scripts/build-karachi-osm.mjs --input raw-karachi.osm.json --out-dir unity-karachi/Assets/Karachi/Data/Osm
 *
 * Optional flags:
 *   --out-dir PATH                  Output OSM folder (default: public/assets/osm)
 *   --max-tiles N                   Guard for bbox fetches (default: 600)
 *   --max-buildings-per-sector N    Explicit cap; unlimited by default
 *
 * License: © OpenStreetMap contributors, available under ODbL 1.0.
 */

import fs from 'node:fs';
import path from 'node:path';

const KARACHI_ORIGIN = { lat: 24.8615, lng: 67.0289 };
const METRES_PER_DEG_LAT = 110766;
const METRES_PER_DEG_LNG = Math.cos((KARACHI_ORIGIN.lat * Math.PI) / 180) * 111320;
const WORLD_GEO_SCALE = 0.20;
const SECTOR_SIZE = 500;

// Focused, authentic Karachi district tiles (~0.011° x 0.011° each)
// Covers Saddar / Empress Market / Burns Rd, M.A. Jinnah, Tower/Chundrigar,
// Mazar-e-Quaid/Numaish, Lyari, Clifton/Teen Talwar, Sea View, and Karachi Port.
const CORE_TILES = [
  // Saddar & Empress Market core (sector 0,0)
  { name: 'empress_market_core', s: 24.856, w: 67.022, n: 24.867, e: 67.035 },
  { name: 'saddar_west_burns_rd', s: 24.852, w: 67.011, n: 24.864, e: 67.022 },
  { name: 'saddar_east_lines_area', s: 24.856, w: 67.035, n: 24.867, e: 67.046 },
  { name: 'saddar_south_frere_hall', s: 24.844, w: 67.022, n: 24.856, e: 67.035 },
  // M.A. Jinnah / Numaish / Mazar-e-Quaid
  { name: 'mazar_e_quaid_numaish', s: 24.868, w: 67.034, n: 24.880, e: 67.047 },
  { name: 'ma_jinnah_central', s: 24.864, w: 67.015, n: 24.873, e: 67.027 },
  // I.I. Chundrigar / Merewether Tower / Kharadar
  { name: 'merewether_tower_chundrigar', s: 24.845, w: 66.994, n: 24.856, e: 67.011 },
  { name: 'kharadar_mithadar', s: 24.854, w: 66.998, n: 24.864, e: 67.011 },
  // Lyari
  { name: 'lyari_central', s: 24.867, w: 66.990, n: 24.878, e: 67.004 },
  // Karachi Port / Keamari
  { name: 'karachi_port_west', s: 24.824, w: 66.980, n: 24.835, e: 66.995 },
  // Clifton / Teen Talwar
  { name: 'clifton_teen_talwar', s: 24.822, w: 67.026, n: 24.834, e: 67.039 },
  { name: 'clifton_block_4', s: 24.808, w: 67.024, n: 24.820, e: 67.037 },
  // Sea View Coastline
  { name: 'sea_view_promenade', s: 24.790, w: 67.031, n: 24.802, e: 67.045 },
];

const CLI_ARGS = process.argv.slice(2);

function getArgValue(args, flag, fallback = null) {
  const index = args.indexOf(flag);
  return index >= 0 && index + 1 < args.length ? args[index + 1] : fallback;
}

// Preserve the browser game's existing output path by default. Unity can build
// the same source data directly into Assets/Karachi/Data/Osm with --out-dir.
const OUT_DIR = path.resolve(process.cwd(), getArgValue(CLI_ARGS, '--out-dir', 'public/assets/osm'));
const SECTORS_DIR = path.join(OUT_DIR, 'sectors');

function parseBBox(raw) {
  if (!raw) return null;
  const values = raw.split(',').map(Number);
  if (values.length !== 4 || values.some((v) => !Number.isFinite(v))) {
    throw new Error('--bbox must be south,west,north,east in decimal degrees.');
  }
  const [s, w, n, e] = values;
  if (s >= n || w >= e || s < -90 || n > 90 || w < -180 || e > 180) {
    throw new Error('--bbox has invalid geographic bounds.');
  }
  return { s, w, n, e };
}

function buildTilesForBBox(bbox, tileDegrees) {
  const tiles = [];
  let row = 0;
  for (let south = bbox.s; south < bbox.n - 1e-10; south += tileDegrees, row++) {
    let col = 0;
    const north = Math.min(bbox.n, south + tileDegrees);
    for (let west = bbox.w; west < bbox.e - 1e-10; west += tileDegrees, col++) {
      const east = Math.min(bbox.e, west + tileDegrees);
      tiles.push({
        name: `bbox_r${row}_c${col}`,
        s: south,
        w: west,
        n: north,
        e: east,
      });
    }
  }
  return tiles;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function wgs84ToLocal(lat, lng) {
  return {
    x: round1((lng - KARACHI_ORIGIN.lng) * METRES_PER_DEG_LNG * WORLD_GEO_SCALE),
    z: round1(-(lat - KARACHI_ORIGIN.lat) * METRES_PER_DEG_LAT * WORLD_GEO_SCALE),
  };
}

function normalizeHighway(raw) {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'motorway' || s === 'motorway_link') return 'motorway';
  if (s === 'trunk' || s === 'trunk_link') return 'trunk';
  if (s === 'primary' || s === 'primary_link') return 'primary';
  if (s === 'secondary' || s === 'secondary_link') return 'secondary';
  if (s === 'tertiary' || s === 'tertiary_link') return 'tertiary';
  if (s === 'residential' || s === 'unclassified' || s === 'living_street') return 'residential';
  if (s === 'service') return 'service';
  if (s === 'footway' || s === 'pedestrian' || s === 'path') return 'footway';
  return null;
}

function widthForClass(hw) {
  switch (hw) {
    case 'motorway':
    case 'trunk':
      return 20;
    case 'primary':
      return 16;
    case 'secondary':
      return 13;
    case 'tertiary':
      return 10.5;
    case 'residential':
      return 8.5;
    case 'service':
      return 6.5;
    case 'footway':
      return 3.0;
    default:
      return 8.5;
  }
}

function lanesForClass(hw, rawLanes) {
  const parsed = Number(rawLanes);
  if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10) return Math.round(parsed);
  if (hw === 'motorway' || hw === 'trunk') return 4;
  if (hw === 'footway') return 1;
  return 2;
}

function parseOneway(raw, junction) {
  const s = String(raw ?? '').toLowerCase();
  if (s === 'yes' || s === 'true' || s === '1') return { oneway: true, onewayDir: 1 };
  if (s === '-1' || s === 'reverse') return { oneway: true, onewayDir: -1 };
  if (junction === 'roundabout' || junction === 'circular') return { oneway: true, onewayDir: 1 };
  return { oneway: false, onewayDir: 0 };
}

function simplifyPolyline(pts, maxPts = 18) {
  if (pts.length <= maxPts) return pts;
  const out = [pts[0]];
  const step = (pts.length - 1) / (maxPts - 1);
  for (let i = 1; i < maxPts - 1; i++) {
    out.push(pts[Math.round(i * step)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function polygonBounds(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

function computeOrientedBox(pts) {
  let longest = 0;
  let angle = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dz = pts[i + 1].z - pts[i].z;
    const len = Math.hypot(dx, dz);
    if (len > longest) {
      longest = len;
      angle = Math.atan2(dx, dz);
    }
  }
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const b = polygonBounds(pts);
  const cx = (b.minX + b.maxX) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of pts) {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return {
    x: round1(cx),
    z: round1(cz),
    w: round1(Math.max(2.5, Math.min(110, maxU - minU))),
    d: round1(Math.max(2.5, Math.min(110, maxV - minV))),
    rotationY: Math.round(angle * 1000) / 1000,
  };
}

function styleHintForBuilding(tags, cx, cz) {
  const bType = String(tags.building ?? '').toLowerCase();
  if (['commercial', 'office', 'retail', 'hotel', 'bank'].includes(bType)) return 'commercial';
  if (['industrial', 'warehouse', 'factory'].includes(bType)) return 'industrial';
  if (['mosque', 'school', 'hospital', 'university', 'civic'].includes(bType)) return 'colonial';
  if (cz > 500) return 'coastal';
  if (Math.hypot(cx, cz) < 420) return 'colonial';
  return 'residential';
}

function parseElements(elements) {
  // Build node lookup table for OSM API v0.6 JSON (where ways reference node IDs)
  const nodes = new Map();
  for (const el of elements) {
    if (el && el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const roads = [];
  const buildings = [];
  const parks = [];
  const water = [];
  const railways = [];
  const waterways = [];
  const coastlines = [];
  const pois = [];
  const seenIds = new Set();

  for (const el of elements) {
    if (!el || !el.tags) continue;
    const uid = `${el.type}_${el.id}`;
    if (seenIds.has(uid)) continue;
    seenIds.add(uid);

    if (el.type === 'node') {
      const name = el.tags.name || el.tags['name:en'];
      const kind = el.tags.amenity || el.tags.historic || el.tags.tourism || el.tags.shop ||
        el.tags.railway || el.tags.public_transport || el.tags.healthcare || el.tags.aeroway ||
        el.tags.leisure || el.tags.man_made || el.tags.emergency;
      if (name && kind && typeof el.lat === 'number' && typeof el.lon === 'number') {
        const pt = wgs84ToLocal(el.lat, el.lon);
        pois.push({ id: `osm_p_${el.id}`, name: String(name), kind: String(kind), x: pt.x, z: pt.z });
      }
      continue;
    }

    if (el.type !== 'way') continue;

    // Support both Overpass `geometry` and OSM v0.6 `nodes`
    let rawPts = null;
    if (Array.isArray(el.geometry) && el.geometry.length >= 2) {
      rawPts = el.geometry;
    } else if (Array.isArray(el.nodes) && el.nodes.length >= 2) {
      const resolved = [];
      for (const nid of el.nodes) {
        const n = nodes.get(nid);
        if (n) resolved.push(n);
      }
      if (resolved.length >= 2) rawPts = resolved;
    }
    if (!rawPts) continue;

    const pts = rawPts.map((g) => wgs84ToLocal(g.lat, g.lon));
    const tags = el.tags;

    if (tags.highway) {
      const hw = normalizeHighway(tags.highway);
      if (!hw) continue;
      const b = polygonBounds(pts);
      if (Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) < 2.5) continue;
      const junction = tags.junction ? String(tags.junction).toLowerCase() : undefined;
      const { oneway, onewayDir } = parseOneway(tags.oneway, junction);
      const rawWidth = Number(tags.width);
      const width = Number.isFinite(rawWidth) && rawWidth >= 2 && rawWidth <= 40
        ? round1(Math.max(3, rawWidth * WORLD_GEO_SCALE * 2.2))
        : widthForClass(hw);
      const layerNum = Number(tags.layer);
      const layer = Number.isFinite(layerNum) ? Math.max(-2, Math.min(3, Math.round(layerNum))) : 0;
      const simp = simplifyPolyline(pts, 20);
      roads.push({
        id: `osm_r_${el.id}`,
        name: String(tags.name || tags['name:en'] || hw),
        highway: hw,
        width,
        lanes: lanesForClass(hw, tags.lanes),
        oneway,
        onewayDir,
        ...(tags.surface ? { surface: String(tags.surface) } : {}),
        ...(tags.bridge && tags.bridge !== 'no' ? { bridge: true } : {}),
        ...(tags.tunnel && tags.tunnel !== 'no' ? { tunnel: true } : {}),
        ...(layer !== 0 ? { layer } : {}),
        ...(junction ? { junction } : {}),
        points: simp,
        minX: b.minX,
        maxX: b.maxX,
        minZ: b.minZ,
        maxZ: b.maxZ,
        source: 'osm',
      });
    } else if (
      tags.railway &&
      !['abandoned', 'disused', 'razed', 'construction', 'proposed'].includes(String(tags.railway).toLowerCase())
    ) {
      const b = polygonBounds(pts);
      const railKind = String(tags.railway).toLowerCase();
      const railWidth = Number(tags.width);
      const width = Number.isFinite(railWidth) && railWidth >= 1 && railWidth <= 30
        ? round1(railWidth * WORLD_GEO_SCALE)
        : (railKind === 'narrow_gauge' ? 0.55 : 1.0);
      railways.push({
        id: `osm_rw_${el.id}`,
        name: String(tags.name || tags['name:en'] || railKind),
        kind: railKind,
        width,
        points: simplifyPolyline(pts, 32),
        ...b,
        source: 'osm',
      });
    } else if (tags.natural === 'coastline') {
      const b = polygonBounds(pts);
      coastlines.push({
        id: `osm_coast_${el.id}`,
        name: String(tags.name || tags['name:en'] || 'Coastline'),
        kind: 'coastline',
        width: 0,
        points: simplifyPolyline(pts, 64),
        ...b,
        source: 'osm',
      });
    } else if (
      tags.waterway &&
      ['river', 'stream', 'canal', 'drain', 'ditch', 'tidal_channel'].includes(String(tags.waterway).toLowerCase())
    ) {
      const b = polygonBounds(pts);
      const rawWidth = Number(tags.width);
      const width = Number.isFinite(rawWidth) && rawWidth >= 1 && rawWidth <= 500
        ? round1(rawWidth * WORLD_GEO_SCALE)
        : (tags.waterway === 'river' || tags.waterway === 'canal' ? 3.0 : 0.6);
      waterways.push({
        id: `osm_wl_${el.id}`,
        name: String(tags.name || tags['name:en'] || tags.waterway),
        kind: String(tags.waterway),
        width,
        points: simplifyPolyline(pts, 48),
        ...b,
        source: 'osm',
      });
    } else if ((tags.building || tags['building:part']) && pts.length >= 4) {
      const b = polygonBounds(pts);
      const spanW = b.maxX - b.minX;
      const spanD = b.maxZ - b.minZ;
      if (spanW < 2.2 || spanD < 2.2 || spanW > 130 || spanD > 130) continue;
      const obb = computeOrientedBox(pts);
      const levels = Number(tags['building:levels'] ?? 0);
      const rawH = Number(tags.height ?? 0);
      const h = Number.isFinite(rawH) && rawH >= 3
        ? round1(Math.min(95, rawH))
        : Number.isFinite(levels) && levels >= 1
          ? round1(Math.min(95, levels * 3.5))
          : round1(7.5 + ((Math.abs(el.id) * 7) % 14));
      const ring = simplifyPolyline(pts, 14);
      if (ring.length >= 2 && ring[0].x === ring[ring.length - 1].x && ring[0].z === ring[ring.length - 1].z) {
        ring.pop();
      }
      buildings.push({
        id: `osm_b_${el.id}`,
        ...obb,
        h,
        ...(ring.length >= 3 ? { polygon: ring } : {}),
        ...((tags.building || tags['building:part']) !== 'yes'
          ? { buildingType: String(tags.building || tags['building:part']) }
          : {}),
        styleHint: styleHintForBuilding(tags, obb.x, obb.z),
        source: 'osm',
      });
    } else if (
      (['park', 'garden', 'playground'].includes(String(tags.leisure)) ||
        ['grass', 'recreation_ground', 'forest', 'meadow'].includes(String(tags.landuse))) &&
      pts.length >= 4
    ) {
      const ring = simplifyPolyline(pts, 16);
      if (ring.length >= 3) {
        parks.push({
          id: `osm_pk_${el.id}`,
          name: tags.name ? String(tags.name) : undefined,
          kind: String(tags.leisure || tags.landuse || 'park'),
          polygon: ring,
        });
      }
    } else if (
      (tags.natural === 'water' || tags.waterway === 'riverbank' || tags.landuse === 'basin') &&
      pts.length >= 4
    ) {
      const ring = simplifyPolyline(pts, 16);
      if (ring.length >= 3) {
        water.push({ id: `osm_wt_${el.id}`, name: tags.name ? String(tags.name) : undefined, polygon: ring });
      }
    }
  }

  return { roads, buildings, parks, water, railways, waterways, coastlines, pois };
}

async function fetchOsmApiTile(tile) {
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${tile.w},${tile.s},${tile.e},${tile.n}`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'KarachiStreetsBuilder/1.0 (https://www.openstreetmap.org/copyright)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(25_000),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${tile.name}`);
  }
  const json = await resp.json();
  if (!json || !Array.isArray(json.elements)) {
    throw new Error(`Invalid OSM JSON for ${tile.name}`);
  }
  return json;
}

function getSectorKey(x, threeZ) {
  // Sector X follows Unity +X. OSM source Z is flipped when converted to Unity,
  // so derive its sector index from the Unity-side sector formula as well.
  const half = SECTOR_SIZE * 0.5;
  const sx = Math.floor((x + half) / SECTOR_SIZE);
  const unitySz = Math.floor((-threeZ + half) / SECTOR_SIZE);
  const sz = -unitySz;
  return { sx, sz, key: `${sx}_${sz}` };
}

function clipSegmentToBounds(a, b, bounds) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dz, dz];
  const q = [
    a.x - bounds.minX,
    bounds.maxX - a.x,
    a.z - bounds.minZ,
    bounds.maxZ - a.z,
  ];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) {
      if (q[i] < 0) return null;
      continue;
    }
    const t = q[i] / p[i];
    if (p[i] < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }

  if (t1 - t0 < 1e-10) return null;
  return [
    { x: round1(a.x + t0 * dx), z: round1(a.z + t0 * dz) },
    { x: round1(a.x + t1 * dx), z: round1(a.z + t1 * dz) },
  ];
}

function clipPolylineToBounds(points, bounds) {
  const fragments = [];
  let current = [];

  const flush = () => {
    if (current.length >= 2) {
      let length = 0;
      for (let i = 1; i < current.length; i++) {
        length += Math.hypot(current[i].x - current[i - 1].x, current[i].z - current[i - 1].z);
      }
      if (length > 0.05) fragments.push(current);
    }
    current = [];
  };

  for (let i = 1; i < (points?.length ?? 0); i++) {
    const clipped = clipSegmentToBounds(points[i - 1], points[i], bounds);
    if (!clipped) {
      flush();
      continue;
    }
    const [start, end] = clipped;
    if (current.length) {
      const last = current[current.length - 1];
      const joins = Math.hypot(last.x - start.x, last.z - start.z) <= 0.15;
      if (!joins) flush();
    }
    if (!current.length) current.push(start);
    const last = current[current.length - 1];
    if (Math.hypot(last.x - end.x, last.z - end.z) > 0.01) current.push(end);
  }
  flush();
  return fragments;
}

function ensureSectorRecord(sectorMap, sx, sz) {
  const key = `${sx}_${sz}`;
  let rec = sectorMap.get(key);
  if (!rec) {
    rec = {
      sx, sz, key,
      roads: [], buildings: [], parks: [], water: [],
      railways: [], waterways: [], coastlines: [], pois: [],
    };
    sectorMap.set(key, rec);
  }
  return rec;
}

function addParsedToSectorMap(sectorMap, parsed, totals) {
  const sectorBounds = (sx, sz) => ({
    minX: sx * SECTOR_SIZE - SECTOR_SIZE * 0.5,
    maxX: sx * SECTOR_SIZE + SECTOR_SIZE * 0.5,
    minZ: sz * SECTOR_SIZE - SECTOR_SIZE * 0.5,
    maxZ: sz * SECTOR_SIZE + SECTOR_SIZE * 0.5,
  });

  const addLines = (collectionName, features, sourceCounter, fragmentCounter) => {
    totals[sourceCounter] += features.length;
    for (const feature of features) {
      const minSx = getSectorKey(feature.minX, 0).sx;
      const maxSx = getSectorKey(feature.maxX, 0).sx;
      const minSz = getSectorKey(0, feature.minZ).sz;
      const maxSz = getSectorKey(0, feature.maxZ).sz;
      for (let sx = minSx; sx <= maxSx; sx++) {
        for (let sz = minSz; sz <= maxSz; sz++) {
          const fragments = clipPolylineToBounds(feature.points, sectorBounds(sx, sz));
          for (const points of fragments) {
            const fragmentBounds = polygonBounds(points);
            ensureSectorRecord(sectorMap, sx, sz)[collectionName].push({
              ...feature,
              points,
              ...fragmentBounds,
            });
            totals[fragmentCounter]++;
          }
        }
      }
    }
  };

  addLines('roads', parsed.roads, 'roads', 'roadFragments');
  addLines('railways', parsed.railways, 'railways', 'railwayFragments');
  addLines('waterways', parsed.waterways, 'waterways', 'waterwayFragments');
  addLines('coastlines', parsed.coastlines, 'coastlines', 'coastlineFragments');

  totals.buildings += parsed.buildings.length;
  for (const building of parsed.buildings) {
    ensureSectorRecord(sectorMap, getSectorKey(building.x, building.z).sx, getSectorKey(building.x, building.z).sz)
      .buildings.push(building);
  }

  totals.parks += parsed.parks.length;
  for (const park of parsed.parks) {
    const bounds = polygonBounds(park.polygon);
    const center = getSectorKey((bounds.minX + bounds.maxX) * 0.5, (bounds.minZ + bounds.maxZ) * 0.5);
    ensureSectorRecord(sectorMap, center.sx, center.sz).parks.push(park);
  }

  totals.water += parsed.water.length;
  for (const body of parsed.water) {
    const bounds = polygonBounds(body.polygon);
    const center = getSectorKey((bounds.minX + bounds.maxX) * 0.5, (bounds.minZ + bounds.maxZ) * 0.5);
    ensureSectorRecord(sectorMap, center.sx, center.sz).water.push(body);
  }

  totals.pois += parsed.pois.length;
  for (const poi of parsed.pois) {
    const sector = getSectorKey(poi.x, poi.z);
    ensureSectorRecord(sectorMap, sector.sx, sector.sz).pois.push(poi);
  }
}

async function main() {
  const args = CLI_ARGS;
  const inputIdx = args.indexOf('--input');
  const shouldFetch = args.includes('--fetch') || inputIdx === -1;
  const bbox = parseBBox(getArgValue(args, '--bbox'));
  const tileDegrees = Number(getArgValue(args, '--tile-degrees', '0.01'));
  const maxTiles = Number(getArgValue(args, '--max-tiles', '600'));
  const maxBuildingsRaw = Number(getArgValue(args, '--max-buildings-per-sector', '0'));
  if (!Number.isFinite(maxBuildingsRaw) || maxBuildingsRaw < 0) {
    throw new Error('--max-buildings-per-sector must be zero (unlimited) or a positive integer.');
  }
  const maxBuildingsPerSector = Math.floor(maxBuildingsRaw);
  if (!Number.isFinite(tileDegrees) || tileDegrees <= 0 || tileDegrees > 0.25) {
    throw new Error('--tile-degrees must be greater than 0 and at most 0.25 degrees.');
  }
  if (!Number.isFinite(maxTiles) || maxTiles < 1) {
    throw new Error('--max-tiles must be a positive integer.');
  }
  const fetchTiles = bbox ? buildTilesForBBox(bbox, tileDegrees) : CORE_TILES;
  if (bbox && fetchTiles.length > maxTiles) {
    throw new Error(
      `Requested bbox creates ${fetchTiles.length} OSM API tiles (limit ${maxTiles}). ` +
      'Use a smaller bbox or explicitly raise --max-tiles. For large city-wide extracts, prefer an offline OSM PBF/JSON workflow.'
    );
  }

  const allElements = [];
  let timestampOsmBase = null;
  let extractMetadata = null;
  const fetchedRegions = [];
  const failedRegions = [];

  if (inputIdx !== -1 && args[inputIdx + 1]) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(args[inputIdx + 1]), 'utf8'));
    if (Array.isArray(raw.elements)) allElements.push(...raw.elements);
    extractMetadata = raw.extract_metadata ?? null;
    timestampOsmBase = raw.osm3s?.timestamp_osm_base ?? extractMetadata?.createdAt ?? null;
    fetchedRegions.push(path.basename(args[inputIdx + 1]));
  } else if (shouldFetch) {
    for (const tile of fetchTiles) {
      let ok = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          console.log(`[osm] fetching ${tile.name}...`);
          const data = await fetchOsmApiTile(tile);
          allElements.push(...data.elements);
          fetchedRegions.push(tile.name);
          console.log(`[osm]   got ${data.elements.length} elements`);
          ok = true;
          break;
        } catch (err) {
          console.warn(`[osm]   warn (${attempt + 1}): ${err.message}`);
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      if (!ok) {
        failedRegions.push(tile.name);
        console.warn(`[osm]   skipped ${tile.name}`);
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    timestampOsmBase = new Date().toISOString();
  }

  if (allElements.length === 0) {
    console.error('[osm] No OSM elements fetched/loaded. Aborting without writing fake data.');
    process.exit(1);
  }

  const parsed = parseElements(allElements);
  console.log(
    `[osm] parsed: ${parsed.roads.length} roads, ${parsed.buildings.length} buildings, ` +
      `${parsed.railways.length} railway ways, ${parsed.waterways.length} waterways, ` +
      `${parsed.coastlines.length} coastline ways, ${parsed.parks.length} parks, ` +
      `${parsed.water.length} water polygons, ${parsed.pois.length} POIs`
  );

  // Partition into stable 500-unit sectors. Roads are clipped to each cell so a
  // cross-sector way is represented by adjoining fragments, not overlapping copies.
  const sectorMap = new Map();
  const ensure = (x, z) => {
    const { sx, sz } = getSectorKey(x, z);
    return ensureSectorRecord(sectorMap, sx, sz);
  };

  let roadFragmentsWritten = 0;
  let railwayFragmentsWritten = 0;
  let waterwayFragmentsWritten = 0;
  let coastlineFragmentsWritten = 0;
  const sectorBounds = (sx, sz) => ({
    minX: sx * SECTOR_SIZE - SECTOR_SIZE * 0.5,
    maxX: sx * SECTOR_SIZE + SECTOR_SIZE * 0.5,
    minZ: sz * SECTOR_SIZE - SECTOR_SIZE * 0.5,
    maxZ: sz * SECTOR_SIZE + SECTOR_SIZE * 0.5,
  });

  for (const r of parsed.roads) {
    const minSx = getSectorKey(r.minX, 0).sx;
    const maxSx = getSectorKey(r.maxX, 0).sx;
    const minSz = getSectorKey(0, r.minZ).sz;
    const maxSz = getSectorKey(0, r.maxZ).sz;
    for (let sx = minSx; sx <= maxSx; sx++) {
      for (let sz = minSz; sz <= maxSz; sz++) {
        const bounds = sectorBounds(sx, sz);
        const fragments = clipPolylineToBounds(r.points, bounds);
        for (const points of fragments) {
          const fragmentBounds = polygonBounds(points);
          ensureSectorRecord(sectorMap, sx, sz).roads.push({
            ...r,
            points,
            ...fragmentBounds,
          });
          roadFragmentsWritten++;
        }
      }
    }
  }
  const lineCollections = [
    ['railways', parsed.railways, 'railwayFragmentsWritten'],
    ['waterways', parsed.waterways, 'waterwayFragmentsWritten'],
    ['coastlines', parsed.coastlines, 'coastlineFragmentsWritten'],
  ];
  for (const [collectionName, features, counterName] of lineCollections) {
    for (const feature of features) {
      const minSx = getSectorKey(feature.minX, 0).sx;
      const maxSx = getSectorKey(feature.maxX, 0).sx;
      const minSz = getSectorKey(0, feature.minZ).sz;
      const maxSz = getSectorKey(0, feature.maxZ).sz;
      for (let sx = minSx; sx <= maxSx; sx++) {
        for (let sz = minSz; sz <= maxSz; sz++) {
          const fragments = clipPolylineToBounds(feature.points, sectorBounds(sx, sz));
          for (const points of fragments) {
            const fragmentBounds = polygonBounds(points);
            ensureSectorRecord(sectorMap, sx, sz)[collectionName].push({
              ...feature,
              points,
              ...fragmentBounds,
            });
            if (counterName === 'railwayFragmentsWritten') railwayFragmentsWritten++;
            else if (counterName === 'waterwayFragmentsWritten') waterwayFragmentsWritten++;
            else coastlineFragmentsWritten++;
          }
        }
      }
    }
  }

  for (const b of parsed.buildings) ensure(b.x, b.z).buildings.push(b);
  for (const pk of parsed.parks) {
    const b = polygonBounds(pk.polygon);
    ensure((b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5).parks.push(pk);
  }
  for (const wt of parsed.water) {
    const b = polygonBounds(wt.polygon);
    ensure((b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5).water.push(wt);
  }
  for (const p of parsed.pois) ensure(p.x, p.z).pois.push(p);

  fs.mkdirSync(SECTORS_DIR, { recursive: true });
  const manifestSectors = [];
  let buildingsWritten = 0;
  for (const rec of sectorMap.values()) {
    // Unlimited by default so expansion never silently removes dense-city buildings.
    // A positive CLI limit is opt-in and is recorded in the manifest as omitted data.
    const buildings = maxBuildingsPerSector > 0 && rec.buildings.length > maxBuildingsPerSector
      ? [...rec.buildings]
          .sort((a, b) => b.w * b.d - a.w * a.d)
          .slice(0, maxBuildingsPerSector)
      : rec.buildings;
    buildingsWritten += buildings.length;

    const payload = {
      sx: rec.sx,
      sz: rec.sz,
      roads: rec.roads,
      buildings,
      parks: rec.parks,
      water: rec.water,
      railways: rec.railways,
      waterways: rec.waterways,
      coastlines: rec.coastlines,
      pois: rec.pois,
    };
    const fileName = `${rec.sx}_${rec.sz}.json`;
    fs.writeFileSync(path.join(SECTORS_DIR, fileName), JSON.stringify(payload));
    manifestSectors.push({
      key: `${rec.sx},${rec.sz}`,
      sx: rec.sx,
      sz: rec.sz,
      path: `/assets/osm/sectors/${fileName}`,
      roads: rec.roads.length,
      buildings: buildings.length,
      parks: rec.parks.length,
      water: rec.water.length,
      railways: rec.railways.length,
      waterways: rec.waterways.length,
      coastlines: rec.coastlines.length,
      pois: rec.pois.length,
    });
  }

  const manifest = {
    version: 1,
    source: extractMetadata
      ? `OpenStreetMap contributors via ${extractMetadata.sourceFormat || 'regional OSM extract'}`
      : 'OpenStreetMap contributors via api.openstreetmap.org v0.6 JSON API',
    attribution: '© OpenStreetMap contributors',
    license: 'ODbL 1.0 (https://www.openstreetmap.org/copyright)',
    extractMetadata,
    extractedAt: new Date().toISOString(),
    osmBaseTimestamp: timestampOsmBase,
    origin: KARACHI_ORIGIN,
    worldGeoScale: WORLD_GEO_SCALE,
    sectorSize: SECTOR_SIZE,
    regions: fetchedRegions,
    totals: {
      roads: parsed.roads.length,
      roadFragments: roadFragmentsWritten,
      railways: parsed.railways.length,
      railwayFragments: railwayFragmentsWritten,
      waterways: parsed.waterways.length,
      waterwayFragments: waterwayFragmentsWritten,
      coastlines: parsed.coastlines.length,
      coastlineFragments: coastlineFragmentsWritten,
      buildings: parsed.buildings.length,
      buildingsWritten,
      buildingsOmitted: parsed.buildings.length - buildingsWritten,
      parks: parsed.parks.length,
      water: parsed.water.length,
      pois: parsed.pois.length,
      sectors: manifestSectors.length,
    },
    coverage: {
      mode: inputIdx !== -1 ? 'offline-extract' : (bbox ? 'bbox-tiles' : 'core-tiles'),
      requestedBounds: bbox,
      tileDegrees: bbox ? tileDegrees : null,
      requestedTiles: inputIdx !== -1 ? 1 : fetchTiles.length,
      fetchedTiles: fetchedRegions.length,
      failedTiles: failedRegions,
      incomplete: failedRegions.length > 0,
      buildingLimitPerSector: maxBuildingsPerSector || null,
    },
    sectors: manifestSectors.sort((a, b) => a.sx - b.sx || a.sz - b.sz),
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(
    `[osm] wrote ${manifestSectors.length} sectors + manifest.json to ${OUT_DIR} ` +
    `(${buildingsWritten}/${parsed.buildings.length} buildings stored; ${roadFragmentsWritten} road, ` +
    `${railwayFragmentsWritten} railway, ${waterwayFragmentsWritten} waterway and ${coastlineFragmentsWritten} coastline fragments)`
  );
}

main().catch((err) => {
  console.error('[osm] fatal:', err);
  process.exit(1);
});
