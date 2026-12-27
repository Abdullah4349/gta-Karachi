using System.Collections;
using System.Collections.Generic;
using System.IO;
using Karachi.Core;
using Karachi.GeoOsm;
using Karachi.WorldStreaming;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.Networking;

namespace Karachi.AI
{
    /// <summary>
    /// Physics-synchronized ambient road follower. Traffic bodies are kinematic rigidbodies:
    /// their motion is stepped by PhysX and their colliders can block/interact with dynamic vehicles.
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    public sealed class TrafficAgent : MonoBehaviour
    {
        public DriverPersonality personality = DriverPersonality.Normal;
        public LayerMask obstacleMask;
        public float desiredSpeed = 12f;
        public float stopDistance = 7.5f;
        public float acceleration = 6f;
        public float braking = 14f;
        public float turnSpeedDeg = 130f;
        public float obstacleRadius = 0.85f;

        private Rigidbody _body;
        private TrafficWheelAnimator _wheelAnimator;
        private RoadGraphEdge _currentEdge;
        private int _laneIndex;
        private float _speed;
        private Vector3 _waypoint;
        private float _followingTimeSeconds = 0.85f;
        private float _minimumFollowingGap = 3.2f;
        private float _lookAheadSpeedFactor = 0.55f;
        private float _straightRouteBias = 0.72f;
        private float _laneChangeCooldown;
        private float _laneChangeCooldownSeconds = 6f;
        private float _overtakeSpeedMultiplier = 1.08f;
        private readonly RaycastHit[] _obstacleHits = new RaycastHit[16];

        private void Awake()
        {
            _body = GetComponent<Rigidbody>();
            _wheelAnimator = GetComponent<TrafficWheelAnimator>();
            _body.isKinematic = true;
            _body.interpolation = RigidbodyInterpolation.Interpolate;
            _body.collisionDetectionMode = CollisionDetectionMode.ContinuousSpeculative;
        }

        public void Configure(CityLifeProfileSO profile)
        {
            if (profile == null) return;
            stopDistance = profile.trafficStopDistance;
            acceleration = profile.trafficAcceleration;
            braking = profile.trafficBraking;
            turnSpeedDeg = profile.trafficTurnRate;
            obstacleRadius = profile.trafficObstacleRadius;
            _followingTimeSeconds = profile.trafficFollowingTimeSeconds;
            _minimumFollowingGap = profile.trafficMinimumFollowingGap;
            _lookAheadSpeedFactor = profile.trafficLookAheadSpeedFactor;
            _straightRouteBias = profile.trafficStraightRouteBias;
            _laneChangeCooldownSeconds = profile.trafficLaneChangeCooldownSeconds;
            _overtakeSpeedMultiplier = profile.trafficOvertakeSpeedMultiplier;
        }

        public void AssignEdge(RoadGraphEdge edge, int laneIndex = 0, bool snapToStart = false)
        {
            _currentEdge = edge;
            _laneIndex = _currentEdge != null && _currentEdge.oneway && _currentEdge.lanes > 1
                ? Mathf.Clamp(laneIndex, 0, _currentEdge.lanes - 1)
                : 0;
            if (_currentEdge == null) return;

            Vector3 laneOffset = _currentEdge.GetLeftLaneOffset(_laneIndex);
            _waypoint = _currentEdge.to.position + laneOffset;
            if (snapToStart)
            {
                Vector3 spawn = _currentEdge.from.position + laneOffset + Vector3.up * 0.22f;
                Quaternion rotation = Quaternion.LookRotation(_currentEdge.Direction, Vector3.up);
                transform.SetPositionAndRotation(spawn, rotation);
                if (_body != null)
                {
                    _body.position = spawn;
                    _body.rotation = rotation;
                }
                _speed = 0f;
            }
        }

        private void FixedUpdate()
        {
            if (!GameStateService.IsGameplayActive || _currentEdge == null || _body == null)
                return;

            int mask = obstacleMask.value != 0
                ? obstacleMask.value
                : LayerMask.GetMask("Buildings", "Vehicles", "Traffic", "Props", "NPC");
            if (mask == 0) mask = Physics.DefaultRaycastLayers;
            Vector3 castOrigin = _body.position + Vector3.up * 0.9f;
            float lookAhead = Mathf.Max(stopDistance, stopDistance + _speed * _lookAheadSpeedFactor);
            int hitCount = Physics.SphereCastNonAlloc(
                castOrigin,
                obstacleRadius,
                transform.forward,
                _obstacleHits,
                lookAhead,
                mask,
                QueryTriggerInteraction.Ignore);

            float nearestObstacle = lookAhead;
            for (int i = 0; i < hitCount; i++)
            {
                Collider hitCollider = _obstacleHits[i].collider;
                if (hitCollider == null) continue;
                Transform hitTransform = hitCollider.transform;
                if (hitTransform == transform || hitTransform.IsChildOf(transform)) continue;
                if (_obstacleHits[i].distance < nearestObstacle)
                    nearestObstacle = _obstacleHits[i].distance;
            }

            _laneChangeCooldown = Mathf.Max(0f, _laneChangeCooldown - Time.fixedDeltaTime);
            float preliminaryGap = Mathf.Max(_minimumFollowingGap, _speed * _followingTimeSeconds);
            bool blockedAhead = nearestObstacle < preliminaryGap * 1.65f;
            if (_currentEdge.oneway && _currentEdge.lanes > 1)
            {
                if (blockedAhead && _laneIndex == 0 && _laneChangeCooldown <= 0f)
                {
                    Vector3 laneDelta = _currentEdge.GetLeftLaneOffset(1) -
                                        _currentEdge.GetLeftLaneOffset(0);
                    Vector3 passingOrigin = castOrigin + laneDelta;
                    int passingHits = Physics.SphereCastNonAlloc(
                        passingOrigin, obstacleRadius, transform.forward, _obstacleHits,
                        lookAhead, mask, QueryTriggerInteraction.Ignore);
                    bool passingLaneClear = true;
                    for (int i = 0; i < passingHits; i++)
                    {
                        Collider candidate = _obstacleHits[i].collider;
                        if (candidate == null || candidate.transform == transform ||
                            candidate.transform.IsChildOf(transform)) continue;
                        passingLaneClear = false;
                        break;
                    }
                    if (passingLaneClear)
                    {
                        _laneIndex = 1;
                        _waypoint = _currentEdge.to.position + _currentEdge.GetLeftLaneOffset(_laneIndex);
                        _laneChangeCooldown = _laneChangeCooldownSeconds;
                    }
                }
                else if (!blockedAhead && _laneIndex > 0 && _laneChangeCooldown <= 0f &&
                         nearestObstacle > preliminaryGap * 2.2f)
                {
                    _laneIndex = 0;
                    _waypoint = _currentEdge.to.position + _currentEdge.GetLeftLaneOffset(0);
                    _laneChangeCooldown = _laneChangeCooldownSeconds;
                }
            }

            float desiredRoadSpeed = Mathf.Min(
                desiredSpeed * (_laneIndex > 0 ? _overtakeSpeedMultiplier : 1f),
                _currentEdge.speedLimitMs) * CityLifeSchedule.GetDriverSpeedMult(personality);
            float safeGap = Mathf.Max(_minimumFollowingGap, _speed * _followingTimeSeconds);
            float clearance = Mathf.Clamp01((nearestObstacle - safeGap) /
                                             Mathf.Max(0.5f, lookAhead - safeGap));
            float targetSpeed = desiredRoadSpeed * clearance;
            float response = targetSpeed < _speed ? braking : acceleration;
            _speed = Mathf.MoveTowards(_speed, targetSpeed, response * Time.fixedDeltaTime);

            Vector3 toWaypoint = _waypoint - _body.position;
            toWaypoint.y = 0f;
            if (toWaypoint.magnitude < 3.2f)
            {
                AssignNextEdge();
                return;
            }

            Quaternion desiredRotation = Quaternion.LookRotation(toWaypoint.normalized, Vector3.up);
            Quaternion nextRotation = Quaternion.RotateTowards(
                _body.rotation, desiredRotation, turnSpeedDeg * Time.fixedDeltaTime);
            _body.MoveRotation(nextRotation);
            _body.MovePosition(_body.position + (nextRotation * Vector3.forward) *
                (_speed * Time.fixedDeltaTime));
            if (_wheelAnimator != null)
                _wheelAnimator.Advance(_speed, Time.fixedDeltaTime);
        }

        private void AssignNextEdge()
        {
            if (_currentEdge == null) return;
            List<RoadGraphEdge> next = _currentEdge.to.outgoing;
            if (next == null || next.Count == 0)
            {
                _currentEdge = null;
                _speed = 0f;
                return;
            }

            RoadGraphEdge selected = null;
            float totalWeight = 0f;
            Vector3 incomingDirection = _currentEdge.Direction;
            for (int i = 0; i < next.Count; i++)
            {
                RoadGraphEdge candidate = next[i];
                if (candidate == null || candidate.to.id == _currentEdge.from.id) continue;
                float straightness = Mathf.Clamp01((Vector3.Dot(incomingDirection, candidate.Direction) + 1f) * 0.5f);
                totalWeight += 0.25f + straightness * straightness *
                               Mathf.Lerp(0.5f, 3.5f, _straightRouteBias);
            }

            if (totalWeight <= 0f)
            {
                for (int i = 0; i < next.Count; i++)
                    if (next[i] != null) { selected = next[i]; break; }
            }
            else
            {
                float choice = Random.value * totalWeight;
                for (int i = 0; i < next.Count; i++)
                {
                    RoadGraphEdge candidate = next[i];
                    if (candidate == null || candidate.to.id == _currentEdge.from.id) continue;
                    float straightness = Mathf.Clamp01((Vector3.Dot(incomingDirection, candidate.Direction) + 1f) * 0.5f);
                    choice -= 0.25f + straightness * straightness *
                              Mathf.Lerp(0.5f, 3.5f, _straightRouteBias);
                    if (choice <= 0f) { selected = candidate; break; }
                }
            }

            if (selected == null) _currentEdge = null;
            else AssignEdge(selected, _laneIndex);
        }
    }

    /// <summary>
    /// Bounded local-road traffic pool. It loads road arrays only for sectors near the player,
    /// never parses all building/POI arrays or constructs a citywide graph at startup.
    /// </summary>
    public sealed class TrafficManager : MonoBehaviour
    {
        public Transform playerTransform;
        public WorldStreamer worldStreamer;
        public KarachiSkyController skyController;
        public CityLifeProfileSO profile;
        public List<GameObject> trafficPrefabs = new List<GameObject>();
        [Min(0)] public int maxVehicles = 24;

        public RoadGraph RoadGraph { get; private set; } = new RoadGraph();
        private readonly List<TrafficAgent> _pool = new List<TrafficAgent>();
        private readonly List<RoadGraphEdge> _spawnCandidates = new List<RoadGraphEdge>();
        private Vector2Int _lastGraphCenter = new Vector2Int(int.MinValue, int.MinValue);
        private float _densityTimer;
        private float _poolMaintenanceTimer;
        private bool _warnedMissingManifest;
        private Coroutine _graphLoadRoutine;

        public int ActiveCount
        {
            get
            {
                int count = 0;
                for (int i = 0; i < _pool.Count; i++)
                    if (_pool[i] != null && _pool[i].gameObject.activeInHierarchy) count++;
                return count;
            }
        }

        public void Configure(WorldStreamer streamer, Transform player, KarachiSkyController sky)
        {
            worldStreamer = streamer;
            playerTransform = player;
            skyController = sky;
            _lastGraphCenter = new Vector2Int(int.MinValue, int.MinValue);
            if (GameStateService.IsGameplayActive && trafficPrefabs != null && trafficPrefabs.Count > 0)
                RebuildLocalRoadGraph();
        }

        public void BuildGraphFromOsm(IEnumerable<OsmSectorFile> sectors)
        {
            RoadGraph.Clear();
            if (sectors == null) return;
            foreach (OsmSectorFile sector in sectors)
                if (sector != null && sector.roads != null)
                    RoadGraph.AddOsmRoads(sector.roads);
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive ||
                playerTransform == null || trafficPrefabs == null || trafficPrefabs.Count == 0)
                return;

            Vector2Int center = GeoProjection.WorldToSector(playerTransform.position);
            if (center != _lastGraphCenter)
                RebuildLocalRoadGraph();

            _poolMaintenanceTimer -= Time.deltaTime;
            if (_poolMaintenanceTimer <= 0f)
            {
                _poolMaintenanceTimer = 3f;
                MaintainPoolDistance();
            }

            _densityTimer -= Time.deltaTime;
            if (_densityTimer <= 0f)
            {
                _densityTimer = profile != null ? profile.densityRefreshSeconds : 12f;
                float time = skyController != null ? skyController.timeOfDay : 12f;
                bool raining = skyController != null && skyController.IsRaining;
                RefreshDensity(time, raining);
            }
        }

        private void RebuildLocalRoadGraph()
        {
            if (playerTransform == null) return;
            Vector2Int center = GeoProjection.WorldToSector(playerTransform.position);
            _lastGraphCenter = center;
            RoadGraph.Clear();

            if (_graphLoadRoutine != null)
            {
                StopCoroutine(_graphLoadRoutine);
                _graphLoadRoutine = null;
            }

            if (Application.isEditor)
            {
                BuildEditorRoadGraph(center);
                CompleteGraphRebuild();
                return;
            }

            _graphLoadRoutine = StartCoroutine(LoadStreamingRoadGraph(center));
        }

        private void BuildEditorRoadGraph(Vector2Int center)
        {
            OsmManifest manifest = GeoJsonLoader.LoadManifest();
            if (manifest == null || manifest.sectors == null)
            {
                WarnMissingManifest();
                return;
            }

            int radius = profile != null ? profile.trafficRoadSectorRadius : 1;
            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                OsmManifestSectorEntry entry = manifest.sectors[i];
                if (!IsInSectorWindow(entry, center, radius)) continue;
                RoadGraph.AddOsmRoads(GeoJsonLoader.LoadRoads(entry));
            }
        }

        private IEnumerator LoadStreamingRoadGraph(Vector2Int center)
        {
            int radius = profile != null ? profile.trafficRoadSectorRadius : 1;
            string manifestUrl = BuildStreamingUrl("manifest.json");
            using (UnityWebRequest request = UnityWebRequest.Get(manifestUrl))
            {
                yield return request.SendWebRequest();
                if (request.result != UnityWebRequest.Result.Success)
                {
                    Debug.LogWarning("[TrafficManager] Runtime OSM manifest could not be read from StreamingAssets: " + request.error, this);
                    WarnMissingManifest();
                    _graphLoadRoutine = null;
                    yield break;
                }

                OsmManifest manifest = JsonUtility.FromJson<OsmManifest>(request.downloadHandler.text);
                if (manifest == null || manifest.sectors == null)
                {
                    Debug.LogWarning("[TrafficManager] Runtime OSM manifest is invalid.", this);
                    _graphLoadRoutine = null;
                    yield break;
                }

                for (int i = 0; i < manifest.sectors.Count; i++)
                {
                    OsmManifestSectorEntry entry = manifest.sectors[i];
                    if (!IsInSectorWindow(entry, center, radius)) continue;

                    string sectorUrl = BuildStreamingUrl("sectors/" + entry.sx + "_" + entry.sz + ".json");
                    using (UnityWebRequest sectorRequest = UnityWebRequest.Get(sectorUrl))
                    {
                        yield return sectorRequest.SendWebRequest();
                        if (sectorRequest.result != UnityWebRequest.Result.Success)
                        {
                            Debug.LogWarning("[TrafficManager] Runtime road sector unavailable (" +
                                entry.sx + "_" + entry.sz + "): " + sectorRequest.error, this);
                            continue;
                        }

                        OsmRoadSectorData roadData =
                            JsonUtility.FromJson<OsmRoadSectorData>(sectorRequest.downloadHandler.text);
                        if (roadData != null && roadData.roads != null)
                            RoadGraph.AddOsmRoads(roadData.roads);
                    }

                    // Spread JSON deserialization across frames to avoid one long sector-crossing hitch.
                    yield return null;
                }
            }

            _graphLoadRoutine = null;
            CompleteGraphRebuild();
        }

        private static string BuildStreamingUrl(string relativePath)
        {
            string root = Application.streamingAssetsPath;
            if (!root.Contains("://"))
                root = new System.Uri(Path.GetFullPath(root)).AbsoluteUri;
            return root.TrimEnd('/') + "/KarachiRoads/" + relativePath;
        }

        private static bool IsInSectorWindow(OsmManifestSectorEntry entry, Vector2Int center, int radius)
        {
            if (entry == null) return false;
            int unityZ = -entry.sz;
            return Mathf.Abs(entry.sx - center.x) <= radius &&
                Mathf.Abs(unityZ - center.y) <= radius;
        }

        private void CompleteGraphRebuild()
        {
            if (RoadGraph.Edges.Count == 0)
                Debug.LogWarning("[TrafficManager] No drivable OSM road edges were found in the local sector window.", this);
            SpawnPoolIfNeeded();
            ReassignPoolToGraph();
            float time = skyController != null ? skyController.timeOfDay : 12f;
            bool raining = skyController != null && skyController.IsRaining;
            RefreshDensity(time, raining);
        }

        private void WarnMissingManifest()
        {
            if (_warnedMissingManifest) return;
            Debug.LogWarning("[TrafficManager] OSM runtime road data is unavailable; ambient traffic remains disabled.", this);
            _warnedMissingManifest = true;
        }

        private void OnDestroy()
        {
            if (_graphLoadRoutine != null)
            {
                StopCoroutine(_graphLoadRoutine);
                _graphLoadRoutine = null;
            }
        }

        public void RefreshDensity(float timeOfDay, bool isRaining)
        {
            if (_pool.Count == 0) SpawnPoolIfNeeded();
            CityLifeState life = CityLifeSchedule.Evaluate(timeOfDay, isRaining);
            int target = Mathf.RoundToInt(_pool.Count * life.trafficDensityFactor);
            target = Mathf.Clamp(target, 0, _pool.Count);
            for (int i = 0; i < _pool.Count; i++)
                if (_pool[i] != null)
                    _pool[i].gameObject.SetActive(i < target);
        }

        public void SpawnPoolIfNeeded()
        {
            if (playerTransform == null || trafficPrefabs == null || trafficPrefabs.Count == 0 ||
                RoadGraph.Edges.Count == 0)
                return;

            int budget = profile != null ? profile.GetTrafficBudget() : maxVehicles;
            budget = Mathf.Max(0, Mathf.Min(budget, maxVehicles));
            while (_pool.Count < budget)
            {
                GameObject prefab = trafficPrefabs[Random.Range(0, trafficPrefabs.Count)];
                if (prefab == null) break;
                RoadGraphEdge edge = PickSpawnEdge();
                if (edge == null) break;

                Vector3 spawn = edge.from.position + edge.GetLeftLaneOffset(0) + Vector3.up * 0.22f;
                Quaternion rotation = Quaternion.LookRotation(edge.Direction, Vector3.up);
                GameObject instance = Instantiate(prefab, spawn, rotation, transform);
                TrafficAgent agent = instance.GetComponent<TrafficAgent>();
                if (agent == null) agent = instance.AddComponent<TrafficAgent>();
                agent.Configure(profile);
                agent.personality = (DriverPersonality)(_pool.Count % 3);
                agent.AssignEdge(edge, 0, true);
                _pool.Add(agent);
            }
        }

        private void ReassignPoolToGraph()
        {
            if (_pool.Count == 0) return;
            for (int i = 0; i < _pool.Count; i++)
            {
                TrafficAgent agent = _pool[i];
                if (agent == null) continue;
                RoadGraphEdge edge = PickSpawnEdge();
                if (edge == null)
                {
                    agent.gameObject.SetActive(false);
                    continue;
                }
                agent.AssignEdge(edge, 0, true);
            }
        }

        private void MaintainPoolDistance()
        {
            if (playerTransform == null || _pool.Count == 0) return;
            float despawnRadius = profile != null ? profile.trafficDespawnRadius : 240f;
            float despawnRadiusSq = despawnRadius * despawnRadius;
            for (int i = 0; i < _pool.Count; i++)
            {
                TrafficAgent agent = _pool[i];
                if (agent == null || !agent.gameObject.activeInHierarchy) continue;
                if ((agent.transform.position - playerTransform.position).sqrMagnitude <= despawnRadiusSq)
                    continue;

                RoadGraphEdge edge = PickSpawnEdge();
                if (edge == null) agent.gameObject.SetActive(false);
                else agent.AssignEdge(edge, 0, true);
            }
        }

        private RoadGraphEdge PickSpawnEdge()
        {
            _spawnCandidates.Clear();
            float maxDistance = profile != null ? profile.trafficSpawnRadius : 140f;
            float maxDistanceSq = maxDistance * maxDistance;
            for (int i = 0; i < RoadGraph.Edges.Count; i++)
            {
                RoadGraphEdge edge = RoadGraph.Edges[i];
                if (edge == null) continue;
                if ((edge.from.position - playerTransform.position).sqrMagnitude <= maxDistanceSq)
                    _spawnCandidates.Add(edge);
            }

            if (_spawnCandidates.Count == 0)
                return null;
            return _spawnCandidates[Random.Range(0, _spawnCandidates.Count)];
        }
    }

    /// <summary>NavMesh-backed ambient pedestrian with simple wander and threat response.</summary>
    [RequireComponent(typeof(NavMeshAgent))]
    public sealed class PedestrianAgent : MonoBehaviour
    {
        public NpcPersonality personality = NpcPersonality.Calm;
        public NpcAiState state = NpcAiState.Walking;
        public float wanderRadius = 35f;
        public float maxHp = 100f;
        public float hp = 100f;

        private NavMeshAgent _agent;
        private CityLifeProfileSO _profile;
        private Transform _playerThreat;
        private Vector3 _lastThreatPosition;
        private float _threatSampleTimer;
        private float _panicTimer;
        private float _repathTimer;

        private void Awake()
        {
            _agent = GetComponent<NavMeshAgent>();
        }

        public void Configure(CityLifeProfileSO profile, Transform playerThreat = null)
        {
            _profile = profile;
            _playerThreat = playerThreat;
            if (_playerThreat != null) _lastThreatPosition = _playerThreat.position;
            if (_agent == null) _agent = GetComponent<NavMeshAgent>();
            if (_profile != null)
            {
                wanderRadius = _profile.pedestrianWanderRadius;
                _agent.speed = _profile.pedestrianWalkSpeed;
                _agent.obstacleAvoidanceType = ObstacleAvoidanceType.MedQualityObstacleAvoidance;
                _agent.autoBraking = true;
            }
        }

        public void WarpTo(Vector3 position)
        {
            if (_agent == null) _agent = GetComponent<NavMeshAgent>();
            if (_agent != null && _agent.enabled)
                _agent.Warp(position);
            state = NpcAiState.Walking;
            hp = maxHp;
            _repathTimer = 0f;
        }

        public void SetPanic(Vector3 threatPos)
        {
            if (_agent == null || !_agent.isOnNavMesh) return;
            state = NpcAiState.Fleeing;
            _panicTimer = _profile != null ? _profile.pedestrianPanicSeconds : 5.5f;
            Vector3 away = (transform.position - threatPos).normalized;
            away.y = 0f;
            if (away.sqrMagnitude < 0.01f) away = -transform.forward;
            Vector3 destination = transform.position + away.normalized *
                (_profile != null ? _profile.pedestrianFleeDistance : 26f);
            if (NavMesh.SamplePosition(destination, out NavMeshHit hit, 12f, NavMesh.AllAreas))
            {
                _agent.speed = _profile != null ? _profile.pedestrianFleeSpeed : 4.4f;
                _agent.SetDestination(hit.position);
            }
        }

        public void ApplyDamage(float amount, Vector3 attackerPos)
        {
            hp = Mathf.Max(0f, hp - amount);
            if (hp <= 0f)
            {
                state = NpcAiState.Knockdown;
                if (_agent != null) _agent.isStopped = true;
                return;
            }

            if (personality == NpcPersonality.Tough || personality == NpcPersonality.Police)
                state = NpcAiState.Fighting;
            else
                SetPanic(attackerPos);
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
            if (!GameStateService.IsGameplayActive || state == NpcAiState.Knockdown ||
                _agent == null || !_agent.isOnNavMesh)
                return;

            if (_playerThreat != null)
            {
                _threatSampleTimer -= Time.deltaTime;
                if (_threatSampleTimer <= 0f)
                {
                    float sampleStep = _profile != null ? _profile.pedestrianThreatSampleSeconds : 0.35f;
                    _threatSampleTimer = Mathf.Max(0.1f, sampleStep);
                    Vector3 currentThreatPosition = _playerThreat.position;
                    Vector3 threatVelocity = (currentThreatPosition - _lastThreatPosition) /
                        Mathf.Max(0.1f, sampleStep);
                    _lastThreatPosition = currentThreatPosition;
                    Vector3 toThreat = currentThreatPosition - transform.position;
                    toThreat.y = 0f;
                    float radius = _profile != null ? _profile.pedestrianThreatRadius : 13f;
                    float approachSpeed = Vector3.Dot(threatVelocity, -toThreat.normalized);
                    if (toThreat.sqrMagnitude < radius * radius && approachSpeed > 2.8f &&
                        state == NpcAiState.Walking)
                        SetPanic(currentThreatPosition);
                }
            }

            if (state == NpcAiState.Fleeing)
            {
                _panicTimer -= Time.deltaTime;
                if (_panicTimer <= 0f)
                {
                    state = NpcAiState.Walking;
                    _repathTimer = 0f;
                }
            }

            _repathTimer -= Time.deltaTime;
            if (_repathTimer > 0f && _agent.remainingDistance > 1.5f) return;
            float min = _profile != null ? _profile.pedestrianRepathMinSeconds : 4f;
            float max = _profile != null ? _profile.pedestrianRepathMaxSeconds : 9f;
            _repathTimer = Random.Range(min, max);

            if (state == NpcAiState.Walking)
            {
                Vector3 randomOffset = Random.insideUnitSphere * wanderRadius;
                Vector3 destination = transform.position + randomOffset;
                if (NavMesh.SamplePosition(destination, out NavMeshHit hit, 10f, NavMesh.AllAreas))
                {
                    _agent.speed = _profile != null ? _profile.pedestrianWalkSpeed : 1.45f;
                    _agent.isStopped = false;
                    _agent.SetDestination(hit.position);
                }
            }
        }
    }

    /// <summary>Bounded pedestrian pool. It remains dormant when no valid NavMesh or character prefabs exist.</summary>
    public sealed class PedestrianManager : MonoBehaviour
    {
        public Transform playerTransform;
        public KarachiSkyController skyController;
        public CityLifeProfileSO profile;
        public List<GameObject> pedestrianPrefabs = new List<GameObject>();
        [Min(0)] public int maxPedestrians = 36;

        private readonly List<PedestrianAgent> _peds = new List<PedestrianAgent>();
        private float _densityTimer;
        private float _spawnRetryTimer;
        private bool _warnedNoNavMesh;
        private Coroutine _spawnRoutine;

        public int ActiveCount
        {
            get
            {
                int count = 0;
                for (int i = 0; i < _peds.Count; i++)
                    if (_peds[i] != null && _peds[i].gameObject.activeInHierarchy) count++;
                return count;
            }
        }

        public void Configure(Transform player, KarachiSkyController sky)
        {
            playerTransform = player;
            skyController = sky;
            _spawnRetryTimer = 0f;
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive ||
                playerTransform == null || pedestrianPrefabs == null || pedestrianPrefabs.Count == 0)
                return;

            _spawnRetryTimer -= Time.deltaTime;
            if (_spawnRetryTimer <= 0f && _peds.Count == 0)
            {
                _spawnRetryTimer = 10f;
                SpawnPoolIfNeeded();
            }

            _densityTimer -= Time.deltaTime;
            if (_densityTimer <= 0f)
            {
                _densityTimer = profile != null ? profile.densityRefreshSeconds : 12f;
                float time = skyController != null ? skyController.timeOfDay : 12f;
                bool raining = skyController != null && skyController.IsRaining;
                RefreshDensity(time, raining);
            }
        }

        public void SpawnPoolIfNeeded()
        {
            if (playerTransform == null || pedestrianPrefabs == null ||
                pedestrianPrefabs.Count == 0 || _spawnRoutine != null)
                return;
            _spawnRoutine = StartCoroutine(SpawnPoolIncrementally());
        }

        private IEnumerator SpawnPoolIncrementally()
        {
            int budget = profile != null ? profile.GetPedestrianBudget() : maxPedestrians;
            budget = Mathf.Max(0, Mathf.Min(budget, maxPedestrians));
            while (_peds.Count < budget)
            {
                if (!TryFindNavMeshSpawn(out Vector3 position))
                {
                    if (!_warnedNoNavMesh)
                    {
                        Debug.LogWarning("[PedestrianManager] No baked NavMesh was found near the player. Pedestrian pool remains dormant.", this);
                        _warnedNoNavMesh = true;
                    }
                    break;
                }

                GameObject prefab = pedestrianPrefabs[Random.Range(0, pedestrianPrefabs.Count)];
                if (prefab == null) break;
                GameObject instance = Instantiate(prefab, position, Quaternion.identity, transform);
                PedestrianAgent agent = instance.GetComponent<PedestrianAgent>();
                if (agent == null) agent = instance.AddComponent<PedestrianAgent>();
                agent.Configure(profile, playerTransform);
                agent.personality = (NpcPersonality)(_peds.Count % 4);
                _peds.Add(agent);
                instance.SetActive(false);

                // Spread prefab instantiation and NavMesh registration across frames.
                yield return null;
            }

            _spawnRoutine = null;
            float time = skyController != null ? skyController.timeOfDay : 12f;
            bool raining = skyController != null && skyController.IsRaining;
            RefreshDensity(time, raining);
        }

        private void OnDisable()
        {
            if (_spawnRoutine != null)
            {
                StopCoroutine(_spawnRoutine);
                _spawnRoutine = null;
            }
        }

        public void RefreshDensity(float timeOfDay, bool isRaining)
        {
            if (_peds.Count == 0) SpawnPoolIfNeeded();
            CityLifeState life = CityLifeSchedule.Evaluate(timeOfDay, isRaining);
            int target = Mathf.RoundToInt(_peds.Count * life.pedestrianDensityFactor);
            target = Mathf.Clamp(target, 0, _peds.Count);

            for (int i = 0; i < _peds.Count; i++)
            {
                PedestrianAgent agent = _peds[i];
                if (agent == null) continue;
                bool shouldBeActive = i < target;
                if (shouldBeActive && !agent.gameObject.activeSelf)
                {
                    agent.gameObject.SetActive(true);
                    if (TryFindNavMeshSpawn(out Vector3 position))
                        agent.WarpTo(position);
                    else
                        agent.gameObject.SetActive(false);
                }
                else if (!shouldBeActive && agent.gameObject.activeSelf)
                {
                    agent.gameObject.SetActive(false);
                }

                if (shouldBeActive && agent.gameObject.activeSelf &&
                    (agent.transform.position - playerTransform.position).sqrMagnitude >
                    Mathf.Pow(profile != null ? profile.pedestrianDespawnRadius : 110f, 2f))
                {
                    if (TryFindNavMeshSpawn(out Vector3 position))
                        agent.WarpTo(position);
                    else
                        agent.gameObject.SetActive(false);
                }
            }
        }

        private bool TryFindNavMeshSpawn(out Vector3 position)
        {
            position = Vector3.zero;
            float radius = profile != null ? profile.pedestrianSpawnRadius : 38f;
            for (int attempt = 0; attempt < 12; attempt++)
            {
                Vector2 offset = Random.insideUnitCircle * radius;
                Vector3 candidate = playerTransform.position + new Vector3(offset.x, 0f, offset.y);
                if (NavMesh.SamplePosition(candidate, out NavMeshHit hit, 10f, NavMesh.AllAreas))
                {
                    position = hit.position;
                    return true;
                }
            }
            return false;
        }
    }
}