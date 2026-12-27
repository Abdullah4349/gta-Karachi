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
import readline from 'node:readline';
import path from 'node:path';

const KARACHI_ORIGIN = { lat: 24.8615, lng: 67.0289 };
const METRES_PER_DEG_LAT = 110766;
const METRES_PER_DEG_LNG = Math.cos((KARACHI_ORIGIN.lat * Math.PI) / 180) * 111320;
const WORLD_GEO_SCALE = 0.20;
const SECTOR_SIZE = 500;
const BUILDING_GEOMETRY_DIAGNOSTICS = [];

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

function parseHeightMeters(raw) {
  if (raw === undefined || raw === null || raw === '') return 0;
  const match = String(raw).trim().toLowerCase().match(/^(-?\d+(?:\.\d+)?)\s*(m|meter|meters|metre|metres|ft|feet|foot)?/);
  if (!match) return 0;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return ['ft', 'feet', 'foot'].includes(match[2]) ? value * 0.3048 : value;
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
  if (['residential', 'unclassified', 'living_street', 'road', 'track'].includes(s)) return 'residential';
  if (['service', 'busway', 'escape'].includes(s)) return 'service';
  if (['footway', 'pedestrian', 'path', 'cycleway', 'bridleway', 'steps'].includes(s)) return 'footway';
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
  // rotationY is measured clockwise from source +Z (south). Project each
  // source point into the box's width/depth axes using that exact rounded angle.
  const rotationY = Math.round(angle * 1000) / 1000;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const b = polygonBounds(pts);
  const cx = (b.minX + b.maxX) * 0.5;
  const cz = (b.minZ + b.maxZ) * 0.5;
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of pts) {
    const dx = p.x - cx;
    const dz = p.z - cz;
    // U is perpendicular to the longest source segment; V follows it.
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  // The box is rotated about the axis-aligned footprint center (cx, cz), not
  // the center of the rotated min/max interval. Symmetric extents are therefore
  // required to enclose the source footprint instead of shifting its LOD proxy.
  // The 0.2-unit pad covers coordinate/center rounding in the serialized OSM data.
  const halfWidth = Math.max(Math.abs(minU), Math.abs(maxU));
  const halfDepth = Math.max(Math.abs(minV), Math.abs(maxV));
  return {
    x: round1(cx),
    z: round1(cz),
    w: round1(Math.max(2.5, Math.min(185, halfWidth * 2 + 0.2))),
    d: round1(Math.max(2.5, Math.min(185, halfDepth * 2 + 0.2))),
    rotationY,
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

function ringCross2D(a, b, c) {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function ringSegmentsIntersect2D(a, b, c, d) {
  const abC = ringCross2D(a, b, c);
  const abD = ringCross2D(a, b, d);
  const cdA = ringCross2D(c, d, a);
  const cdB = ringCross2D(c, d, b);
  const eps = 0.0001;
  const proper =
    ((abC > eps && abD < -eps) || (abC < -eps && abD > eps)) &&
    ((cdA > eps && cdB < -eps) || (cdA < -eps && cdB > eps));
  if (proper) return true;
  const on = (p, q, r) =>
    r.x >= Math.min(p.x, q.x) - eps && r.x <= Math.max(p.x, q.x) + eps &&
    r.z >= Math.min(p.z, q.z) - eps && r.z <= Math.max(p.z, q.z) + eps;
  return (Math.abs(abC) <= eps && on(a, b, c)) ||
    (Math.abs(abD) <= eps && on(a, b, d)) ||
    (Math.abs(cdA) <= eps && on(c, d, a)) ||
    (Math.abs(cdB) <= eps && on(c, d, b));
}

function ringIntersects2D(a, b) {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (ringSegmentsIntersect2D(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]))
        return true;
  return false;
}

function pointStrictlyInRing2D(point, ring) {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const cross = ringCross2D(a, b, point);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const dot = (point.x - a.x) * (point.x - b.x) +
      (point.z - a.z) * (point.z - b.z);
    if (Math.abs(cross) <= 0.0001 * Math.max(1, length) && dot <= 0.0001)
      return false;
  }
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (((a.z > point.z) !== (b.z > point.z)) &&
        point.x < (b.x - a.x) * (point.z - a.z) /
          ((b.z - a.z) || 0.000001) + a.x)
      inside = !inside;
  }
  return inside;
}

function validateBuildingRing2D(input, label) {
  if (!Array.isArray(input) || input.length < 3)
    return { valid: false, reason: label + " has fewer than three coordinates" };

  const points = [];
  for (let i = 0; i < input.length; i++) {
    const point = input[i];
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z))
      return { valid: false, reason: label + " has a non-finite coordinate at index " + i };
    if (points.length === 0 ||
        Math.hypot(points[points.length - 1].x - point.x, points[points.length - 1].z - point.z) > 0.005)
      points.push(point);
  }
  if (points.length > 2 &&
      Math.hypot(points[0].x - points[points.length - 1].x,
        points[0].z - points[points.length - 1].z) <= 0.005)
    points.pop();

  let changed = true;
  while (changed && points.length >= 3) {
    changed = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length];
      const b = points[i];
      const c = points[(i + 1) % points.length];
      const cross = ringCross2D(a, b, c);
      const scale = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z));
      if (Math.abs(cross) <= 0.001 * scale) {
        points.splice(i, 1);
        changed = true;
        break;
      }
    }
  }

  if (points.length < 3)
    return { valid: false, reason: label + " collapsed after duplicate/collinear cleanup" };
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    twiceArea += a.x * b.z - b.x * a.z;
  }
  if (Math.abs(twiceArea) * 0.5 < 0.02)
    return { valid: false, reason: label + " has degenerate area" };

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      if (j === i || j === (i + 1) % points.length || (j + 1) % points.length === i)
        continue;
      if (ringSegmentsIntersect2D(
        points[i], points[(i + 1) % points.length],
        points[j], points[(j + 1) % points.length]))
        return { valid: false, reason: label + " self-intersects between edges " + i + " and " + j };
    }
  }
  return { valid: true, points };
}

function validateBuildingParts(parts) {
  if (!Array.isArray(parts) || parts.length === 0)
    return "building has no polygon parts";

  const accepted = [];
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    const outer = validateBuildingRing2D(part?.outer, "part " + p + " exterior");
    if (!outer.valid) return outer.reason;

    const holes = [];
    for (let h = 0; h < (part?.holes ?? []).length; h++) {
      const hole = validateBuildingRing2D(part.holes[h], "part " + p + " courtyard " + h);
      if (!hole.valid) return hole.reason;
      if (hole.points.some(point => !pointStrictlyInRing2D(point, outer.points)) ||
          ringIntersects2D(hole.points, outer.points))
        return "part " + p + " courtyard " + h + " is outside or touches its exterior boundary";
      for (let previous = 0; previous < holes.length; previous++) {
        if (ringIntersects2D(hole.points, holes[previous]) ||
            pointStrictlyInRing2D(hole.points[0], holes[previous]) ||
            pointStrictlyInRing2D(holes[previous][0], hole.points))
          return "part " + p + " courtyard " + h + " overlaps another courtyard";
      }
      holes.push(hole.points);
    }

    for (let previous = 0; previous < accepted.length; previous++) {
      if (ringIntersects2D(outer.points, accepted[previous]) ||
          pointStrictlyInRing2D(outer.points[0], accepted[previous]) ||
          pointStrictlyInRing2D(accepted[previous][0], outer.points))
        return "part " + p + " overlaps another exterior component";
    }
    accepted.push(outer.points);
  }
  return null;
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
  const landuse = [];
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
        el.tags.leisure || el.tags.man_made || el.tags.emergency || el.tags.place;
      if (name && kind && typeof el.lat === 'number' && typeof el.lon === 'number') {
        const pt = wgs84ToLocal(el.lat, el.lon);
        pois.push({ id: `osm_p_${el.id}`, name: String(name), kind: String(kind), x: pt.x, z: pt.z });
      }
      continue;
    }

    if (el.type !== 'way') continue;

    // Support legacy geometry arrays, topology-preserving polygon objects, and OSM v0.6 node references.
    let polygonGeometry = null;
    if (el.geometry && !Array.isArray(el.geometry) && Array.isArray(el.geometry.outer)) {
      polygonGeometry = el.geometry;
    } else if (el.geometry && !Array.isArray(el.geometry) && Array.isArray(el.geometry.parts)) {
      polygonGeometry = el.geometry;
    }
    let rawPts = null;
    if (Array.isArray(el.geometry) && el.geometry.length >= 2) {
      rawPts = el.geometry;
    } else if (polygonGeometry) {
      const firstPart = Array.isArray(polygonGeometry.parts) ? polygonGeometry.parts[0] : polygonGeometry;
      if (firstPart && Array.isArray(firstPart.outer) && firstPart.outer.length >= 2) rawPts = firstPart.outer;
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

    const poiName = tags.name || tags['name:en'];
    const railwayPoi = ['station', 'halt', 'tram_stop', 'subway_entrance', 'platform']
      .includes(String(tags.railway || '').toLowerCase());
    const poiKind = tags.amenity || tags.historic || tags.tourism || tags.shop ||
      tags.healthcare || tags.office || tags.craft || tags.emergency ||
      tags.aeroway || tags.public_transport || tags.leisure || tags.man_made || tags.place ||
      (railwayPoi ? tags.railway : null);
    if (poiName && poiKind) {
      const center = pts.reduce((acc, p) => ({ x: acc.x + p.x, z: acc.z + p.z }), { x: 0, z: 0 });
      pois.push({
        id: `osm_way_poi_${el.id}`,
        name: String(poiName),
        kind: String(poiKind),
        x: center.x / pts.length,
        z: center.z / pts.length,
      });
    }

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
      // Preserve every OSM road vertex. Intermediate OSM nodes often encode
      // real junctions; uniformly simplifying long ways disconnects the route graph.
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
        points: pts,
        minX: b.minX,
        maxX: b.maxX,
        minZ: b.minZ,
        maxZ: b.maxZ,
        source: 'osm',
      });
    } else if (
      tags.railway &&
      ['rail', 'light_rail', 'subway', 'tram', 'narrow_gauge', 'monorail', 'preserved', 'miniature', 'funicular']
        .includes(String(tags.railway).toLowerCase())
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
      const rawParts = polygonGeometry
        ? (Array.isArray(polygonGeometry.parts) ? polygonGeometry.parts : [polygonGeometry])
        : [{ outer: rawPts, holes: [] }];
      const projectClosedRing = (ring) => {
        if (!Array.isArray(ring)) return [];
        // Preserve source precision for building boundaries. The generic projection rounds
        // to 0.1 Unity units for lightweight line features; rounding a closed building ring
        // can collapse short edges or turn a valid narrow courtyard into a self-intersection.
        const projected = ring.map((point) => ({
          x: (point.lon - KARACHI_ORIGIN.lng) * METRES_PER_DEG_LNG * WORLD_GEO_SCALE,
          z: -(point.lat - KARACHI_ORIGIN.lat) * METRES_PER_DEG_LAT * WORLD_GEO_SCALE,
        }));
        if (projected.length > 2 &&
            Math.hypot(projected[0].x - projected[projected.length - 1].x,
              projected[0].z - projected[projected.length - 1].z) < 0.05) {
          projected.pop();
        }
        return projected;
      };
      const parts = rawParts.map((part) => ({
        outer: projectClosedRing(part?.outer ?? []),
        // Keep even malformed courtyard loops in the exported record so the strict
        // dataset audit can identify/reject the building. Never silently fill a hole.
        holes: (part?.holes ?? []).map((hole) =>
          projectClosedRing(Array.isArray(hole) ? hole : hole?.points ?? [])),
      }));
      const geometryProblem = validateBuildingParts(parts);
      if (geometryProblem) {
        const diagnostic = { id: "osm_b_" + el.id, reason: geometryProblem };
        BUILDING_GEOMETRY_DIAGNOSTICS.push(diagnostic);
        console.warn("[osm] rejected building " + diagnostic.id + ": " + diagnostic.reason);
        continue;
      }
      const footprintPoints = parts.flatMap((part) => part.outer);
      if (footprintPoints.length < 3) {
        console.warn(`[osm] rejected building feature ${el.id}: no exterior component has three usable coordinates`);
        continue;
      }
      const b = polygonBounds(footprintPoints);
      const spanW = b.maxX - b.minX;
      const spanD = b.maxZ - b.minZ;
      if (![spanW, spanD].every(Number.isFinite)) {
        console.warn(`[osm] rejected building feature ${el.id}: exterior bounds are non-finite`);
        continue;
      }
      // No arbitrary width/depth cutoff: valid small buildings and large warehouses
      // remain geographic OSM geometry. The sanitizer/auditor owns degeneracy checks.
      const obb = computeOrientedBox(footprintPoints);
      const levels = Number(tags['building:levels'] ?? 0);
      const rawHeightMeters = parseHeightMeters(tags.height);
      const heightMeters = rawHeightMeters >= 3
        ? Math.min(95, rawHeightMeters)
        : Number.isFinite(levels) && levels >= 1
          ? Math.min(95, levels * 3.5)
          : 7.5 + ((Math.abs(el.id) * 7) % 14);
      const h = round1(heightMeters * WORLD_GEO_SCALE);
      const serializedParts = parts.map((part) => ({
        outer: part.outer,
        holes: part.holes.map((points) => ({ points })),
      }));
      const ring = serializedParts[0].outer;
      buildings.push({
        id: `osm_b_${el.id}`,
        ...obb,
        h,
        heightMeters: round1(heightMeters * 10) / 10,
        minHeightMeters: parseHeightMeters(tags.min_height),
        roofHeightMeters: parseHeightMeters(tags['roof:height']),
        roofShape: String(tags['roof:shape'] || 'flat').toLowerCase(),
        parts: serializedParts,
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
      tags.landuse &&
      ['industrial', 'commercial', 'residential', 'retail', 'port', 'railway', 'quarry', 'cemetery', 'allotments', 'farmland'].includes(String(tags.landuse)) &&
      pts.length >= 4
    ) {
      const ring = simplifyPolyline(pts, 24);
      if (ring.length >= 3) {
        landuse.push({
          id: `osm_lu_${el.id}`,
          name: tags.name ? String(tags.name) : undefined,
          kind: String(tags.landuse),
          polygon: ring,
        });
      }
    } else if (
      (tags.natural === 'water' || tags.natural === 'wetland' ||
        tags.waterway === 'riverbank' || tags.landuse === 'basin' || tags.water) &&
      pts.length >= 4
    ) {
      const ring = simplifyPolyline(pts, 16);
      if (ring.length >= 3) {
        water.push({
          id: `osm_wt_${el.id}`,
          name: tags.name ? String(tags.name) : undefined,
          kind: String(tags.water || tags.natural || tags.waterway || tags.landuse || 'water'),
          polygon: ring,
        });
      }
    }
  }

  return { roads, buildings, parks, water, landuse, railways, waterways, coastlines, pois };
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
      roads: [], buildings: [], parks: [], water: [], landuse: [],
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
    if (collectionName === 'roads') {
      for (const feature of features) totals.roadVertices += feature.points?.length ?? 0;
    }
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
    // One owner sector per feature: assign by its OSM footprint center once.
    // The full absolute-world footprint is retained, even when it crosses a sector edge.
    // WorldStreamer keeps adjacent sectors alive together, so the owner remains loaded
    // while a player approaches or drives across a boundary; no duplicated building mesh
    // or collider is authored in the neighbouring sector.
    const owner = getSectorKey(building.x, building.z);
    ensureSectorRecord(sectorMap, owner.sx, owner.sz).buildings.push(building);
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

  totals.landuse += parsed.landuse.length;
  for (const area of parsed.landuse) {
    const bounds = polygonBounds(area.polygon);
    const center = getSectorKey((bounds.minX + bounds.maxX) * 0.5, (bounds.minZ + bounds.maxZ) * 0.5);
    ensureSectorRecord(sectorMap, center.sx, center.sz).landuse.push(area);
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

  const ndjsonIdx = args.indexOf('--input-ndjson');
  const sectorMap = new Map();
  const totals = {
    roads: 0, roadFragments: 0, roadVertices: 0,
    buildings: 0, buildingsWritten: 0,
    parks: 0, water: 0, landuse: 0, pois: 0,
    railways: 0, railwayFragments: 0,
    waterways: 0, waterwayFragments: 0,
    coastlines: 0, coastlineFragments: 0,
  };
  let timestampOsmBase = null;
  let extractMetadata = null;
  const fetchedRegions = [];
  const failedRegions = [];
  let inputRecords = 0;

  if (inputIdx !== -1 && args[inputIdx + 1]) {
    const inputPath = path.resolve(args[inputIdx + 1]);
    const raw = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    extractMetadata = raw.extract_metadata ?? null;
    timestampOsmBase = raw.osm3s?.timestamp_osm_base ?? extractMetadata?.createdAt ?? null;
    const elements = Array.isArray(raw.elements) ? raw.elements : [];
    if (elements.length) {
      addParsedToSectorMap(sectorMap, parseElements(elements), totals);
      inputRecords = elements.length;
    }
    fetchedRegions.push(path.basename(inputPath));
  } else if (ndjsonIdx !== -1 && args[ndjsonIdx + 1]) {
    const inputPath = path.resolve(args[ndjsonIdx + 1]);
    const metadataPath = path.resolve(
      getArgValue(args, '--metadata', `${inputPath}.metadata.json`)
    );
    if (fs.existsSync(metadataPath)) {
      extractMetadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
      timestampOsmBase = extractMetadata.createdAt ?? null;
    }

    const lines = readline.createInterface({
      input: fs.createReadStream(inputPath, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });
    for await (const line of lines) {
      if (!line.trim()) continue;
      const element = JSON.parse(line);
      addParsedToSectorMap(sectorMap, parseElements([element]), totals);
      inputRecords++;
      if (inputRecords % 100000 === 0) {
        console.log(
          `[osm] streamed ${inputRecords.toLocaleString()} OSM records; ` +
          `${Object.keys(sectorMap).length || sectorMap.size} sectors touched`
        );
      }
    }
    fetchedRegions.push(path.basename(inputPath));
  } else if (shouldFetch) {
    const allElements = [];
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
    if (allElements.length) {
      addParsedToSectorMap(sectorMap, parseElements(allElements), totals);
      inputRecords = allElements.length;
    }
  }

  if (inputRecords === 0 || sectorMap.size === 0) {
    throw new Error('No supported OSM features were imported. No sector output was written.');
  }

  console.log(
    `[osm] imported ${inputRecords.toLocaleString()} records: ${totals.roads} roads ` +
    `(${totals.roadVertices.toLocaleString()} vertices), ` +
    `${totals.buildings} buildings, ${totals.railways} railway ways, ` +
    `${totals.waterways} waterways, ${totals.coastlines} coastline ways, ` +
    `${totals.parks} parks, ${totals.water} water polygons, ${totals.pois} POIs`
  );

  fs.mkdirSync(SECTORS_DIR, { recursive: true });
  // Rebuilds replace the sector set. Remove stale files from previous,
  // larger or smaller extracts so the manifest and directory stay in sync.
  for (const fileName of fs.readdirSync(SECTORS_DIR)) {
    if (fileName.endsWith('.json')) fs.unlinkSync(path.join(SECTORS_DIR, fileName));
  }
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
      landuse: rec.landuse,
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
      landuse: rec.landuse.length,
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
    buildingGeometryDiagnostics: BUILDING_GEOMETRY_DIAGNOSTICS,
    totals: {
      roads: totals.roads,
      roadFragments: totals.roadFragments,
      roadVertices: totals.roadVertices,
      railways: totals.railways,
      railwayFragments: totals.railwayFragments,
      waterways: totals.waterways,
      waterwayFragments: totals.waterwayFragments,
      coastlines: totals.coastlines,
      coastlineFragments: totals.coastlineFragments,
      buildings: totals.buildings,
      buildingsWritten,
      buildingsRejectedInvalidGeometry: BUILDING_GEOMETRY_DIAGNOSTICS.length,
      buildingsOmitted: totals.buildings - buildingsWritten,
      parks: totals.parks,
      water: totals.water,
      landuse: totals.landuse,
      pois: totals.pois,
      sectors: manifestSectors.length,
    },
    coverage: {
      mode: ndjsonIdx !== -1 ? 'streaming-ndjson' : (inputIdx !== -1 ? 'offline-json' : (bbox ? 'bbox-tiles' : 'core-tiles')),
      requestedBounds: bbox,
      tileDegrees: bbox ? tileDegrees : null,
      requestedTiles: (inputIdx !== -1 || ndjsonIdx !== -1) ? 1 : fetchTiles.length,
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
    `(${buildingsWritten}/${totals.buildings} buildings stored; ${totals.roadFragments} road, ` +
    `${totals.railwayFragments} railway, ${totals.waterwayFragments} waterway and ${totals.coastlineFragments} coastline fragments)`
  );
}

main().catch((err) => {
  console.error('[osm] fatal:', err);
  process.exit(1);
});
