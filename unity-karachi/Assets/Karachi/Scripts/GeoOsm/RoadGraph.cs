using System;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;

namespace Karachi.GeoOsm
{
    public sealed class RoadGraphNode
    {
        public int id;
        public Vector3 position; // Unity XZ
        public int layer;
        public readonly List<RoadGraphEdge> outgoing = new List<RoadGraphEdge>();
        public readonly List<RoadGraphEdge> incoming = new List<RoadGraphEdge>();
    }

    public sealed class RoadGraphEdge
    {
        public int id;
        public string roadId;
        public string highway;
        public RoadGraphNode from;
        public RoadGraphNode to;
        public float length;
        public float width;
        public int lanes;
        public bool oneway;
        public int layer;
        public bool bridge;
        public float speedLimitMs;

        public Vector3 Direction => length > 0.001f ? (to.position - from.position) / length : Vector3.forward;

        /// <summary>Pakistan left-hand drive lane center offset relative to edge centerline.</summary>
        public Vector3 GetLeftLaneOffset(int laneIndex = 0)
        {
            var dir = Direction;
            var left = new Vector3(-dir.z, 0f, dir.x); // Left of travel in Unity (+Y up)
            float laneWidth = Mathf.Clamp(width / Mathf.Max(2, lanes), 2.8f, 4.0f);
            // On one-way multi-lane roads, lane 0 is the left-hand travel lane and
            // higher indices move progressively to the right for safe overtaking.
            float baseOffset = oneway
                ? ((Mathf.Max(1, lanes) - 1) * 0.5f - Mathf.Clamp(laneIndex, 0, Mathf.Max(0, lanes - 1))) * laneWidth
                : laneWidth * (0.5f + laneIndex);
            return left * baseOffset;
        }
    }

    /// <summary>
    /// Layer-segregated spatial road graph supporting Pakistan left-hand driving lanes and A* pathfinding.
    /// </summary>
    public sealed class RoadGraph
    {
        private const float CellSize = 40f;
        // The builder rounds projected OSM coordinates to 0.1 Unity units.
        // Shared OSM node coordinates therefore match exactly; use a sub-metre
        // tolerance so close parallel streets are not merged accidentally.
        private const float SnapRadius = 0.08f;
        private const float MinimumTravelCostPerWorldUnit = 12f / 32f;

        public readonly List<RoadGraphNode> Nodes = new List<RoadGraphNode>();
        public readonly List<RoadGraphEdge> Edges = new List<RoadGraphEdge>();
        private readonly Dictionary<Vector3Int, List<RoadGraphNode>> _grid = new Dictionary<Vector3Int, List<RoadGraphNode>>();
        private readonly HashSet<int> _layers = new HashSet<int>();

        public void Clear()
        {
            Nodes.Clear();
            Edges.Clear();
            _grid.Clear();
            _layers.Clear();
        }

        public void AddOsmRoads(IEnumerable<OsmRoad> roads)
        {
            if (roads == null) return;
            foreach (var r in roads)
            {
                if (r.points == null || r.points.Count < 2) continue;
                if (r.highway == "footway" || r.highway == "path" || r.highway == "steps") continue;

                float speedLimit = r.highway switch
                {
                    "motorway" => 32f,
                    "trunk" => 26f,
                    "primary" => 20f,
                    "secondary" => 16f,
                    "tertiary" => 13f,
                    "service" => 8f,
                    _ => 11f
                };

                float y = r.bridge ? 4.8f : (r.tunnel ? -4.2f : 0f);
                RoadGraphNode prev = null;
                for (int i = 0; i < r.points.Count; i++)
                {
                    var pos = r.points[i].ToUnity(y);
                    var node = GetOrCreateNode(pos, r.layer);
                    if (prev != null && prev.id != node.id)
                    {
                        float len = Vector3.Distance(prev.position, node.position);
                        // Preserve short urban connector segments; only discard
                        // effectively zero-length edges produced by duplicate rounded nodes.
                        if (len > 0.05f)
                        {
                            bool allowForward = r.onewayDir >= 0;
                            bool allowReverse = !r.oneway || r.onewayDir == -1;
                            if (allowForward) AddEdge(r, prev, node, len, speedLimit);
                            if (allowReverse) AddEdge(r, node, prev, len, speedLimit);
                        }
                    }
                    prev = node;
                }
            }
        }

        private void AddEdge(OsmRoad r, RoadGraphNode from, RoadGraphNode to, float len, float speedLimit)
        {
            var e = new RoadGraphEdge
            {
                id = Edges.Count,
                roadId = r.id,
                highway = r.highway,
                from = from,
                to = to,
                length = len,
                width = r.width > 1f ? r.width : 8.5f,
                lanes = Mathf.Max(1, r.lanes),
                oneway = r.oneway,
                layer = r.layer,
                bridge = r.bridge,
                speedLimitMs = speedLimit
            };
            Edges.Add(e);
            from.outgoing.Add(e);
            to.incoming.Add(e);
        }

        private RoadGraphNode GetOrCreateNode(Vector3 pos, int layer)
        {
            var key = new Vector3Int(Mathf.FloorToInt(pos.x / CellSize), layer, Mathf.FloorToInt(pos.z / CellSize));
            for (int dx = -1; dx <= 1; dx++)
            {
                for (int dz = -1; dz <= 1; dz++)
                {
                    var nKey = new Vector3Int(key.x + dx, layer, key.z + dz);
                    if (!_grid.TryGetValue(nKey, out var bucket)) continue;
                    foreach (var n in bucket)
                    {
                        if ((n.position - pos).sqrMagnitude <= SnapRadius * SnapRadius) return n;
                    }
                }
            }
            var created = new RoadGraphNode { id = Nodes.Count, position = pos, layer = layer };
            Nodes.Add(created);
            _layers.Add(layer);
            if (!_grid.TryGetValue(key, out var list))
            {
                list = new List<RoadGraphNode>();
                _grid[key] = list;
            }
            list.Add(created);
            return created;
        }

        public RoadGraphNode FindNearestNode(Vector3 worldPos, int preferredLayer = 0)
        {
            return FindNearestNode(worldPos, float.PositiveInfinity, preferredLayer, false);
        }

        /// <summary>
        /// Finds a nearby road node using the graph's spatial hash. maxDistance is in Unity units.
        /// Set requireIncoming for a route destination on a one-way road; starts require outgoing edges.
        /// </summary>
        public RoadGraphNode FindNearestNode(
            Vector3 worldPos,
            float maxDistance,
            int preferredLayer = 0,
            bool requireIncoming = false)
        {
            if (float.IsNaN(maxDistance) || maxDistance < 0f)
                return null;

            RoadGraphNode best = null;
            float bestScore = float.PositiveInfinity;
            float maxDistanceSq = maxDistance * maxDistance;

            void ConsiderBucket(List<RoadGraphNode> bucket)
            {
                if (bucket == null) return;
                for (int i = 0; i < bucket.Count; i++)
                {
                    RoadGraphNode node = bucket[i];
                    if (requireIncoming ? node.incoming.Count == 0 : node.outgoing.Count == 0)
                        continue;

                    float distanceSq = (node.position - worldPos).sqrMagnitude;
                    if (distanceSq > maxDistanceSq) continue;

                    // Prefer the player's/current road level, but allow another layer
                    // only when it is genuinely closer within the requested snap radius.
                    float score = distanceSq + (node.layer == preferredLayer ? 0f : 16f);
                    if (score < bestScore)
                    {
                        bestScore = score;
                        best = node;
                    }
                }
            }

            if (float.IsPositiveInfinity(maxDistance))
            {
                for (int i = 0; i < Nodes.Count; i++)
                {
                    RoadGraphNode node = Nodes[i];
                    if (requireIncoming ? node.incoming.Count == 0 : node.outgoing.Count == 0)
                        continue;
                    float distanceSq = (node.position - worldPos).sqrMagnitude;
                    float score = distanceSq + (node.layer == preferredLayer ? 0f : 16f);
                    if (score < bestScore)
                    {
                        bestScore = score;
                        best = node;
                    }
                }
                return best;
            }

            int minCellX = Mathf.FloorToInt((worldPos.x - maxDistance) / CellSize);
            int maxCellX = Mathf.FloorToInt((worldPos.x + maxDistance) / CellSize);
            int minCellZ = Mathf.FloorToInt((worldPos.z - maxDistance) / CellSize);
            int maxCellZ = Mathf.FloorToInt((worldPos.z + maxDistance) / CellSize);

            // A very large radius is cheaper as a direct node scan than a huge empty
            // cell-by-layer loop. Normal gameplay snaps (20 Unity units) inspect a few cells.
            long cellCount = (long)(maxCellX - minCellX + 1) * (maxCellZ - minCellZ + 1);
            if (cellCount > Math.Max(1, Nodes.Count * 2L))
            {
                for (int i = 0; i < Nodes.Count; i++)
                {
                    RoadGraphNode node = Nodes[i];
                    if (requireIncoming ? node.incoming.Count == 0 : node.outgoing.Count == 0)
                        continue;
                    float distanceSq = (node.position - worldPos).sqrMagnitude;
                    if (distanceSq > maxDistanceSq) continue;
                    float score = distanceSq + (node.layer == preferredLayer ? 0f : 16f);
                    if (score < bestScore)
                    {
                        bestScore = score;
                        best = node;
                    }
                }
                return best;
            }

            foreach (int layer in _layers)
            {
                for (int x = minCellX; x <= maxCellX; x++)
                {
                    for (int z = minCellZ; z <= maxCellZ; z++)
                    {
                        _grid.TryGetValue(new Vector3Int(x, layer, z), out List<RoadGraphNode> bucket);
                        ConsiderBucket(bucket);
                    }
                }
            }
            return best;
        }

        private struct OpenEntry
        {
            public int nodeId;
            public float g;
            public float f;

            public OpenEntry(int nodeId, float g, float f)
            {
                this.nodeId = nodeId;
                this.g = g;
                this.f = f;
            }
        }

        private sealed class MinHeap
        {
            private readonly List<OpenEntry> _items = new List<OpenEntry>();

            public int Count => _items.Count;

            public void Push(OpenEntry item)
            {
                int index = _items.Count;
                _items.Add(item);
                while (index > 0)
                {
                    int parent = (index - 1) >> 1;
                    if (_items[parent].f <= item.f) break;
                    _items[index] = _items[parent];
                    index = parent;
                }
                _items[index] = item;
            }

            public OpenEntry Pop()
            {
                OpenEntry root = _items[0];
                OpenEntry last = _items[_items.Count - 1];
                _items.RemoveAt(_items.Count - 1);
                if (_items.Count == 0) return root;

                int index = 0;
                while (true)
                {
                    int left = index * 2 + 1;
                    if (left >= _items.Count) break;
                    int right = left + 1;
                    int child = right < _items.Count && _items[right].f < _items[left].f
                        ? right
                        : left;
                    if (_items[child].f >= last.f) break;
                    _items[index] = _items[child];
                    index = child;
                }
                _items[index] = last;
                return root;
            }
        }

        public List<RoadGraphEdge> FindPathAStar(
            RoadGraphNode start,
            RoadGraphNode goal,
            int maxIterations = 500000)
        {
            var result = new List<RoadGraphEdge>();
            if (start == null || goal == null || start.id == goal.id) return result;

            var gScore = new Dictionary<int, float> { [start.id] = 0f };
            var cameFrom = new Dictionary<int, RoadGraphEdge>();
            var closed = new HashSet<int>();
            var open = new MinHeap();

            float initialH = Vector3.Distance(start.position, goal.position) * MinimumTravelCostPerWorldUnit;
            open.Push(new OpenEntry(start.id, 0f, initialH));

            int iterations = 0;
            while (open.Count > 0 && iterations++ < maxIterations)
            {
                OpenEntry entry = open.Pop();
                int currentId = entry.nodeId;

                if (closed.Contains(currentId)) continue;
                if (!gScore.TryGetValue(currentId, out float currentG) || entry.g > currentG + 0.0001f)
                    continue;

                if (currentId == goal.id)
                {
                    int walk = goal.id;
                    while (cameFrom.TryGetValue(walk, out var edge))
                    {
                        result.Add(edge);
                        walk = edge.from.id;
                    }
                    result.Reverse();
                    return result;
                }

                closed.Add(currentId);
                var current = Nodes[currentId];

                foreach (var edge in current.outgoing)
                {
                    int nextId = edge.to.id;
                    if (closed.Contains(nextId)) continue;

                    // Existing speed model: edge cost = seconds * 12.
                    float tentativeG = currentG +
                        edge.length / Mathf.Max(5f, edge.speedLimitMs) * 12f;

                    if (!gScore.TryGetValue(nextId, out float oldG) || tentativeG < oldG)
                    {
                        cameFrom[nextId] = edge;
                        gScore[nextId] = tentativeG;
                        float h = Vector3.Distance(edge.to.position, goal.position) *
                                  MinimumTravelCostPerWorldUnit;
                        open.Push(new OpenEntry(nextId, tentativeG, tentativeG + h));
                    }
                }
            }

            return result;
        }
    }
}
