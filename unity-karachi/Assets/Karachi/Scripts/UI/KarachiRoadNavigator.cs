using System.Collections;
using System.Collections.Generic;
using Karachi.GeoOsm;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>
    /// Loads only the OSM road arrays into a city-scale road graph, then connects
    /// full-map destination clicks to A* and the map's route overlay.
    /// Attach this to an active scene object and assign the world-map controller/player.
    /// </summary>
    public sealed class KarachiRoadNavigator : MonoBehaviour
    {
        [Header("References")]
        public KarachiWorldMapController mapController;
        public Transform playerTransform;
        public Text statusText;

        [Header("Graph Build")]
        [Min(1)] public int sectorsPerFrame = 2;
        public bool buildOnStart = true;

        [Header("Route")]
        [Tooltip("Maximum distance in Unity units from player/click to a routable road node. One Unity unit represents 5 real metres.")]
        [Min(1f)] public float maxRoadSnapDistance = 20f;
        [Min(1000)] public int maxAStarIterations = 500000;

        private RoadGraph _roadGraph;
        private Coroutine _buildRoutine;
        private bool _graphReady;
        private bool _hasPendingDestination;
        private Vector3 _pendingDestination;
        private bool _isBuilding;

        public bool IsReady => _graphReady;
        public bool IsBuilding => _isBuilding;
        public int LoadedSectors { get; private set; }
        public int TotalSectors { get; private set; }
        public int RoadNodeCount => _roadGraph?.Nodes.Count ?? 0;
        public int RoadEdgeCount => _roadGraph?.Edges.Count ?? 0;

        private void OnEnable()
        {
            if (mapController != null)
                mapController.onDestinationSelected.AddListener(OnDestinationSelected);

            if (buildOnStart && !_graphReady && !_isBuilding)
                BeginBuild();
        }

        private void OnDisable()
        {
            if (mapController != null)
                mapController.onDestinationSelected.RemoveListener(OnDestinationSelected);

            if (_buildRoutine != null)
            {
                StopCoroutine(_buildRoutine);
                _buildRoutine = null;
                _isBuilding = false;
            }
        }

        public void BeginBuild()
        {
            if (_isBuilding || _graphReady) return;
            _buildRoutine = StartCoroutine(BuildRoadGraphRoutine());
        }

        public void Rebuild()
        {
            if (_buildRoutine != null)
            {
                StopCoroutine(_buildRoutine);
                _buildRoutine = null;
            }
            _graphReady = false;
            _isBuilding = false;
            _hasPendingDestination = false;
            if (mapController != null) mapController.ClearRoute();
            BeginBuild();
        }

        private IEnumerator BuildRoadGraphRoutine()
        {
            _isBuilding = true;
            _graphReady = false;
            LoadedSectors = 0;

            SetStatus("Loading Karachi road network...");
            OsmManifest manifest = GeoJsonLoader.LoadManifest();
            if (manifest == null || manifest.sectors == null || manifest.sectors.Count == 0)
            {
                _isBuilding = false;
                SetStatus("Road network manifest is missing.");
                yield break;
            }

            TotalSectors = manifest.sectors.Count;
            _roadGraph = new RoadGraph();
            int batchSize = Mathf.Max(1, sectorsPerFrame);

            for (int i = 0; i < manifest.sectors.Count; i++)
            {
                OsmManifestSectorEntry entry = manifest.sectors[i];
                List<OsmRoad> roads = GeoJsonLoader.LoadRoads(entry);
                _roadGraph.AddOsmRoads(roads);
                LoadedSectors++;

                if (LoadedSectors % 20 == 0 || LoadedSectors == TotalSectors)
                {
                    SetStatus($"Loading road network: {LoadedSectors:N0}/{TotalSectors:N0} sectors");
                }

                if ((i + 1) % batchSize == 0)
                    yield return null;
            }

            _isBuilding = false;
            _graphReady = _roadGraph.Nodes.Count > 1 && _roadGraph.Edges.Count > 0;
            _buildRoutine = null;

            if (!_graphReady)
            {
                SetStatus("No routable OSM roads were found.");
                yield break;
            }

            SetStatus($"Karachi navigation ready · {_roadGraph.Nodes.Count:N0} road nodes");
            if (_hasPendingDestination)
            {
                Vector3 destination = _pendingDestination;
                _hasPendingDestination = false;
                CalculateRoute(destination);
            }
        }

        private void OnDestinationSelected(Vector3 destination)
        {
            if (playerTransform == null)
            {
                SetStatus("Assign the player Transform to the road navigator.");
                return;
            }

            if (!_graphReady)
            {
                _pendingDestination = destination;
                _hasPendingDestination = true;
                if (!_isBuilding)
                    BeginBuild();
                SetStatus("Destination selected · loading road network...");
                return;
            }

            CalculateRoute(destination);
        }

        public void CalculateRoute(Vector3 destination)
        {
            if (!_graphReady || _roadGraph == null)
            {
                SetStatus("Road network is not ready yet.");
                return;
            }
            if (playerTransform == null)
            {
                SetStatus("Assign the player Transform to the road navigator.");
                return;
            }

            RoadGraphNode start = _roadGraph.FindNearestNode(
                playerTransform.position,
                maxRoadSnapDistance,
                0);
            RoadGraphNode goal = _roadGraph.FindNearestNode(
                destination,
                maxRoadSnapDistance,
                0,
                true);

            if (start == null)
            {
                if (mapController != null) mapController.ClearRoute();
                SetStatus("No nearby road found at the player's position.");
                return;
            }
            if (goal == null)
            {
                if (mapController != null) mapController.ClearRoute();
                SetStatus("No nearby road found at the selected destination.");
                return;
            }

            if (start.id == goal.id)
            {
                if (mapController != null)
                    mapController.SetRoute(new[] { playerTransform.position, destination });
                SetStatus("Destination is on the same road segment.");
                return;
            }

            SetStatus("Finding route...");
            List<RoadGraphEdge> path = _roadGraph.FindPathAStar(
                start,
                goal,
                maxAStarIterations);

            if (path == null || path.Count == 0)
            {
                if (mapController != null) mapController.ClearRoute();
                SetStatus("No connected road route found between these locations.");
                return;
            }

            var routePoints = new List<Vector3>(path.Count + 1);
            routePoints.Add(path[0].from.position);
            for (int i = 0; i < path.Count; i++)
                routePoints.Add(path[i].to.position);

            if (mapController != null)
                mapController.SetRoute(routePoints);

            float routeLength = 0f;
            for (int i = 0; i < path.Count; i++)
                routeLength += path[i].length;

            // WorldGeoScale=0.20: one Unity unit represents five real metres.
            float distanceKm = routeLength * 5f / 1000f;
            SetStatus($"Route found · {distanceKm:0.0} km · {path.Count:N0} road segments");
        }

        public void ClearRoute()
        {
            if (mapController != null)
            {
                mapController.ClearDestination();
                mapController.ClearRoute();
            }
            SetStatus(_graphReady ? "Karachi navigation ready." : "Road network not loaded.");
        }

        private void SetStatus(string message)
        {
            if (statusText != null)
                statusText.text = message;
        }
    }
}
