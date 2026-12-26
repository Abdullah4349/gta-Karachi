#!/usr/bin/env node
/**
 * Audit a generated Karachi OSM sector dataset before baking it in Unity.
 *
 * Usage:
 *   node scripts/audit-karachi-osm.mjs
 *   node scripts/audit-karachi-osm.mjs --osm-dir unity-karachi/Assets/Karachi/Data/Osm
 *   node scripts/audit-karachi-osm.mjs --strict
 *
 * This checks source-vs-stored counts, per-sector manifest counts, coordinate
 * envelopes, and road centerlines that extend beyond their assigned sector.
 */

import fs from 'node:fs';
import path from 'node:path';

function argValue(flag, fallback = null) {
  const index = process.argv.indexOf(flag);
  return index >= 0 && index + 1 < process.argv.length
    ? process.argv[index + 1]
    : fallback;
}

const root = path.resolve(
  process.cwd(),
  argValue('--osm-dir', 'unity-karachi/Assets/Karachi/Data/Osm'),
);
const manifestPath = path.join(root, 'manifest.json');
const sectorDir = path.join(root, 'sectors');
const strict = process.argv.includes('--strict');

const errors = [];
const warnings = [];
const stored = {
  roads: 0, buildings: 0, parks: 0, water: 0, landuse: 0,
  railways: 0, waterways: 0, coastlines: 0, pois: 0,
};
const extent = {
  minLat: Infinity, maxLat: -Infinity,
  minLng: Infinity, maxLng: -Infinity,
};
const linePointStats = {
  roads: { outside: 0, checked: 0 },
  railways: { outside: 0, checked: 0 },
  waterways: { outside: 0, checked: 0 },
  coastlines: { outside: 0, checked: 0 },
};
let storedRoadVertices = 0;

function addCoordinate(x, threeZ, origin, scale) {
  if (!Number.isFinite(x) || !Number.isFinite(threeZ)) return;
  const metresPerDegLng = Math.cos(origin.lat * Math.PI / 180) * 111320;
  const lat = origin.lat - threeZ / (110766 * scale);
  const lng = origin.lng + x / (metresPerDegLng * scale);
  extent.minLat = Math.min(extent.minLat, lat);
  extent.maxLat = Math.max(extent.maxLat, lat);
  extent.minLng = Math.min(extent.minLng, lng);
  extent.maxLng = Math.max(extent.maxLng, lng);
}

function visitPoints(feature, callback) {
  if (Array.isArray(feature?.points)) {
    for (const p of feature.points) callback(p?.x, p?.z);
  } else if (Array.isArray(feature?.polygon)) {
    for (const p of feature.polygon) callback(p?.x, p?.z);
  } else if (Number.isFinite(feature?.x) && Number.isFinite(feature?.z)) {
    callback(feature.x, feature.z);
  }
}

function nearSectorEdge(value, min, max, tolerance = 1.0) {
  return value >= min - tolerance && value <= max + tolerance;
}

function checkLineBounds(line, entry, sectorSize, kind) {
  const half = sectorSize * 0.5;
  const minX = entry.sx * sectorSize - half;
  const maxX = entry.sx * sectorSize + half;
  const minZ = entry.sz * sectorSize - half;
  const maxZ = entry.sz * sectorSize + half;

  for (const p of line?.points ?? []) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue;
    linePointStats[kind].checked++;
    if (
      !nearSectorEdge(p.x, minX, maxX) ||
      !nearSectorEdge(p.z, minZ, maxZ)
    ) {
      linePointStats[kind].outside++;
    }
    if (kind === 'roads') storedRoadVertices++;
  }
}

if (!fs.existsSync(manifestPath)) {
  console.error(`[osm-audit] Missing manifest: ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const origin = manifest.origin ?? { lat: 24.8615, lng: 67.0289 };
const scale = Number(manifest.worldGeoScale ?? 0.20);
const sectorSize = Number(manifest.sectorSize ?? 500);

if (!Array.isArray(manifest.sectors) || manifest.sectors.length === 0) {
  console.error('[osm-audit] Manifest has no sectors.');
  process.exit(1);
}
if (!String(manifest.license ?? '').includes('ODbL')) {
  warnings.push('Manifest does not declare ODbL licensing/attribution.');
}

for (const entry of manifest.sectors) {
  const fileName = `${entry.sx}_${entry.sz}.json`;
  const filePath = path.join(sectorDir, fileName);
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing sector file: ${fileName}`);
    continue;
  }

  let sector;
  try {
    sector = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    errors.push(`Invalid JSON in ${fileName}: ${error.message}`);
    continue;
  }

  if (sector.sx !== entry.sx || sector.sz !== entry.sz) {
    errors.push(`${fileName} has sector coordinates inconsistent with the manifest.`);
  }

  for (const kind of Object.keys(stored)) {
    const list = Array.isArray(sector[kind]) ? sector[kind] : [];
    stored[kind] += list.length;
    const expected = Number(entry[kind] ?? 0);
    if (list.length !== expected) {
      errors.push(
        `${fileName}: manifest says ${expected} ${kind}, file contains ${list.length}.`,
      );
    }
  }


  for (const kind of ['roads', 'railways', 'waterways', 'coastlines']) {
    for (const feature of sector[kind] ?? []) {
      checkLineBounds(feature, entry, sectorSize, kind);
      visitPoints(feature, (x, z) => addCoordinate(x, z, origin, scale));
    }
  }
  for (const kind of ['buildings', 'parks', 'water', 'landuse', 'pois']) {
    for (const feature of sector[kind] ?? []) {
      visitPoints(feature, (x, z) => addCoordinate(x, z, origin, scale));
    }
  }
}

const expectedTotals = {
  roads: manifest.totals?.roadFragments,
  railways: manifest.totals?.railwayFragments,
  waterways: manifest.totals?.waterwayFragments,
  coastlines: manifest.totals?.coastlineFragments,
  buildings: manifest.totals?.buildingsWritten ?? manifest.totals?.buildings,
  parks: manifest.totals?.parks,
  water: manifest.totals?.water,
  landuse: manifest.totals?.landuse,
  pois: manifest.totals?.pois,
};
for (const [kind, expected] of Object.entries(expectedTotals)) {
  // Older manifests only report source roads, while sector arrays contain
  // repeated/clipped fragments. Compare roads only when the fragment total exists.
  if (expected == null || (kind === 'roads' && manifest.totals?.roadFragments == null)) continue;
  if (Number(expected) !== stored[kind]) {
    warnings.push(
      `Top-level manifest total mismatch for ${kind}: says ${expected}, sector files store ${stored[kind]}.`,
    );
  }
}

const listedFiles = new Set(
  (manifest.sectors ?? []).map((entry) => `${entry.sx}_${entry.sz}.json`),
);
if (fs.existsSync(sectorDir)) {
  for (const fileName of fs.readdirSync(sectorDir).filter((name) => name.endsWith('.json'))) {
    if (!listedFiles.has(fileName)) {
      warnings.push(`Orphan sector file not referenced by manifest: ${fileName}.`);
    }
  }
}

const expectedBuildings = Number(manifest.totals?.buildings ?? 0);
const omittedBuildings = Math.max(0, expectedBuildings - stored.buildings);
if (omittedBuildings > 0) {
  warnings.push(
    `Building loss: manifest reports ${expectedBuildings}, but sector files store ${stored.buildings}; ${omittedBuildings} are missing.`,
  );
}
const linePointsOutsideTotal = Object.values(linePointStats)
  .reduce((sum, item) => sum + item.outside, 0);
if (linePointsOutsideTotal > 0) {
  for (const [kind, stats] of Object.entries(linePointStats)) {
    if (stats.outside > 0) {
      warnings.push(
        `${kind} geometry is not sector-clipped: ${stats.outside}/${stats.checked} points lie outside their assigned sector (1-unit edge tolerance).`,
      );
    }
  }
}

const expectedSourceRoadVertices = Number(manifest.totals?.roadVertices ?? 0);
if (expectedSourceRoadVertices > 0 && storedRoadVertices < expectedSourceRoadVertices) {
  warnings.push(
    `Road vertices were dropped: source ways contain ${expectedSourceRoadVertices}, but sector road fragments contain only ${storedRoadVertices} points.`,
  );
}
if (manifest.coverage?.incomplete) {
  warnings.push('The manifest marks the OSM extraction as incomplete because one or more tiles failed.');
}

const districtBounds = manifest.extractMetadata?.boundary?.bounds;
if (districtBounds) {
  const tolerance = 0.00005;
  const outsideBoundaryBounds =
    extent.minLng < districtBounds.west - tolerance ||
    extent.maxLng > districtBounds.east + tolerance ||
    extent.minLat < districtBounds.south - tolerance ||
    extent.maxLat > districtBounds.north + tolerance;
  if (outsideBoundaryBounds) {
    warnings.push(
      'Feature geometry extends beyond the seven-district union bounding envelope. ' +
      'Review the PBF clipping step before installing this dataset.'
    );
  }
}

const fmt = (value) => Number.isFinite(value) ? value.toFixed(5) : 'n/a';
console.log('Karachi OSM dataset audit');
console.log(`Dataset: ${root}`);
console.log(`Source: ${manifest.source ?? 'not specified'}`);
console.log(`Sectors: ${manifest.sectors.length} (manifest total: ${manifest.totals?.sectors ?? 'n/a'})`);
console.log(
  `Stored: ${stored.roads} road, ${stored.railways} railway, ${stored.waterways} waterway and ${stored.coastlines} coastline fragments; ${stored.buildings} buildings, ${stored.parks} parks, ${stored.water} water polygons, ${stored.landuse} land-use polygons, ${stored.pois} POIs`,
);
console.log(
  `Source totals: ${manifest.totals?.roads ?? 'n/a'} roads, ${expectedBuildings} buildings, ${manifest.totals?.parks ?? 'n/a'} parks, ${manifest.totals?.water ?? 'n/a'} water polygons, ${manifest.totals?.pois ?? 'n/a'} POIs`,
);
console.log(
  `Approx. feature envelope: lat ${fmt(extent.minLat)}..${fmt(extent.maxLat)}, lng ${fmt(extent.minLng)}..${fmt(extent.maxLng)}`,
);
for (const [kind, stats] of Object.entries(linePointStats)) {
  console.log(`${kind} points outside assigned sector: ${stats.outside}/${stats.checked}`);
}
console.log(
  `Source road vertices preserved: ${storedRoadVertices} stored fragment points >= ${expectedSourceRoadVertices} source vertices`
);

for (const message of errors) console.error(`ERROR: ${message}`);
for (const message of warnings) console.warn(`WARNING: ${message}`);

if (!errors.length && !warnings.length) {
  console.log('PASS: counts, files, sector assignments, and declared coverage checks are consistent.');
} else {
  console.log(`Audit complete: ${errors.length} error(s), ${warnings.length} warning(s).`);
}

if (errors.length || (strict && warnings.length)) process.exitCode = 1;
