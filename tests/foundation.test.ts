import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  getCoastlineZ,
  getWaterDepthAt,
  importKarachiGeoJson,
  isPointInCoastalWater,
  KARACHI_ORIGIN,
  localToWgs84,
  WORLD_GEO_SCALE,
  wgs84ToLocal,
} from '../src/game/geoCoords.ts';
import {
  ALL_KARACHI_BRIDGES,
  getFlyoverPierPositions,
  isPointInFlyoverFootprint,
  KARACHI_FLYOVERS,
  KARACHI_ROUNDABOUTS,
  KARACHI_WATER_BRIDGES,
  sampleFlyoverSurfaceY,
  worldToFlyoverLocal,
} from '../src/game/karachiStructures.ts';
import { BASELINE_KARACHI_ROADS, OsmKarachiStore } from '../src/game/osmRoadData.ts';
import { VEHICLE_SPECS } from '../src/game/vehicleData.ts';
import { groupsCanCollide } from '../src/game/physicsWorld.ts';
import {
  canObserverSpotPlayer,
  computePolicePursuitTarget,
  describeVehicleApb,
  getNearestPoliceStation,
  getPoliceTierConfig,
  hasLineOfSight,
  KARACHI_POLICE_RADIO_CALLS,
  KARACHI_POLICE_STATIONS,
  shouldOfficersDismount,
} from '../src/game/policeAi.ts';
import {
  applyLeftHandOffset,
  getAllowedDirs,
  getEdgeLayer,
  getLeftHandLaneOffset,
  GraphRoadEdge,
  RoadGraph,
} from '../src/game/roadGraph.ts';
import { migrateSave, SAVE_VERSION } from '../src/game/storage.ts';
import { sampleTorqueCurve, VEHICLE_PHYSICS_PROFILES } from '../src/game/vehiclePhysicsConfig.ts';
import type { VehicleId } from '../src/game/types.ts';

test('WGS84 <-> local coordinate conversion keeps Empress Market origin and N/S/E/W signs', () => {
  const origin = wgs84ToLocal(KARACHI_ORIGIN.lat, KARACHI_ORIGIN.lng, WORLD_GEO_SCALE);
  assert.equal(origin.x, 0);
  assert.equal(origin.z, 0);

  // North is -Z, South is +Z, East is +X, West is -X
  const north = wgs84ToLocal(KARACHI_ORIGIN.lat + 0.01, KARACHI_ORIGIN.lng);
  const south = wgs84ToLocal(KARACHI_ORIGIN.lat - 0.01, KARACHI_ORIGIN.lng);
  const east = wgs84ToLocal(KARACHI_ORIGIN.lat, KARACHI_ORIGIN.lng + 0.01);
  const west = wgs84ToLocal(KARACHI_ORIGIN.lat, KARACHI_ORIGIN.lng - 0.01);
  assert.ok(north.z < 0, 'North must have negative Z');
  assert.ok(south.z > 0, 'South must have positive Z');
  assert.ok(east.x > 0, 'East must have positive X');
  assert.ok(west.x < 0, 'West must have negative X');

  // Round-trip accuracy within 1e-6 degrees
  const roundTrip = localToWgs84(east.x + 123.4, south.z + 56.7);
  const back = wgs84ToLocal(roundTrip.lat, roundTrip.lng);
  assert.ok(Math.abs(back.x - (east.x + 123.4)) < 1e-6);
  assert.ok(Math.abs(back.z - (south.z + 56.7)) < 1e-6);

  // Sea View coastline lies south (+Z) of Empress Market
  assert.ok(getCoastlineZ(0) > 500, 'Arabian Sea coastline must be south of Empress Market');
});

test('Pakistan left-hand traffic lane offset points LEFT for all cardinal headings', () => {
  const offset = getLeftHandLaneOffset(16, false, 'car');
  assert.ok(offset > 1 && offset <= 3.1);

  // Facing North (0, -1): heading = PI, left is West (-X)
  const northPt = applyLeftHandOffset(0, 0, Math.PI, offset);
  assert.ok(northPt.x < -0.5 && Math.abs(northPt.z) < 1e-6, 'Northbound left lane must shift West (-X)');

  // Facing East (+1, 0): heading = PI/2, left is North (-Z)
  const eastPt = applyLeftHandOffset(0, 0, Math.PI / 2, offset);
  assert.ok(eastPt.z < -0.5 && Math.abs(eastPt.x) < 1e-6, 'Eastbound left lane must shift North (-Z)');

  // Facing South (0, +1): heading = 0, left is East (+X)
  const southPt = applyLeftHandOffset(0, 0, 0, offset);
  assert.ok(southPt.x > 0.5 && Math.abs(southPt.z) < 1e-6, 'Southbound left lane must shift East (+X)');

  // Facing West (-1, 0): heading = -PI/2, left is South (+Z)
  const westPt = applyLeftHandOffset(0, 0, -Math.PI / 2, offset);
  assert.ok(westPt.z > 0.5 && Math.abs(westPt.x) < 1e-6, 'Westbound left lane must shift South (+Z)');

  // Bikes hug left curb closer than buses
  assert.ok(getLeftHandLaneOffset(16, false, 'bike') > getLeftHandLaneOffset(16, false, 'bus'));
});

test('RoadGraph enforces one-way rules and separates bridges/flyovers by vertical layer', () => {
  const makeEdge = (
    id: string,
    pts: Array<{ x: number; z: number }>,
    extra: Partial<GraphRoadEdge> = {}
  ): GraphRoadEdge => {
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    return {
      id,
      name: id,
      highway: 'primary',
      width: 14,
      lanes: 2,
      oneway: false,
      points: pts,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      ...extra,
    };
  };

  const graph = new RoadGraph(100, 18);
  const incoming = makeEdge('in', [{ x: 0, z: 0 }, { x: 100, z: 0 }]);
  const onewayForward = makeEdge('ow_fwd', [{ x: 100, z: 0 }, { x: 200, z: 0 }], { oneway: true, onewayDir: 1 });
  const onewayReverse = makeEdge('ow_rev', [{ x: 200, z: 20 }, { x: 100, z: 0 }], { oneway: true, onewayDir: 1 });
  const flyover = makeEdge('bridge_up', [{ x: 100, z: 0 }, { x: 100, z: -120 }], { bridge: true, layer: 1 });

  graph.addEdges([incoming, onewayForward, onewayReverse, flyover]);

  assert.deepEqual(getAllowedDirs(onewayForward), [1]);
  assert.deepEqual(getAllowedDirs(incoming), [1, -1]);
  assert.equal(getEdgeLayer(flyover), 1);
  assert.equal(getEdgeLayer(incoming), 0);

  // Outgoing connection at (100,0) heading East (+PI/2) MUST choose ow_fwd, NOT reverse ow_rev or bridge_up
  const conn = graph.findConnectedEdge(incoming, 100, 0, 20, Math.PI / 2);
  assert.ok(conn, 'Should find valid connected edge');
  assert.equal(conn.road.id, 'ow_fwd');
  assert.equal(conn.dir, 1);

  // Flyover has no layer-1 connections at (100, 0)
  const bridgeConn = graph.findConnectedEdge(flyover, 100, 0, 20, 0);
  assert.equal(bridgeConn, null, 'Bridge layer 1 must not connect to ground layer 0 roads');

  // Spatial query returns nearby edges accurately
  const hit = graph.isNearRoad(50, 2, 3);
  assert.equal(hit, true);
  assert.equal(graph.isNearRoad(50, 90, 3), false);
});

test('importKarachiGeoJson preserves polygon rings, oriented boxes, oneway, bridge, and malformed safety', () => {
  const empty = importKarachiGeoJson(null);
  assert.equal(empty.roads.length, 0);
  assert.equal(empty.buildings.length, 0);

  const sample = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { id: 'r1', name: 'Test OneWay', highway: 'primary', oneway: '-1', bridge: 'yes', layer: 1, lanes: 3 },
        geometry: {
          type: 'LineString',
          coordinates: [
            [67.0289, 24.8615],
            [67.0305, 24.8620],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { id: 'b1', building: 'commercial', 'building:levels': 5 },
        geometry: {
          type: 'Polygon',
          coordinates: [[
            [67.0289, 24.8615],
            [67.0295, 24.8615],
            [67.0296, 24.8620],
            [67.0290, 24.8620],
            [67.0289, 24.8615],
          ]],
        },
      },
    ],
  };

  const ds = importKarachiGeoJson(sample, 'UnitTest', 'ODbL');
  assert.equal(ds.roads.length, 1);
  assert.equal(ds.roads[0].oneway, true);
  assert.equal(ds.roads[0].onewayDir, -1);
  assert.equal(ds.roads[0].bridge, true);
  assert.equal(ds.roads[0].layer, 1);
  assert.equal(ds.roads[0].lanes, 3);

  assert.equal(ds.buildings.length, 1);
  assert.ok(ds.buildings[0].polygon && ds.buildings[0].polygon.length >= 4, 'Polygon vertices must be preserved');
  assert.equal(ds.buildings[0].buildingType, 'commercial');
  assert.ok(ds.buildings[0].h >= 15, 'Height should scale from building:levels');
});

test('Bundled real Karachi OSM dataset is valid, attributed under ODbL, and non-empty', () => {
  const manifestPath = path.resolve(process.cwd(), 'public/assets/osm/manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'OSM manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.match(manifest.license, /ODbL/i);
  assert.ok(manifest.totals.roads > 1000, 'Expected real Karachi roads');
  assert.ok(manifest.totals.buildings > 1000, 'Expected real Karachi buildings');
  assert.ok(manifest.totals.sectors >= 10, 'Expected multiple partitioned 500m sectors');

  const saddarPath = path.resolve(process.cwd(), 'public/assets/osm/sectors/0_0.json');
  assert.ok(fs.existsSync(saddarPath), 'Sector 0_0 (Empress Market / Saddar) must exist');
  const saddar = JSON.parse(fs.readFileSync(saddarPath, 'utf8'));
  assert.ok(saddar.roads.length > 100);
  assert.ok(saddar.buildings.length > 100);
  assert.ok(saddar.buildings.some((b: { polygon?: unknown[] }) => Array.isArray(b.polygon) && b.polygon.length >= 3));
  assert.ok(saddar.roads.every((r: { points: Array<{ x: number; z: number }> }) =>
    r.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))
  ));
});

test('migrateSave preserves legacy v1 player progress and sanitizes invalid fields', () => {
  const legacyV1 = {
    money: 12450,
    unlockedVehicles: ['corolla', 'cd70'],
    selectedVehicle: 'corolla',
    vehicleColors: { corolla: '#224c8a', bogus: 'not-a-color' },
    completedMissions: ['m1', 'm1', 'm2'],
    bestTimes: { m1: 42.5, bad: -10 },
    pickupsCollected: ['p1'],
    stuntJumpsDone: ['s1'],
    speedTrapRecords: { t1: 112 },
    highestWantedSurvived: 4,
    faresCompleted: 7,
    timePreset: 'invalid_preset',
    weather: 'rain',
    mouseSensitivity: 99,
  };

  const migrated = migrateSave(legacyV1);
  assert.equal(migrated.version, SAVE_VERSION);
  assert.equal(migrated.money, 12450);
  assert.deepEqual(migrated.unlockedVehicles.sort(), ['boat', 'cd70', 'corolla', 'mehran', 'qingqi']);
  assert.equal(migrated.selectedVehicle, 'corolla');
  assert.deepEqual(migrated.vehicleColors, { corolla: '#224c8a' });
  assert.deepEqual(migrated.completedMissions, ['m1', 'm2']);
  assert.deepEqual(migrated.bestTimes, { m1: 42.5 });
  assert.deepEqual(migrated.pickupsCollected, ['p1']);
  assert.deepEqual(migrated.stuntJumpsDone, ['s1']);
  assert.deepEqual(migrated.speedTrapRecords, { t1: 112 });
  assert.equal(migrated.highestWantedSurvived, 4);
  assert.equal(migrated.faresCompleted, 7);
  assert.equal(migrated.timePreset, 'golden');
  assert.equal(migrated.weather, 'rain');
  assert.equal(migrated.mouseSensitivity, 2.2);

  // Corrupt inputs fall back safely without throwing
  const fallback = migrateSave('not-an-object');
  assert.equal(fallback.version, SAVE_VERSION);
  assert.equal(fallback.money, 3500);
});

test('Collision group filtering is symmetric and all 8 vehicle physics profiles are valid', () => {
  const WORLD = 1;
  const VEHICLE = 2;
  const NPC = 16;
  const pack = (m: number, f: number) => ((m & 0xffff) << 16) | (f & 0xffff);

  // Both must match each other's filter bit
  assert.equal(groupsCanCollide(pack(WORLD, VEHICLE | NPC), pack(VEHICLE, WORLD)), true);
  assert.equal(groupsCanCollide(pack(WORLD, VEHICLE), pack(NPC, WORLD)), false);

  const ids: VehicleId[] = ['mehran', 'alto', 'corolla', 'civic', 'qingqi', 'bus', 'cd70', 'yamaha'];
  for (const id of ids) {
    const p = VEHICLE_PHYSICS_PROFILES[id];
    assert.ok(p, `Missing physics profile for ${id}`);
    assert.ok(p.massKg > 50, `${id} mass must be positive`);
    assert.ok(p.enginePeakForce > 500, `${id} engine force must be positive`);
    assert.ok(p.maxSpeedMs > 10, `${id} maxSpeedMs must be positive`);
    assert.ok(p.wheels.length >= 2, `${id} must have wheels`);
    assert.ok(p.wheels.some((w) => w.isDriven), `${id} must have at least one driven wheel`);
    assert.ok(p.wheels.some((w) => w.isSteered), `${id} must have at least one steered wheel`);
    assert.ok(Number.isFinite(p.centerOfMassY));
  }

  // Torque curve invariants
  assert.ok(sampleTorqueCurve(0) > 0.3);
  assert.ok(sampleTorqueCurve(0.6) > sampleTorqueCurve(0));
  assert.ok(sampleTorqueCurve(1.0) > 0.2);
});

test('RoadGraph.isOrientedBoxClearOfRoads catches rotated corners and ignores footways', () => {
  const graph = new RoadGraph(100, 18);
  graph.addEdges([
    {
      id: 'main_road',
      name: 'Main Road',
      highway: 'primary',
      width: 12,
      lanes: 2,
      oneway: false,
      points: [{ x: -100, z: 0 }, { x: 100, z: 0 }],
      minX: -100,
      maxX: 100,
      minZ: 0,
      maxZ: 0,
    },
    {
      id: 'alley_footway',
      name: 'Alley Footway',
      highway: 'footway',
      width: 3,
      lanes: 1,
      oneway: false,
      points: [{ x: -100, z: 40 }, { x: 100, z: 40 }],
      minX: -100,
      maxX: 100,
      minZ: 40,
      maxZ: 40,
    },
  ]);

  // Center is at z=16 (outside road half-width 6 + clearance 2 = 8),
  // unrotated 20x12 sits at z in [10, 22] -> CLEAR.
  assert.equal(graph.isOrientedBoxClearOfRoads(0, 16, 20, 12, 0, 2.0), true);

  // Same center rotated 45 deg: corner reaches z = 16 - (10+6)*sin(45) ~= 4.7 -> ENCROACHES road!
  assert.equal(graph.isOrientedBoxClearOfRoads(0, 16, 20, 12, Math.PI / 4, 2.0), false);

  // Footway at z=40 is ignored by drivable road clearance check
  assert.equal(graph.isNearRoad(0, 40, 2.0, true), false);
  assert.equal(graph.isNearRoad(0, 40, 2.0, false), true);
  assert.equal(graph.isOrientedBoxClearOfRoads(0, 40, 12, 12, 0, 2.0), true);

  // fitOrientedBoxClearOfRoads trims an overhanging edge cleanly without deleting the building
  const fitted = graph.fitOrientedBoxClearOfRoads(0, 14, 20, 20, 0, 0.5, 4.0);
  assert.ok(fitted, 'Building whose center is off-road must be trimmed, not deleted');
  assert.ok(fitted.d < 20 && fitted.d >= 4.0, 'Overhanging road-side depth must be trimmed');
  assert.equal(graph.isOrientedBoxClearOfRoads(fitted.x, fitted.z, fitted.w, fitted.d, 0, 0.25), true);

  // Center directly on the road is still rejected
  assert.equal(graph.fitOrientedBoxClearOfRoads(0, 0, 20, 20, 0, 0.5, 4.0), null);
});

test('Karachi coastal water basins cover harbour/creeks/ocean while keeping roads and hubs dry', () => {
  // Dry city core and coastal roads
  assert.equal(isPointInCoastalWater(0, 0), false, 'Empress Market must be dry land');
  const teenTalwar = wgs84ToLocal(24.8286, 67.0328);
  assert.equal(isPointInCoastalWater(teenTalwar.x, teenTalwar.z), false, 'Teen Talwar roundabout must be dry');
  const maiKolachi = wgs84ToLocal(24.8365, 67.0110);
  assert.equal(isPointInCoastalWater(maiKolachi.x, maiKolachi.z), false, 'Mai Kolachi Rd corridor must stay dry');

  // Harbour, Chinna Creek, Boat Basin, Gizri Creek, Korangi Creek & open Sea View water
  const harbour = wgs84ToLocal(24.8260, 66.9700);
  const chinnaCreek = wgs84ToLocal(24.8265, 67.0070);
  const boatBasin = wgs84ToLocal(24.8185, 67.0185);
  const gizriCreek = wgs84ToLocal(24.7960, 67.0810);
  const korangiCreek = wgs84ToLocal(24.7920, 67.1360);
  const offshoreSea = wgs84ToLocal(24.7820, 67.0350);

  for (const [label, pt] of [
    ['Karachi Harbour', harbour],
    ['Chinna Creek', chinnaCreek],
    ['Boat Basin', boatBasin],
    ['Gizri Creek', gizriCreek],
    ['Korangi Creek', korangiCreek],
    ['Offshore Arabian Sea', offshoreSea],
  ] as const) {
    assert.equal(isPointInCoastalWater(pt.x, pt.z), true, `${label} must detect as coastal water`);
    assert.ok(getWaterDepthAt(pt.x, pt.z) > 0.3, `${label} must carve depth below water surface`);
  }
});

test('OsmKarachiStore.synthesizeSectorLocalGrid fills outer dry sectors idempotently and skips water', () => {
  const store = new OsmKarachiStore();

  // Sector (6, 0) (x ~ 3000m, z ~ 0m) lies outside the [-2520, 2520] master grid and generates outer streets
  const synthA = store.synthesizeSectorLocalGrid(6, 0, 500);
  assert.ok(synthA.length > 0, 'Outer land sector beyond master grid should generate local connecting streets');
  assert.ok(
    synthA.every((road) => road.points.every((pt) => !isPointInCoastalWater(pt.x, pt.z, 2))),
    'Synthesized local streets must never enter coastal water'
  );

  // Calling again is idempotent (no duplicate edges)
  const synthAgain = store.synthesizeSectorLocalGrid(6, 0, 500);
  assert.equal(synthAgain.length, 0, 'Repeated synthesis for same sector must return empty');

  // Deep offshore sea sector (0, 5) (z = 2500m >> coastZ) produces 0 streets
  const offshoreSynth = store.synthesizeSectorLocalGrid(0, 5, 500);
  assert.equal(offshoreSynth.length, 0, 'Offshore ocean sectors must not generate streets');
});

test('Citywide master road network covers all Greater Karachi districts cleanly without old fragmented OSM stubs', () => {
  const store = new OsmKarachiStore();
  const hubs: Array<[string, number, number]> = [
    ['Saddar / Empress Market', 0, 0],
    ['North Nazimabad', 0, -1900],
    ['Mauripur / Hawkesbay', -1800, -400],
    ['Shahrah / Malir', 1800, -500],
    ['Korangi Industrial', 1500, 700],
    ['Clifton / DHA', 200, 1100],
  ];

  for (const [label, x, z] of hubs) {
    const roads = store.getRoadsInBounds(x - 250, x + 250, z - 250, z + 250);
    assert.ok(roads.length >= 2, `${label} must have connected master roads`);
  }

  const allMaster = store.getRoadsInBounds(-2600, 2600, -2600, 2600);
  assert.ok(allMaster.length > 100, 'Master citywide road network must populate entire map');
  assert.equal(
    allMaster.some((r) => r.id.startsWith('osm_r_')),
    false,
    'Old fragmented osm_r_* road stubs must be completely removed'
  );
  assert.ok(
    allMaster.every((r) => r.points.length >= 2 && r.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))),
    'All master roads must have valid finite polyline coordinates'
  );
});

test('All 21 Karachi flyovers and 17 Chowrangi roundabouts snap cleanly without overlaps or coastal submerged land hubs', () => {
  // Ensure OsmKarachiStore constructor snaps flyovers cleanly
  new OsmKarachiStore();

  assert.equal(KARACHI_FLYOVERS.length, 21, 'Expected all 21 Greater Karachi flyovers and bridges');
  assert.equal(KARACHI_ROUNDABOUTS.length, 17, 'Expected all 17 Greater Karachi roundabouts (Chowrangis)');

  for (const rb of KARACHI_ROUNDABOUTS) {
    assert.ok(Number.isFinite(rb.x) && Number.isFinite(rb.z), `${rb.id} must have finite coordinates`);
    assert.ok(rb.outerRadius > rb.innerRadius + 6, `${rb.id} must have wide circular driving lanes`);
    assert.equal(isPointInCoastalWater(rb.x, rb.z), false, `${rb.name} must sit on dry land`);
  }

  for (const f of KARACHI_FLYOVERS) {
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.z) && Number.isFinite(f.heading), `${f.id} finite check`);
    assert.ok(f.deckY >= 4.2 && f.width >= 10, `${f.id} must have full two-way deck clearance`);
    if (!f.isWaterBridge) {
      assert.equal(isPointInCoastalWater(f.x, f.z), false, `${f.name} is a land flyover and must stay off water`);
    }

    // Center underpass stays clear for perpendicular ground-level cross traffic (currentY = 0 -> surfaceY = 0)
    const underpass = sampleFlyoverSurfaceY(f.x, f.z, 0);
    assert.equal(underpass.surfaceY, 0, `${f.name} underpass must remain unobstructed at ground level`);

    // On top of flat bridge deck (currentY = deckY) stays cleanly at deckY
    const topDeck = sampleFlyoverSurfaceY(f.x, f.z, f.deckY);
    assert.equal(topDeck.surfaceY, f.deckY, `${f.name} top deck must support driving & walking`);
    assert.equal(topDeck.onElevatedDeck, true);

    // Entry ramp rises monotonically from ground to half-height midpoint
    const sinH = Math.sin(f.heading);
    const cosH = Math.cos(f.heading);
    const midV = -(f.deckLength * 0.5 + f.rampLength * 0.5);
    const midRamp = sampleFlyoverSurfaceY(f.x + sinH * midV, f.z + cosH * midV, f.deckY * 0.5);
    assert.ok(
      Math.abs(midRamp.surfaceY - f.deckY * 0.5) < 0.25,
      `${f.name} midpoint ramp elevation should be half deckY`
    );

    // Median piers sit outside the cross-roadway underpass (|v| >= 18m)
    const piers = getFlyoverPierPositions(f);
    assert.ok(piers.length >= 2);
    for (const p of piers) {
      const local = worldToFlyoverLocal(f, p.x, p.z);
      assert.ok(Math.abs(local.v) >= 17.5, `${f.name} pier must leave central crossroad open`);
    }

    // Verify no flyover ramp collides directly into any roundabout outer ring
    for (const rb of KARACHI_ROUNDABOUTS) {
      const local = worldToFlyoverLocal(f, rb.x, rb.z);
      const insideBox =
        Math.abs(local.u) < f.width * 0.5 + rb.outerRadius * 0.5 &&
        Math.abs(local.v) < f.deckLength * 0.5 + f.rampLength + rb.outerRadius * 0.5;
      assert.equal(insideBox, false, `${f.name} must not collide with ${rb.name}`);
    }
  }
});

test('GTA 6 police AI enforces building LoS occlusion, vehicle-swap stealth, PIT tactics, and LKP sweeps', () => {
  const colliders = [
    // Tall Saddar building blocking sight along Z axis
    { minX: -12, maxX: 12, minZ: 18, maxZ: 34, isSolid: true, height: 14, tag: 'building' },
    // Short curb should not block tall cop/player eye lines
    { minX: -8, maxX: 8, minZ: -20, maxZ: -16, isSolid: true, height: 0.4, tag: 'curb' },
    // Rotated OBB kiosk blocking diagonal sightline
    {
      minX: 40,
      maxX: 56,
      minZ: -8,
      maxZ: 8,
      cx: 48,
      cz: 0,
      halfW: 8,
      halfD: 8,
      rotationY: Math.PI / 4,
      isSolid: true,
      height: 6,
      tag: 'building',
    },
    // Circular pillar blocking ray
    { minX: -54, maxX: -46, minZ: -4, maxZ: 4, cx: -50, cz: 0, radius: 4, isSolid: true, height: 8, tag: 'pillar' },
  ];

  // Sightline blocked by building
  assert.equal(hasLineOfSight(0, 0, 0, 50, colliders), false, 'Building must block police line of sight');
  // Sightline passes over short curb
  assert.equal(hasLineOfSight(0, 0, 0, -40, colliders), true, 'Low 0.4m curb must not block street line of sight');
  // Rotated OBB & circular pillar block rays
  assert.equal(hasLineOfSight(32, 0, 64, 0, colliders), false, 'Rotated OBB building must block sight');
  assert.equal(hasLineOfSight(-65, 0, -35, 0, colliders), false, 'Circular monument must block sight');

  // Vehicle-swap / ditch stealth: at 65m directly ahead, cruiser spots known hot car (baseRange 90m),
  // but loses recognition at 65m once player ditches car (suspectUnknown shrinks effective range to ~44% = 39.6m)
  const knownSpot = canObserverSpotPlayer({
    observerX: 0,
    observerZ: 0,
    observerHeading: Math.PI, // North (-Z)
    playerX: 0,
    playerZ: -65,
    baseRange: 90,
    coneCosThreshold: 0.25,
    suspectUnknown: false,
    playerMakingCommotion: false,
    colliders,
  });
  const swappedSpot = canObserverSpotPlayer({
    observerX: 0,
    observerZ: 0,
    observerHeading: Math.PI,
    playerX: 0,
    playerZ: -65,
    baseRange: 90,
    coneCosThreshold: 0.25,
    suspectUnknown: true,
    playerMakingCommotion: false,
    colliders,
  });
  assert.equal(knownSpot, true, 'Known flagged car at 65m ahead in clear LoS must be spotted');
  assert.equal(swappedSpot, false, 'Swapping/ditching vehicle must hide player at medium 65m range');

  // Tactical targeting: fast chase at 2★+ gives PIT maneuvers on unit 1 & 2, and LKP bounded sweeps when hidden
  const pitTarget = computePolicePursuitTarget({
    unitIndex: 1,
    copX: 0,
    copZ: 20,
    playerX: 0,
    playerZ: 0,
    playerHeading: Math.PI,
    playerSpeed: 18,
    inVehicle: true,
    lastKnownX: 0,
    lastKnownZ: 0,
    searchRadius: 76,
    spotted: true,
    allowPit: true,
    elapsed: 3.0,
  });
  assert.equal(pitTarget.mode, 'pit_left', 'Unit 1 closing under 28m with allowPit should execute PIT rear-quarter push');

  const searchTarget = computePolicePursuitTarget({
    unitIndex: 0,
    copX: -90,
    copZ: 40,
    playerX: 500, // Player escaped far away — must NOT leak to cop target
    playerZ: -500,
    playerHeading: 0,
    playerSpeed: 0,
    inVehicle: false,
    lastKnownX: 120,
    lastKnownZ: -80,
    searchRadius: 62,
    spotted: false,
    allowPit: false,
    elapsed: 4.5,
  });
  assert.equal(searchTarget.mode, 'search');
  assert.ok(
    Math.hypot(searchTarget.tx - 120, searchTarget.tz - -80) <= 65,
    'Hidden pursuit target must orbit LKP search perimeter, never exact player coordinates'
  );

  // Escalation & APB metadata checks
  assert.equal(KARACHI_POLICE_STATIONS.length, 7);
  assert.equal(getNearestPoliceStation(0, 0).station.id, 'thana_preedy');
  assert.match(describeVehicleApb('corolla', '#e8ece6'), /White.*Indus Classic/i);
  assert.equal(getPoliceTierConfig(1).allowPit, false);
  assert.equal(getPoliceTierConfig(2).allowPit, true);
  assert.ok(getPoliceTierConfig(5).cruiserMaxSpeedMs > getPoliceTierConfig(1).cruiserMaxSpeedMs);

  // Tactical dismount tests
  assert.equal(shouldOfficersDismount(12, 0, false, 0, false), true, 'Officers dismount if suspect is on foot nearby');
  assert.equal(shouldOfficersDismount(14, 2, true, 4, false), true, 'Officers dismount if suspect car is pinned/slow');
  assert.equal(shouldOfficersDismount(35, 25, true, 20, false), false, 'Officers stay in cruisers during high speed chase');
  assert.equal(shouldOfficersDismount(100, 25, true, 0, true), true, 'Officers bail out if cruiser is disabled');

  // Radio call dictionary tests
  assert.ok(KARACHI_POLICE_RADIO_CALLS.box_front.urdu.length > 0);
  assert.ok(KARACHI_POLICE_RADIO_CALLS.pit_spin.urdu.length > 0);
  assert.ok(KARACHI_POLICE_RADIO_CALLS.officers_dismount.urdu.length > 0);
  assert.ok(KARACHI_POLICE_RADIO_CALLS.roadblock_active.urdu.length > 0);
  assert.ok(KARACHI_POLICE_RADIO_CALLS.lost_visual.urdu.length > 0);
  assert.ok(KARACHI_POLICE_RADIO_CALLS.dispatch_spotted.urdu.length > 0);
});

test('Every baseline road-over-water crossing is bridged and Harbour Speedboat is configured', () => {
  assert.equal(KARACHI_WATER_BRIDGES.length, 6, 'Expected 6 explicit road-over-water bridges');
  assert.equal(ALL_KARACHI_BRIDGES.length, 27, 'Expected 21 flyovers + 6 water bridges = 27 total');
  assert.equal(VEHICLE_SPECS.boat.category, 'boat');
  assert.equal(VEHICLE_SPECS.boat.engineType, 'boat');

  // Verify every baseline road water span >= 20m has a bridge covering its midpoint
  for (const road of BASELINE_KARACHI_ROADS) {
    let inWet = false;
    let start: { x: number; z: number } | null = null;
    let last: { x: number; z: number } | null = null;
    const checkSpan = () => {
      if (!start || !last) return;
      const span = Math.hypot(last.x - start.x, last.z - start.z);
      if (span >= 20) {
        const mx = (start.x + last.x) * 0.5;
        const mz = (start.z + last.z) * 0.5;
        const bridge = isPointInFlyoverFootprint(mx, mz, 8, 12);
        assert.ok(bridge, `Road ${road.id} water crossing (${Math.round(mx)}, ${Math.round(mz)}) len=${Math.round(span)}m must have a bridge`);
      }
    };
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.ceil(segLen / 5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        const wet = isPointInCoastalWater(x, z, 0);
        if (wet && !inWet) {
          inWet = true;
          start = { x, z };
        }
        if (wet) last = { x, z };
        if (!wet && inWet) {
          checkSpan();
          inWet = false;
          start = null;
          last = null;
        }
      }
    }
    if (inWet) checkSpan();
  }
});
