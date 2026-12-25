using System.Collections.Generic;
using Karachi.Core;
using Karachi.GeoOsm;
using UnityEngine;
using UnityEngine.AI;

namespace Karachi.AI
{
    /// <summary>
    /// Follows a RoadGraph edge sequence on Pakistan left-hand lanes with obstacle spherecast braking.
    /// </summary>
    public sealed class TrafficAgent : MonoBehaviour
    {
        public DriverPersonality personality = DriverPersonality.Normal;
        public LayerMask obstacleMask;
        public float desiredSpeed = 12f;
        public float stopDistance = 7.5f;

        private RoadGraphEdge _currentEdge;
        private int _laneIndex;
        private float _speed;
        private Vector3 _waypoint;

        public void AssignEdge(RoadGraphEdge edge, int laneIndex = 0)
        {
            _currentEdge = edge;
            _laneIndex = laneIndex;
            if (_currentEdge != null)
            {
                _waypoint = _currentEdge.to.position + _currentEdge.GetLeftLaneOffset(_laneIndex);
            }
        }

        private void Update()
        {
            if (_currentEdge == null) return;

            bool blocked = Physics.SphereCast(transform.position + Vector3.up * 0.8f, 1.1f, transform.forward, out _, stopDistance, obstacleMask, QueryTriggerInteraction.Ignore);
            float targetSpeed = blocked ? 0f : Mathf.Min(desiredSpeed, _currentEdge.speedLimitMs) * CityLifeSchedule.GetDriverSpeedMult(personality);
            _speed = Mathf.MoveTowards(_speed, targetSpeed, (blocked ? 14f : 6f) * Time.deltaTime);

            Vector3 toWp = _waypoint - transform.position;
            toWp.y = 0f;
            if (toWp.magnitude < 3.2f)
            {
                var nextList = _currentEdge.to.outgoing;
                if (nextList.Count > 0)
                {
                    AssignEdge(nextList[Random.Range(0, nextList.Count)], _laneIndex);
                }
                return;
            }

            Quaternion look = Quaternion.LookRotation(toWp.normalized, Vector3.up);
            transform.rotation = Quaternion.RotateTowards(transform.rotation, look, 130f * Time.deltaTime);
            transform.position += transform.forward * (_speed * Time.deltaTime);
        }
    }

    /// <summary>
    /// Controls pooled ambient Karachi traffic scaled by rush-hour schedule.
    /// </summary>
    public sealed class TrafficManager : MonoBehaviour
    {
        public Transform playerTransform;
        public List<GameObject> trafficPrefabs = new List<GameObject>();
        public int maxVehicles = 24;
        public RoadGraph RoadGraph { get; private set; } = new RoadGraph();

        private readonly List<TrafficAgent> _pool = new List<TrafficAgent>();

        public int ActiveCount => _pool.Count;

        public void BuildGraphFromOsm(IEnumerable<OsmSectorFile> sectors)
        {
            RoadGraph.Clear();
            foreach (var s in sectors)
            {
                if (s?.roads != null) RoadGraph.AddOsmRoads(s.roads);
            }
        }

        public void RefreshDensity(float timeOfDay, bool isRaining)
        {
            var life = CityLifeSchedule.Evaluate(timeOfDay, isRaining);
            int target = Mathf.RoundToInt(maxVehicles * life.trafficDensityFactor);
            for (int i = 0; i < _pool.Count; i++)
            {
                if (_pool[i] != null) _pool[i].gameObject.SetActive(i < target);
            }
        }

        public void SpawnPoolIfNeeded()
        {
            if (_pool.Count > 0 || trafficPrefabs.Count == 0 || RoadGraph.Edges.Count == 0) return;
            for (int i = 0; i < maxVehicles; i++)
            {
                var prefab = trafficPrefabs[Random.Range(0, trafficPrefabs.Count)];
                if (prefab == null) continue;
                var edge = RoadGraph.Edges[Random.Range(0, RoadGraph.Edges.Count)];
                var go = Instantiate(prefab, edge.from.position + edge.GetLeftLaneOffset(0), Quaternion.identity, transform);
                var agent = go.GetComponent<TrafficAgent>() ?? go.AddComponent<TrafficAgent>();
                agent.personality = (DriverPersonality)(i % 3);
                agent.AssignEdge(edge, 0);
                _pool.Add(agent);
            }
        }
    }

    /// <summary>
    /// NavMesh-backed pedestrian with personality, wander/flee/witness states, and Urdu/English dialogue pool.
    /// </summary>
    [RequireComponent(typeof(NavMeshAgent))]
    public sealed class PedestrianAgent : MonoBehaviour
    {
        public NpcPersonality personality = NpcPersonality.Calm;
        public NpcAiState state = NpcAiState.Walking;
        public float wanderRadius = 35f;
        public float maxHp = 100f;
        public float hp = 100f;

        private NavMeshAgent _agent;
        private float _repathTimer;

        private void Awake()
        {
            _agent = GetComponent<NavMeshAgent>();
        }

        public void SetPanic(Vector3 threatPos)
        {
            state = NpcAiState.Fleeing;
            Vector3 away = (transform.position - threatPos).normalized;
            Vector3 dest = transform.position + away * 28f;
            if (NavMesh.SamplePosition(dest, out var hit, 12f, NavMesh.AllAreas))
            {
                _agent.speed = 4.6f;
                _agent.SetDestination(hit.position);
            }
        }

        public void ApplyDamage(float amount, Vector3 attackerPos)
        {
            hp = Mathf.Max(0f, hp - amount);
            if (hp <= 0f)
            {
                state = NpcAiState.Knockdown;
                _agent.isStopped = true;
                return;
            }
            if (personality == NpcPersonality.Tough || personality == NpcPersonality.Police)
            {
                state = NpcAiState.Fighting;
            }
            else
            {
                SetPanic(attackerPos);
            }
        }

        public string GetDialogueLine()
        {
            string mood = state == NpcAiState.Fleeing || state == NpcAiState.Scared ? "scared"
                : state == NpcAiState.Fighting ? "angry"
                : "normal";
            return NpcDialogueDatabase.PickLine(personality, mood);
        }

        private void Update()
        {
            if (state == NpcAiState.Knockdown || !_agent.isOnNavMesh) return;
            _repathTimer -= Time.deltaTime;
            if (_repathTimer > 0f && _agent.remainingDistance > 1.5f) return;
            _repathTimer = Random.Range(4f, 9f);

            if (state == NpcAiState.Walking)
            {
                Vector3 rand = transform.position + Random.insideUnitSphere * wanderRadius;
                if (NavMesh.SamplePosition(rand, out var hit, 10f, NavMesh.AllAreas))
                {
                    _agent.speed = 1.6f;
                    _agent.SetDestination(hit.position);
                }
            }
        }
    }

    public sealed class PedestrianManager : MonoBehaviour
    {
        public List<GameObject> pedestrianPrefabs = new List<GameObject>();
        public int maxPedestrians = 36;
        private readonly List<PedestrianAgent> _peds = new List<PedestrianAgent>();

        public int ActiveCount => _peds.Count;

        public void RefreshDensity(float timeOfDay, bool isRaining)
        {
            var life = CityLifeSchedule.Evaluate(timeOfDay, isRaining);
            int target = Mathf.RoundToInt(maxPedestrians * life.pedestrianDensityFactor);
            for (int i = 0; i < _peds.Count; i++)
            {
                if (_peds[i] != null) _peds[i].gameObject.SetActive(i < target);
            }
        }
    }
}
