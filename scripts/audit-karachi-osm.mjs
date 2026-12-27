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
const buildingPlacementStats = {
  checked: 0,
  validCoordinates: 0,
  assignedToExpectedSector: 0,
  outsideAssignedSector: 0,
  invalidPolygons: 0,
  duplicateIds: 0,
  footprintsCrossingSector: 0,
  multipartBuildings: 0,
  holeRings: 0,
  invalidHoleRings: 0,
  invalidParts: 0,
};
const seenBuildingIds = new Set();
const invalidBuildingDetails = [];
const invalidHoleDetails = [];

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
  } else if (Array.isArray(feature?.parts)) {
    for (const part of feature.parts) {
      for (const p of part?.outer ?? []) callback(p?.x, p?.z);
      for (const hole of part?.holes ?? []) {
        const ring = Array.isArray(hole) ? hole : hole?.points ?? [];
        for (const p of ring) callback(p?.x, p?.z);
      }
    }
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

function validateRing(input) {
  if (!Array.isArray(input) || input.length < 3)
    return { valid: false, points: [], reason: "missing or fewer than three input coordinates" };

  const points = [];
  for (let i = 0; i < input.length; i++) {
    const item = input[i];
    const x = Number(item?.x), z = Number(item?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z))
      return { valid: false, points: [], reason: "non-finite coordinate at point " + i };
    if (points.length === 0 ||
        Math.hypot(points[points.length - 1].x - x, points[points.length - 1].z - z) > 0.005)
      points.push({ x, z });
  }

  if (points.length > 2 &&
      Math.hypot(points[0].x - points[points.length - 1].x,
        points[0].z - points[points.length - 1].z) <= 0.005)
    points.pop();

  // Remove redundant collinear vertices after coordinate projection/rounding.
  let changed = true;
  while (changed && points.length >= 3) {
    changed = false;
    for (let i = 0; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length];
      const b = points[i];
      const c = points[(i + 1) % points.length];
      const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
      const scale = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z) + Math.hypot(c.x - b.x, c.z - b.z));
      if (Math.abs(cross) <= 0.0005 * scale) {
        points.splice(i, 1);
        changed = true;
        break;
      }
    }
  }

  if (points.length < 3)
    return { valid: false, points, reason: "ring collapsed after duplicate/collinear cleanup" };

  const unique = new Set(points.map(p => p.x.toFixed(3) + "," + p.z.toFixed(3)));
  let areaTwice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    areaTwice += a.x * b.z - b.x * a.z;
  }
  if (unique.size < 3)
    return { valid: false, points, reason: "fewer than three unique vertices" };
  if (Math.abs(areaTwice) * 0.5 < 0.02)
    return { valid: false, points, reason: "degenerate area " + (Math.abs(areaTwice) * 0.5).toFixed(4) };

  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j++) {
      if (j === i || j === (i + 1) % points.length || (j + 1) % points.length === i)
        continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if (segmentsCross(a, b, c, d))
        return { valid: false, points, reason: "self-intersection between edges " + i + " and " + j };
    }
  }
  return { valid: true, points, reason: null };
}

function segmentsCross(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const abC = cross(a, b, c), abD = cross(a, b, d);
  const cdA = cross(c, d, a), cdB = cross(c, d, b);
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

function ringsIntersect(a, b) {
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++)
      if (segmentsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length]))
        return true;
  return false;
}

function pointInRing(point, ring) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const a=ring[i], b=ring[j];
    if (((a.z>point.z)!==(b.z>point.z)) &&
      point.x < (b.x-a.x)*(point.z-a.z)/((b.z-a.z)||0.000001)+a.x) inside=!inside;
  }
  return inside;
}

function inspectBuildingPlacement(building, entry, sectorSize) {
  buildingPlacementStats.checked++;

  const x = Number(building?.x);
  const z = Number(building?.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    buildingPlacementStats.invalidPolygons++;
    return;
  }
  buildingPlacementStats.validCoordinates++;

  // Sector JSON uses the original Three.js convention (+Z south). Unity uses
  // +Z north, so the source sector Z index is the negated Unity sector index.
  const half = sectorSize * 0.5;
  const expectedSx = Math.floor((x + half) / sectorSize);
  const expectedUnitySz = Math.floor((-z + half) / sectorSize);
  const expectedSourceSz = -expectedUnitySz;
  if (expectedSx === entry.sx && expectedSourceSz === entry.sz) {
    buildingPlacementStats.assignedToExpectedSector++;
  } else {
    buildingPlacementStats.outsideAssignedSector++;
  }

  const id = String(building?.id ?? '');
  if (id) {
    if (seenBuildingIds.has(id)) buildingPlacementStats.duplicateIds++;
    else seenBuildingIds.add(id);
  }

  const legacyPolygon = Array.isArray(building?.polygon) ? building.polygon : [];
  const parts = Array.isArray(building?.parts) && building.parts.length > 0
    ? building.parts
    : [{ outer: legacyPolygon, holes: [] }];
  if (parts.length > 1) buildingPlacementStats.multipartBuildings++;

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const outerPoints = [];
  for (let partIndex = 0; partIndex < parts.length; partIndex++) {
    const part = parts[partIndex];
    const outer = Array.isArray(part?.outer) ? part.outer : (partIndex === 0 ? legacyPolygon : []);
    const outerCheck = validateRing(outer);
    if (!outerCheck.valid) {
      buildingPlacementStats.invalidParts++;
      buildingPlacementStats.invalidPolygons++;
      invalidBuildingDetails.push({
        id,
        sector: entry.sx + "," + entry.sz,
        part: partIndex,
        reason: outerCheck.reason
      });
      return;
    }
    for (const point of outerCheck.points) {
      outerPoints.push(point);
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minZ = Math.min(minZ, point.z);
      maxZ = Math.max(maxZ, point.z);
    }

    for (const holeValue of part?.holes ?? []) {
      buildingPlacementStats.holeRings++;
      const hole = Array.isArray(holeValue) ? holeValue : (holeValue?.points ?? []);
      const holeCheck = validateRing(hole);
      const outside = holeCheck.valid &&
        (holeCheck.points.some(point => !pointInRing(point, outerCheck.points)) ||
          ringsIntersect(holeCheck.points, outerCheck.points));
      if (!holeCheck.valid || outside) {
        buildingPlacementStats.invalidHoleRings++;
        invalidHoleDetails.push({
          id,
          sector: entry.sx + "," + entry.sz,
          part: partIndex,
          hole: buildingPlacementStats.holeRings,
          reason: !holeCheck.valid ? holeCheck.reason : "courtyard ring is outside or touches the exterior boundary"
        });
        continue;
      }
    }
  }
  if (outerPoints.length < 3) {
    buildingPlacementStats.invalidPolygons++;
    return;
  }

  const sectorMinX = entry.sx * sectorSize - half;
  const sectorMaxX = entry.sx * sectorSize + half;
  const sectorMinZ = entry.sz * sectorSize - half;
  const sectorMaxZ = entry.sz * sectorSize + half;
  if (
    minX < sectorMinX - 1 || maxX > sectorMaxX + 1 ||
    minZ < sectorMinZ - 1 || maxZ > sectorMaxZ + 1
  ) {
    // A footprint may legitimately cross a sector edge; report rather than
    // treating that as a wrong centroid assignment.
    buildingPlacementStats.footprintsCrossingSector++;
  }
}

function checkCoordinateContract(manifest) {
  const projectRoot = process.cwd();
  const projectionPath = path.join(
    projectRoot, 'unity-karachi/Assets/Karachi/Scripts/Core/GeoProjection.cs',
  );
  const builderPath = path.join(projectRoot, 'scripts/build-karachi-osm.mjs');

  if (!fs.existsSync(projectionPath) || !fs.existsSync(builderPath)) {
    warnings.push(
      'Could not read both coordinate source files from the repository root; ' +
      'manifest-to-code projection parity was not verified.',
    );
    return;
  }

  const projection = fs.readFileSync(projectionPath, 'utf8');
  const builder = fs.readFileSync(builderPath, 'utf8');
  const unityChecks = [
    ['origin latitude', 'OriginLat = 24.8615', Number(manifest.origin?.lat), 24.8615],
    ['origin longitude', 'OriginLng = 67.0289', Number(manifest.origin?.lng), 67.0289],
    ['world scale', 'WorldGeoScale = 0.20f', Number(manifest.worldGeoScale), 0.20],
    ['sector size', 'SectorSize = 500f', Number(manifest.sectorSize), 500],
    ['latitude metres constant', 'MetresPerDegLat = 110766.0', 110766, 110766],
  ];
  for (const [label, sourceText, manifestValue, expected] of unityChecks) {
    if (!projection.includes(sourceText)) {
      errors.push('Unity GeoProjection is missing or changed its ' + label + ' constant.');
    }
    if (Number.isFinite(manifestValue) && Math.abs(manifestValue - expected) > 1e-8) {
      errors.push('OSM manifest ' + label + ' (' + manifestValue + ') is not ' + expected + '.');
    }
  }

  const builderChecks = [
    ['origin', 'const KARACHI_ORIGIN = { lat: 24.8615, lng: 67.0289 };'],
    ['latitude metres constant', 'const METRES_PER_DEG_LAT = 110766;'],
    ['world scale', 'const WORLD_GEO_SCALE = 0.20;'],
    ['sector size', 'const SECTOR_SIZE = 500;'],
    ['oriented-box local U formula', 'const u = dx * cos - dz * sin;'],
    ['oriented-box local V formula', 'const v = dx * sin + dz * cos;'],
  ];
  for (const [label, sourceText] of builderChecks) {
    if (!builder.includes(sourceText)) {
      errors.push('OSM builder is missing or changed its ' + label + ' coordinate constant.');
    }
  }

  if (!projection.includes('return new Vector3(threeX, y, -threeZ);')) {
    errors.push(
      'Unity GeoProjection no longer flips source Three.js +Z south to Unity +Z north.',
    );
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
checkCoordinateContract(manifest);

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

  for (const building of sector.buildings ?? []) {
    inspectBuildingPlacement(building, entry, sectorSize);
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

const rejectedGeometry = Array.isArray(manifest.buildingGeometryDiagnostics)
  ? manifest.buildingGeometryDiagnostics
  : [];
const expectedBuildings = Number(manifest.totals?.buildingsWritten ?? manifest.totals?.buildings ?? 0);
const omittedBuildings = Math.max(0, expectedBuildings - stored.buildings);
if (omittedBuildings > 0) {
  warnings.push(
    `Building loss: manifest reports ${expectedBuildings}, but sector files store ${stored.buildings}; ${omittedBuildings} are missing.`,
  );
}
if (buildingPlacementStats.outsideAssignedSector > 0) {
  errors.push(
    `Building sector assignment mismatch: ${buildingPlacementStats.outsideAssignedSector}/${buildingPlacementStats.checked} building centers do not belong to their manifest sector.`,
  );
}
if (buildingPlacementStats.invalidPolygons > 0 || buildingPlacementStats.invalidParts > 0) {
  errors.push(
    `Invalid building geometry: ${buildingPlacementStats.invalidPolygons} features contain missing, non-finite, degenerate, self-intersecting or fewer than three-point exterior rings; invalid parts: ${buildingPlacementStats.invalidParts}.`,
  );
}
if (buildingPlacementStats.invalidHoleRings > 0) {
  errors.push(`Invalid courtyard geometry: ${buildingPlacementStats.invalidHoleRings}/${buildingPlacementStats.holeRings} hole rings are invalid or outside their exterior ring.`);
}
if (buildingPlacementStats.duplicateIds > 0) {
  errors.push(
    `Duplicate building IDs: ${buildingPlacementStats.duplicateIds} repeated building IDs were found across sector files.`,
  );
}
// Footprints crossing a sector edge are informational. Each building is stored
// exactly once by its center, and the streamer's adjacent-sector radius loads
// the neighboring sector while the player is near that boundary. Do not clip it.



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
  `Source totals: ${manifest.totals?.roads ?? 'n/a'} roads, ${expectedBuildings} exportable buildings, ${rejectedGeometry.length} buildings rejected for invalid polygon topology, ${manifest.totals?.parks ?? 'n/a'} parks, ${manifest.totals?.water ?? 'n/a'} water polygons, ${manifest.totals?.pois ?? 'n/a'} POIs`,
);
for (const diagnostic of rejectedGeometry.slice(0, 100))
  console.log("REJECTED_BUILDING_GEOMETRY: " + JSON.stringify(diagnostic));
if (rejectedGeometry.length > 100)
  console.log("Additional rejected building diagnostics truncated after 100 entries.");
console.log(
  `Building placement: ${buildingPlacementStats.validCoordinates}/${buildingPlacementStats.checked} finite centers; ${buildingPlacementStats.assignedToExpectedSector} assigned to expected sector; ${buildingPlacementStats.outsideAssignedSector} sector mismatches; ${buildingPlacementStats.invalidPolygons} invalid footprints; ${buildingPlacementStats.duplicateIds} duplicate IDs`,
);
console.log(
  `Multipart features: ${buildingPlacementStats.multipartBuildings}; courtyard rings: ${buildingPlacementStats.holeRings}; invalid courtyard rings: ${buildingPlacementStats.invalidHoleRings}; footprints crossing sector edges (informational): ${buildingPlacementStats.footprintsCrossingSector}`,
);
console.log(
  `Coordinate contract: origin ${origin.lat.toFixed(6)}, ${origin.lng.toFixed(6)}; scale ${scale}; sector size ${sectorSize}; source +Z south is flipped to Unity +Z north`,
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

for (const detail of invalidBuildingDetails.slice(0, 100))
  console.error("INVALID_BUILDING_FEATURE: " + JSON.stringify(detail));
for (const detail of invalidHoleDetails.slice(0, 100))
  console.error("INVALID_BUILDING_HOLE: " + JSON.stringify(detail));
if (invalidBuildingDetails.length > 100 || invalidHoleDetails.length > 100)
  console.error("Additional invalid geometry details truncated after 100 entries per type.");

for (const message of errors) console.error(`ERROR: ${message}`);
for (const message of warnings) console.warn(`WARNING: ${message}`);

if (!errors.length && !warnings.length) {
  console.log('PASS: counts, files, sector assignments, and declared coverage checks are consistent.');
} else {
  console.log(`Audit complete: ${errors.length} error(s), ${warnings.length} warning(s).`);
}

if (errors.length || (strict && warnings.length)) process.exitCode = 1;
