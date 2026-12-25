/**
 * Topological Road Graph & Uniform Spatial Grid Index for Karachi Streets.
 *
 * Pure TypeScript (no Three.js/DOM dependencies) so it can be shared across
 * traffic AI, pedestrian sidewalk placement, minimap rendering, and unit tests.
 *
 * Coordinate convention:
 *   +X = East, -Z = North, +Z = South
 *   Heading h = atan2(dx, dz), forward = (sin(h), cos(h))
 *   Pakistan drives on the LEFT: left perpendicular = (+cos(h), -sin(h))
 */

export interface GraphPoint {
  x: number;
  z: number;
}

export interface GraphRoadEdge {
  id: string;
  name: string;
  highway: string;
  width: number;
  lanes: number;
  oneway: boolean;
  /** 1 = forward along points[], -1 = reversed, 0 = bidirectional */
  onewayDir?: 1 | -1 | 0;
  bridge?: boolean;
  tunnel?: boolean;
  layer?: number;
  junction?: string;
  points: GraphPoint[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GraphConnection<T extends GraphRoadEdge = GraphRoadEdge> {
  road: T;
  ptIndex: number;
  dir: 1 | -1;
  turnScore: number;
}

export interface NearestRoadResult {
  x: number;
  z: number;
  heading: number;
  width: number;
  name: string;
  dist: number;
  highway: string;
  oneway: boolean;
  layer: number;
}

/**
 * Computes Pakistan left-hand lane offset perpendicular to travel heading.
 * Vehicles travel in direction (sin(heading), cos(heading)), so their LEFT side
 * is (+cos(heading), -sin(heading)).
 */
export function getLeftHandLaneOffset(
  roadWidth: number,
  oneway: boolean,
  vehicleClass: 'car' | 'bus' | 'bike' | 'rickshaw' = 'car'
): number {
  if (oneway) {
    // Oneway roads center traffic slightly left of the median
    return Math.min(roadWidth * 0.14, 1.4);
  }
  const base = Math.min(roadWidth * 0.25, 3.1);
  if (vehicleClass === 'bike') return Math.min(roadWidth * 0.34, 4.2); // slow left curb lane
  if (vehicleClass === 'rickshaw') return Math.min(roadWidth * 0.30, 3.7);
  if (vehicleClass === 'bus') return Math.min(roadWidth * 0.24, 2.9);
  return base;
}

export function applyLeftHandOffset(
  x: number,
  z: number,
  heading: number,
  laneOffset: number
): GraphPoint {
  return {
    x: x + Math.cos(heading) * laneOffset,
    z: z - Math.sin(heading) * laneOffset,
  };
}

export function getEdgeLayer(edge: Pick<GraphRoadEdge, 'layer' | 'bridge' | 'tunnel'>): number {
  if (typeof edge.layer === 'number' && Number.isFinite(edge.layer)) return Math.round(edge.layer);
  if (edge.bridge) return 1;
  if (edge.tunnel) return -1;
  return 0;
}

export function getAllowedDirs(edge: Pick<GraphRoadEdge, 'oneway' | 'onewayDir'>): Array<1 | -1> {
  if (edge.onewayDir === 1) return [1];
  if (edge.onewayDir === -1) return [-1];
  if (edge.oneway) return [1];
  return [1, -1];
}

export function isTrafficDrivable(edge: Pick<GraphRoadEdge, 'highway' | 'points'>): boolean {
  if (edge.points.length < 2) return false;
  return edge.highway !== 'service' && edge.highway !== 'footway' && edge.highway !== 'path';
}

interface NodeRef<T extends GraphRoadEdge> {
  road: T;
  ptIndex: number;
  dir: 1 | -1;
  heading: number;
}

export class RoadGraph<T extends GraphRoadEdge = GraphRoadEdge> {
  private readonly cellSize: number;
  private readonly snapGridSize: number;
  private readonly spatial = new Map<string, T[]>();
  private readonly edges = new Map<string, T>();
  private readonly nodes = new Map<string, NodeRef<T>[]>();

  constructor(cellSize = 100, snapGridSize = 18) {
    this.cellSize = cellSize;
    this.snapGridSize = snapGridSize;
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private nodeKey(x: number, z: number, layer: number): string {
    const qx = Math.round(x / this.snapGridSize);
    const qz = Math.round(z / this.snapGridSize);
    return `${qx},${qz},${layer}`;
  }

  public clear(): void {
    this.spatial.clear();
    this.edges.clear();
    this.nodes.clear();
  }

  public get size(): number {
    return this.edges.size;
  }

  public addEdge(edge: T): void {
    if (!edge || edge.points.length < 2 || this.edges.has(edge.id)) return;
    this.edges.set(edge.id, edge);

    const minCx = Math.floor(edge.minX / this.cellSize);
    const maxCx = Math.floor(edge.maxX / this.cellSize);
    const minCz = Math.floor(edge.minZ / this.cellSize);
    const maxCz = Math.floor(edge.maxZ / this.cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = this.cellKey(cx, cz);
        let bucket = this.spatial.get(key);
        if (!bucket) {
          bucket = [];
          this.spatial.set(key, bucket);
        }
        bucket.push(edge);
      }
    }

    // Index drivable graph nodes segregated by vertical layer (bridge/tunnel/ground)
    if (!isTrafficDrivable(edge)) return;
    const layer = getEdgeLayer(edge);
    const allowed = getAllowedDirs(edge);
    const lastIdx = edge.points.length - 1;

    if (allowed.includes(1)) {
      const a = edge.points[0];
      const b = edge.points[1];
      this.registerNodeRef(a.x, a.z, layer, {
        road: edge,
        ptIndex: 1,
        dir: 1,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      });
    }
    if (allowed.includes(-1)) {
      const a = edge.points[lastIdx];
      const b = edge.points[lastIdx - 1];
      this.registerNodeRef(a.x, a.z, layer, {
        road: edge,
        ptIndex: lastIdx - 1,
        dir: -1,
        heading: Math.atan2(b.x - a.x, b.z - a.z),
      });
    }
  }

  private registerNodeRef(x: number, z: number, layer: number, ref: NodeRef<T>): void {
    const key = this.nodeKey(x, z, layer);
    let list = this.nodes.get(key);
    if (!list) {
      list = [];
      this.nodes.set(key, list);
    }
    list.push(ref);
  }

  public addEdges(edges: T[]): void {
    for (const e of edges) this.addEdge(e);
  }

  public queryInBounds(minX: number, maxX: number, minZ: number, maxZ: number): T[] {
    const seen = new Set<string>();
    const out: T[] = [];
    const minCx = Math.floor(minX / this.cellSize);
    const maxCx = Math.floor(maxX / this.cellSize);
    const minCz = Math.floor(minZ / this.cellSize);
    const maxCz = Math.floor(maxZ / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const bucket = this.spatial.get(this.cellKey(cx, cz));
        if (!bucket) continue;
        for (const r of bucket) {
          if (seen.has(r.id)) continue;
          if (r.maxX >= minX && r.minX <= maxX && r.maxZ >= minZ && r.minZ <= maxZ) {
            seen.add(r.id);
            out.push(r);
          }
        }
      }
    }
    return out;
  }

  public isNearRoad(x: number, z: number, margin: number, ignoreFootways = true): boolean {
    const pad = margin + 12;
    const candidates = this.queryInBounds(x - pad, x + pad, z - pad, z + pad);
    for (const r of candidates) {
      if (ignoreFootways && r.highway === 'footway') continue;
      const thresh = r.width * 0.5 + margin;
      if (x < r.minX - thresh || x > r.maxX + thresh || z < r.minZ - thresh || z > r.maxZ + thresh) continue;
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
        const dx = x - (a.x + vx * t);
        const dz = z - (a.z + vz * t);
        if (dx * dx + dz * dz < thresh * thresh) return true;
      }
    }
    return false;
  }

  /**
   * Verifies that an oriented rectangular footprint (building, compound, container)
   * does not encroach on ANY drivable road carriageway (including corners & edges).
   */
  public isOrientedBoxClearOfRoads(
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotationY: number,
    clearance = 1.5
  ): boolean {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);

    // Sample center, corners, edge midpoints, and denser grid for wide footprints
    const stepsU = w > 18 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];
    const stepsV = d > 18 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1];

    for (const su of stepsU) {
      const lu = su * hw;
      for (const sv of stepsV) {
        const lv = sv * hd;
        // Three.js +Y rotation: wx = lu*cos + lv*sin, wz = -lu*sin + lv*cos
        const wx = cx + lu * cos + lv * sin;
        const wz = cz - lu * sin + lv * cos;
        if (this.isNearRoad(wx, wz, clearance, true)) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Fits an oriented footprint onto a block so NONE of its sides or corners encroach
   * on drivable roads. Rejects only if the center itself is on a road or trimming
   * shrinks either dimension below minSize; otherwise trims only the overhanging edge(s).
   */
  public fitOrientedBoxClearOfRoads(
    cx: number,
    cz: number,
    w: number,
    d: number,
    rotationY: number,
    clearance = 0.45,
    minSize = 4.2
  ): { x: number; z: number; w: number; d: number } | null {
    if (this.isNearRoad(cx, cz, Math.max(0.15, clearance * 0.4), true)) {
      return null;
    }
    if (this.isOrientedBoxClearOfRoads(cx, cz, w, d, rotationY, clearance)) {
      return { x: cx, z: cz, w, d };
    }

    let uMin = -w * 0.5;
    let uMax = w * 0.5;
    let vMin = -d * 0.5;
    let vMax = d * 0.5;
    const cos = Math.cos(rotationY);
    const sin = Math.sin(rotationY);

    const edgeHits = (fixedU: number | null, fixedV: number | null): boolean => {
      for (let k = 0; k <= 4; k++) {
        const f = k / 4;
        const u = fixedU !== null ? fixedU : uMin + (uMax - uMin) * f;
        const v = fixedV !== null ? fixedV : vMin + (vMax - vMin) * f;
        const wx = cx + u * cos + v * sin;
        const wz = cz - u * sin + v * cos;
        if (this.isNearRoad(wx, wz, clearance, true)) return true;
      }
      return false;
    };

    const step = 0.9;
    for (let iter = 0; iter < 24; iter++) {
      let changed = false;
      if (edgeHits(uMax, null)) {
        uMax -= step;
        changed = true;
      }
      if (edgeHits(uMin, null)) {
        uMin += step;
        changed = true;
      }
      if (uMax - uMin < minSize) return null;
      if (edgeHits(null, vMax)) {
        vMax -= step;
        changed = true;
      }
      if (edgeHits(null, vMin)) {
        vMin += step;
        changed = true;
      }
      if (vMax - vMin < minSize) return null;
      if (!changed) break;
    }

    const nw = uMax - uMin;
    const nd = vMax - vMin;
    if (nw < minSize || nd < minSize) return null;
    const mu = (uMin + uMax) * 0.5;
    const mv = (vMin + vMax) * 0.5;
    const ncx = cx + mu * cos + mv * sin;
    const ncz = cz - mu * sin + mv * cos;

    if (!this.isOrientedBoxClearOfRoads(ncx, ncz, nw, nd, rotationY, clearance * 0.5)) {
      return null;
    }
    return { x: ncx, z: ncz, w: nw, d: nd };
  }

  public findNearestPoint(x: number, z: number, searchRadius = 260): NearestRoadResult {
    let bestD = Infinity;
    let best: NearestRoadResult = {
      x,
      z,
      heading: 0,
      width: 12,
      name: 'Karachi Road',
      dist: 0,
      highway: 'secondary',
      oneway: false,
      layer: 0,
    };

    const scanList = (list: Iterable<T>) => {
      for (const r of list) {
        if (r.highway === 'footway') continue;
        for (let i = 0; i < r.points.length - 1; i++) {
          const a = r.points[i];
          const b = r.points[i + 1];
          const vx = b.x - a.x;
          const vz = b.z - a.z;
          const lenSq = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
          const px = a.x + vx * t;
          const pz = a.z + vz * t;
          const d = Math.hypot(x - px, z - pz);
          if (d < bestD) {
            bestD = d;
            best = {
              x: px,
              z: pz,
              heading: Math.atan2(vx, vz),
              width: r.width,
              name: r.name,
              dist: d,
              highway: r.highway,
              oneway: r.oneway,
              layer: getEdgeLayer(r),
            };
          }
        }
      }
    };

    const local = this.queryInBounds(x - searchRadius, x + searchRadius, z - searchRadius, z + searchRadius);
    if (local.length > 0) {
      scanList(local);
    } else {
      scanList(this.edges.values());
    }
    return best;
  }

  /**
   * Finds the best connected outgoing road edge from (endX, endZ) respecting:
   *  - vertical layer separation (flyovers never connect to ground roads underneath)
   *  - one-way restrictions (never enters a one-way road backwards)
   *  - smooth turn angle preference (avoids abrupt U-turns)
   */
  public findConnectedEdge(
    current: T,
    endX: number,
    endZ: number,
    snapRadius = 26,
    incomingHeading?: number
  ): GraphConnection<T> | null {
    const layer = getEdgeLayer(current);
    const qx = Math.round(endX / this.snapGridSize);
    const qz = Math.round(endZ / this.snapGridSize);
    const cellSpan = Math.max(1, Math.ceil(snapRadius / this.snapGridSize));

    const candidates: GraphConnection<T>[] = [];
    const seen = new Set<string>();

    const evalCandidate = (road: T, ptIndex: number, dir: 1 | -1, outHeading: number, dist: number) => {
      if (road.id === current.id || dist > snapRadius) return;
      const dedupeKey = `${road.id}:${dir}:${ptIndex}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);

      let turnScore = 1 - dist / (snapRadius + 1);
      if (incomingHeading !== undefined) {
        const diff = Math.abs(Math.atan2(Math.sin(outHeading - incomingHeading), Math.cos(outHeading - incomingHeading)));
        // Prefer straight/gentle turns; strongly penalize sharp U-turns
        const align = Math.cos(diff); // +1 straight, 0 90°, -1 U-turn
        turnScore += align * 1.4;
      }
      candidates.push({ road, ptIndex, dir, turnScore });
    };

    // 1. Fast lookup via layer-segregated node hash
    for (let dx = -cellSpan; dx <= cellSpan; dx++) {
      for (let dz = -cellSpan; dz <= cellSpan; dz++) {
        const list = this.nodes.get(`${qx + dx},${qz + dz},${layer}`);
        if (!list) continue;
        for (const ref of list) {
          const originPt = ref.road.points[ref.dir === 1 ? 0 : ref.road.points.length - 1];
          const dist = Math.hypot(originPt.x - endX, originPt.z - endZ);
          evalCandidate(ref.road, ref.ptIndex, ref.dir, ref.heading, dist);
        }
      }
    }

    // 2. Also allow T-junction entry onto mid-edge vertices on the same layer
    if (candidates.length === 0) {
      const nearby = this.queryInBounds(endX - snapRadius, endX + snapRadius, endZ - snapRadius, endZ + snapRadius);
      for (const r of nearby) {
        if (r.id === current.id || !isTrafficDrivable(r)) continue;
        if (getEdgeLayer(r) !== layer) continue;
        const allowed = getAllowedDirs(r);
        for (let i = 0; i < r.points.length; i++) {
          const p = r.points[i];
          const dist = Math.hypot(p.x - endX, p.z - endZ);
          if (dist > snapRadius) continue;
          if (allowed.includes(1) && i + 1 < r.points.length) {
            const nxt = r.points[i + 1];
            evalCandidate(r, i + 1, 1, Math.atan2(nxt.x - p.x, nxt.z - p.z), dist);
          }
          if (allowed.includes(-1) && i - 1 >= 0) {
            const prv = r.points[i - 1];
            evalCandidate(r, i - 1, -1, Math.atan2(prv.x - p.x, prv.z - p.z), dist);
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.turnScore - a.turnScore);
    // Pick among the top 2 well-aligned choices for natural variety without erratic U-turns
    if (candidates.length >= 2 && candidates[1].turnScore > candidates[0].turnScore - 0.55) {
      return Math.random() < 0.65 ? candidates[0] : candidates[1];
    }
    return candidates[0];
  }

  /**
   * Fast A* road graph waypoint route between two city coordinates.
   * Traverses the valid Karachi road network with layer consistency, one-way enforcement,
   * and left-hand lane offset, allowing police cruisers and vehicles to navigate city blocks
   * cleanly without colliding with buildings.
   */
  public findRoadPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    maxHops = 10,
    laneOffset = 1.4
  ): GraphPoint[] {
    const directDist = Math.hypot(goalX - startX, goalZ - startZ);
    if (directDist < 28) {
      return [{ x: goalX, z: goalZ }];
    }

    const startNear = this.findNearestPoint(startX, startZ, 260);
    const goalNear = this.findNearestPoint(goalX, goalZ, 380);

    const startEdge = this.edges.get(startNear.name) || Array.from(this.edges.values()).find((e) => e.name === startNear.name);
    if (!startEdge) {
      return [{ x: goalX, z: goalZ }];
    }

    interface QueueNode {
      road: T;
      dir: 1 | -1;
      cost: number;
      estTotal: number;
      path: GraphPoint[];
    }

    const initialH = Math.hypot(startNear.x - goalNear.x, startNear.z - goalNear.z);
    const queue: QueueNode[] = [
      {
        road: startEdge,
        dir: 1,
        cost: 0,
        estTotal: initialH,
        path: [applyLeftHandOffset(startNear.x, startNear.z, startNear.heading, laneOffset)],
      },
    ];

    const visited = new Set<string>();
    let bestNode: QueueNode = queue[0];
    let bestDistToGoal = initialH;

    while (queue.length > 0 && visited.size < 28) {
      queue.sort((a, b) => a.estTotal - b.estTotal);
      const current = queue.shift()!;
      const key = `${current.road.id}:${current.dir}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const pts = current.road.points;
      const endPt = current.dir === 1 ? pts[pts.length - 1] : pts[0];
      const distToGoal = Math.hypot(endPt.x - goalNear.x, endPt.z - goalNear.z);

      if (distToGoal < bestDistToGoal) {
        bestDistToGoal = distToGoal;
        bestNode = current;
      }

      if (distToGoal < 42 || current.path.length >= maxHops * 3) {
        bestNode = current;
        break;
      }

      const conn = this.findConnectedEdge(current.road, endPt.x, endPt.z, 36);
      if (conn && !visited.has(`${conn.road.id}:${conn.dir}`)) {
        const segPts: GraphPoint[] = [];
        const nextPts = conn.road.points;
        const indices = conn.dir === 1
          ? Array.from({ length: nextPts.length }, (_, i) => i)
          : Array.from({ length: nextPts.length }, (_, i) => nextPts.length - 1 - i);

        for (let k = 0; k < indices.length; k++) {
          const pt = nextPts[indices[k]];
          const nextP = indices[k + 1] !== undefined ? nextPts[indices[k + 1]] : pt;
          const h = Math.atan2(nextP.x - pt.x, nextP.z - pt.z);
          segPts.push(applyLeftHandOffset(pt.x, pt.z, h, laneOffset));
        }

        const newCost = current.cost + (conn.road.points.length * 10);
        const estH = Math.hypot(endPt.x - goalNear.x, endPt.z - goalNear.z);
        queue.push({
          road: conn.road,
          dir: conn.dir,
          cost: newCost,
          estTotal: newCost + estH,
          path: current.path.concat(segPts),
        });
      }
    }

    if (bestNode.path.length > 1) {
      bestNode.path.push({ x: goalX, z: goalZ });
      return bestNode.path;
    }

    return [{ x: goalX, z: goalZ }];
  }
}
