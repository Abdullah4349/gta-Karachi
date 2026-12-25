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
            float baseOffset = oneway ? 0f : laneWidth * (0.5f + laneIndex);
            return left * baseOffset;
        }
    }

    /// <summary>
    /// Layer-segregated spatial road graph supporting Pakistan left-hand driving lanes and A* pathfinding.
    /// </summary>
    public sealed class RoadGraph
    {
        private const float CellSize = 40f;
        private const float SnapRadius = 4.5f;

        public readonly List<RoadGraphNode> Nodes = new List<RoadGraphNode>();
        public readonly List<RoadGraphEdge> Edges = new List<RoadGraphEdge>();
        private readonly Dictionary<Vector3Int, List<RoadGraphNode>> _grid = new Dictionary<Vector3Int, List<RoadGraphNode>>();

        public void Clear()
        {
            Nodes.Clear();
            Edges.Clear();
            _grid.Clear();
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
                        if (len > 0.5f)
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
            RoadGraphNode best = null;
            float bestDistSq = float.MaxValue;
            for (int i = 0; i < Nodes.Count; i++)
            {
                var n = Nodes[i];
                if (n.outgoing.Count == 0) continue;
                float layerPenalty = n.layer == preferredLayer ? 0f : 400f;
                float d2 = (n.position - worldPos).sqrMagnitude + layerPenalty;
                if (d2 < bestDistSq)
                {
                    bestDistSq = d2;
                    best = n;
                }
            }
            return best;
        }

        public List<RoadGraphEdge> FindPathAStar(RoadGraphNode start, RoadGraphNode goal, int maxIterations = 1200)
        {
            var result = new List<RoadGraphEdge>();
            if (start == null || goal == null || start.id == goal.id) return result;

            var gScore = new Dictionary<int, float> { [start.id] = 0f };
            var cameFrom = new Dictionary<int, RoadGraphEdge>();
            var open = new List<(int nodeId, float f)> { (start.id, Vector3.Distance(start.position, goal.position)) };
            var closed = new HashSet<int>();

            int iterations = 0;
            while (open.Count > 0 && iterations++ < maxIterations)
            {
                int bestIdx = 0;
                for (int i = 1; i < open.Count; i++)
                {
                    if (open[i].f < open[bestIdx].f) bestIdx = i;
                }
                int currentId = open[bestIdx].nodeId;
                open.RemoveAt(bestIdx);
                if (closed.Contains(currentId)) continue;
                closed.Add(currentId);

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

                var current = Nodes[currentId];
                float curG = gScore[currentId];
                foreach (var edge in current.outgoing)
                {
                    if (closed.Contains(edge.to.id)) continue;
                    float tentativeG = curG + edge.length / Mathf.Max(5f, edge.speedLimitMs) * 12f;
                    if (!gScore.TryGetValue(edge.to.id, out float oldG) || tentativeG < oldG)
                    {
                        cameFrom[edge.to.id] = edge;
                        gScore[edge.to.id] = tentativeG;
                        float h = Vector3.Distance(edge.to.position, goal.position);
                        open.Add((edge.to.id, tentativeG + h));
                    }
                }
            }
            return result;
        }
    }
}
