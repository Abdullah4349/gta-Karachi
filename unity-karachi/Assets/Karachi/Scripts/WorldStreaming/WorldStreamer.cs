using System;
using System.Collections;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;

namespace Karachi.WorldStreaming
{
    public enum SectorLoadTier { Unloaded, Far, Mid, Near }

    public sealed class SectorHandle
    {
        public Vector2Int sectorCoord;
        public string key;
        public SectorLoadTier tier = SectorLoadTier.Unloaded;
        public GameObject instance;
        public GameObject prefab;
        public LODGroup[] lodGroups;
        public GameObject detailProps;
        public GameObject buildingColliders;
        public Collider[] roadColliders;
    }

    /// <summary>
    /// 500 Unity-unit sector world streamer (approximately 2.5km real-world per sector at WorldGeoScale 0.20).
    /// Tracks player position, swaps Near/Mid/Far/Unloaded tiers,
    /// and notifies HUD/AI systems when district or neighborhood changes.
    /// Designed to accept baked sector prefabs from OsmSectorBakerWindow (or Addressables later).
    /// </summary>
    public sealed class WorldStreamer : MonoBehaviour
    {
        [Header("References")]
        public Transform playerTransform;
        public CityDatabaseSO cityDatabase;
        public Transform sectorsRoot;
        public WorldStreamingProfileSO streamingProfile;

        [Header("Streaming Radii (in 500 Unity-unit sectors; ~2.5km each)")]
        public int nearRadiusSectors = 1;
        public int midRadiusSectors = 2;
        public int farRadiusSectors = 3;
        [Min(1)] public int maxSectorChangesPerFrame = 3;
        [Min(0.05f)] public float sectorCheckIntervalSeconds = 0.25f;

        [Header("Baked Sector Prefabs (optional direct binding)")]
        public List<SectorPrefabEntry> sectorPrefabs = new List<SectorPrefabEntry>();

        [Serializable]
        public struct SectorPrefabEntry
        {
            public Vector2Int coord;
            public GameObject prefab;
        }

        private readonly Dictionary<Vector2Int, GameObject> _prefabMap = new Dictionary<Vector2Int, GameObject>();
        private readonly Dictionary<Vector2Int, SectorHandle> _handles = new Dictionary<Vector2Int, SectorHandle>();
        private readonly List<Vector2Int> _orderedCoordinates = new List<Vector2Int>(256);
        private readonly List<SectorUpdate> _pendingUpdates = new List<SectorUpdate>(128);
        private Vector2Int _lastCenterSector = new Vector2Int(9999, 9999);
        private float _checkTimer;
        private Coroutine _refreshRoutine;
        private bool _warnedAboutTransformedSectorRoot;

        private struct SectorUpdate
        {
            public SectorHandle handle;
            public GameObject prefab;
            public SectorLoadTier target;
            public int distance;
        }

        public Vector2Int CurrentSector { get; private set; }
        public DistrictId CurrentDistrict { get; private set; } = DistrictId.Saddar;
        public KarachiNeighborhoodDef CurrentNeighborhood { get; private set; }
        public int NearCount { get; private set; }
        public int MidCount { get; private set; }
        public int FarCount { get; private set; }
        public int UnloadedCount { get; private set; }

        public event Action<DistrictId> OnDistrictChanged;
        public event Action<KarachiNeighborhoodDef> OnNeighborhoodChanged;

        private void Awake()
        {
            if (sectorsRoot == null) sectorsRoot = transform;
            ApplyStreamingProfile();
            RebuildPrefabMap();
        }

        public void ApplyStreamingProfile()
        {
            if (streamingProfile == null) return;
            streamingProfile.ApplyTo(this);
            foreach (var pair in _handles)
            {
                SectorHandle handle = pair.Value;
                if (handle != null && handle.instance != null)
                    ApplyCollisionResidency(handle, handle.tier);
            }
        }

        private void ApplyCollisionResidency(SectorHandle handle, SectorLoadTier tier)
        {
            if (handle == null) return;
            bool buildingEnabled = streamingProfile == null ||
                (tier == SectorLoadTier.Near && streamingProfile.nearBuildingColliders) ||
                (tier == SectorLoadTier.Mid && streamingProfile.midBuildingColliders) ||
                (tier == SectorLoadTier.Far && streamingProfile.farBuildingColliders);
            bool roadEnabled = streamingProfile == null ||
                (tier == SectorLoadTier.Near && streamingProfile.nearRoadColliders) ||
                (tier == SectorLoadTier.Mid && streamingProfile.midRoadColliders) ||
                (tier == SectorLoadTier.Far && streamingProfile.farRoadColliders);

            if (handle.buildingColliders != null)
                handle.buildingColliders.SetActive(buildingEnabled);
            if (handle.roadColliders != null)
                for (int i = 0; i < handle.roadColliders.Length; i++)
                    if (handle.roadColliders[i] != null)
                        handle.roadColliders[i].enabled = roadEnabled;
        }

        private void OnValidate()
        {
            nearRadiusSectors = Mathf.Max(0, nearRadiusSectors);
            midRadiusSectors = Mathf.Max(nearRadiusSectors, midRadiusSectors);
            farRadiusSectors = Mathf.Max(midRadiusSectors, farRadiusSectors);
            maxSectorChangesPerFrame = Mathf.Max(1, maxSectorChangesPerFrame);
            sectorCheckIntervalSeconds = Mathf.Max(0.05f, sectorCheckIntervalSeconds);
        }

        /// <summary>
        /// Rebuilds the sector lookup deterministically. Duplicate coordinate entries keep the
        /// first serialized prefab and are reported instead of silently replacing it.
        /// </summary>
        public void RebuildPrefabMap()
        {
            if (_refreshRoutine != null)
            {
                StopCoroutine(_refreshRoutine);
                _refreshRoutine = null;
            }

            var rebuilt = new Dictionary<Vector2Int, GameObject>();
            if (sectorPrefabs != null)
            {
                for (int i = 0; i < sectorPrefabs.Count; i++)
                {
                    SectorPrefabEntry entry = sectorPrefabs[i];
                    if (entry.prefab == null)
                    {
                        Debug.LogWarning("[WorldStreamer] Sector prefab entry " + i + " is null and was skipped.", this);
                        continue;
                    }
                    if (rebuilt.ContainsKey(entry.coord))
                    {
                        Debug.LogError("[WorldStreamer] Duplicate sector coordinate " + entry.coord +
                            " in sectorPrefabs. The first prefab is retained; remove duplicate bindings.", this);
                        continue;
                    }
                    rebuilt.Add(entry.coord, entry.prefab);
                }
            }

            // A runtime rebind must not leave instances for removed coordinates behind.
            var removed = new List<Vector2Int>();
            foreach (var handlePair in _handles)
            {
                var handle = handlePair.Value;
                bool stillBound = rebuilt.TryGetValue(handlePair.Key, out var nextPrefab);
                bool prefabChanged = stillBound && handle.prefab != null && handle.prefab != nextPrefab;
                if (stillBound && !prefabChanged) continue;

                if (handle.instance != null) Destroy(handle.instance);
                handle.instance = null;
                handle.prefab = null;
                handle.tier = SectorLoadTier.Unloaded;
                ClearCachedReferences(handle);
                if (!stillBound) removed.Add(handlePair.Key);
            }
            for (int i = 0; i < removed.Count; i++) _handles.Remove(removed[i]);

            _prefabMap.Clear();
            foreach (var pair in rebuilt) _prefabMap.Add(pair.Key, pair.Value);

            if (Application.isPlaying && playerTransform != null)
            {
                _lastCenterSector = new Vector2Int(9999, 9999);
                ForceRefresh();
            }
        }

        private void Update()
        {
            if (playerTransform == null) return;
            _checkTimer -= Time.deltaTime;
            if (_checkTimer > 0f) return;
            _checkTimer = Mathf.Max(0.05f, sectorCheckIntervalSeconds);

            var pos = playerTransform.position;
            var sector = GeoProjection.WorldToSector(pos);
            if (sector != _lastCenterSector)
            {
                _lastCenterSector = sector;
                CurrentSector = sector;
                RefreshSectors(sector);
            }

            if (cityDatabase != null)
            {
                var d = cityDatabase.GetDistrictAt(pos);
                if (d != CurrentDistrict)
                {
                    CurrentDistrict = d;
                    OnDistrictChanged?.Invoke(d);
                }
                var nb = cityDatabase.FindNearestNeighborhood(pos, out _);
                if (nb.id != CurrentNeighborhood.id)
                {
                    CurrentNeighborhood = nb;
                    OnNeighborhoodChanged?.Invoke(nb);
                }
            }
        }

        public void ForceRefresh()
        {
            if (playerTransform == null) return;
            _lastCenterSector = GeoProjection.WorldToSector(playerTransform.position);
            CurrentSector = _lastCenterSector;
            RefreshSectors(_lastCenterSector);
        }

        private void RefreshSectors(Vector2Int center)
        {
            // A newer player sector supersedes any pending queue. The handle tier
            // records only applied state, so rebuilding this queue is safe.
            if (_refreshRoutine != null)
            {
                StopCoroutine(_refreshRoutine);
                _refreshRoutine = null;
            }

            int near = 0, mid = 0, far = 0, unloaded = 0;
            _pendingUpdates.Clear();
            _orderedCoordinates.Clear();
            foreach (var coord in _prefabMap.Keys) _orderedCoordinates.Add(coord);
            _orderedCoordinates.Sort((a, b) =>
            {
                int x = a.x.CompareTo(b.x);
                return x != 0 ? x : a.y.CompareTo(b.y);
            });

            for (int coordinateIndex = 0; coordinateIndex < _orderedCoordinates.Count; coordinateIndex++)
            {
                var coord = _orderedCoordinates[coordinateIndex];
                var prefab = _prefabMap[coord];
                int dist = Mathf.Max(Mathf.Abs(coord.x - center.x), Mathf.Abs(coord.y - center.y));
                SectorLoadTier target =
                    dist <= nearRadiusSectors ? SectorLoadTier.Near :
                    dist <= midRadiusSectors ? SectorLoadTier.Mid :
                    dist <= farRadiusSectors ? SectorLoadTier.Far :
                    SectorLoadTier.Unloaded;

                if (!_handles.TryGetValue(coord, out var handle))
                {
                    handle = new SectorHandle { sectorCoord = coord, key = $"{coord.x},{coord.y}" };
                    _handles[coord] = handle;
                }

                switch (target)
                {
                    case SectorLoadTier.Near: near++; break;
                    case SectorLoadTier.Mid: mid++; break;
                    case SectorLoadTier.Far: far++; break;
                    default: unloaded++; break;
                }

                bool needsApply = handle.tier != target ||
                    (target != SectorLoadTier.Unloaded && handle.instance == null);
                if (needsApply)
                {
                    _pendingUpdates.Add(new SectorUpdate
                    {
                        handle = handle,
                        prefab = prefab,
                        target = target,
                        distance = dist
                    });
                }
            }

            NearCount = near;
            MidCount = mid;
            FarCount = far;
            UnloadedCount = unloaded;

            // Load closest sectors first and retire the most distant instances first.
            _pendingUpdates.Sort((a, b) =>
            {
                bool aUnloaded = a.target == SectorLoadTier.Unloaded;
                bool bUnloaded = b.target == SectorLoadTier.Unloaded;
                if (aUnloaded != bUnloaded) return aUnloaded ? 1 : -1;
                int distance = aUnloaded
                    ? b.distance.CompareTo(a.distance)
                    : a.distance.CompareTo(b.distance);
                if (distance != 0) return distance;
                int x = a.handle.sectorCoord.x.CompareTo(b.handle.sectorCoord.x);
                return x != 0 ? x : a.handle.sectorCoord.y.CompareTo(b.handle.sectorCoord.y);
            });

            if (_pendingUpdates.Count > 0)
                _refreshRoutine = StartCoroutine(ApplySectorUpdates(_pendingUpdates));
        }

        private IEnumerator ApplySectorUpdates(List<SectorUpdate> updates)
        {
            int batchSize = Mathf.Max(1, maxSectorChangesPerFrame);
            for (int i = 0; i < updates.Count; i++)
            {
                SectorUpdate update = updates[i];
                ApplyTier(update.handle, update.prefab, update.target);

                if ((i + 1) % batchSize == 0 && i + 1 < updates.Count)
                    yield return null;
            }
            _refreshRoutine = null;
        }

        private static bool IsWorldIdentity(Transform target)
        {
            if (target == null) return true;

            // Compare the full matrix, not only position/rotation/lossyScale:
            // rotated non-uniform ancestors can introduce shear that those
            // separate properties do not reliably describe.
            Matrix4x4 world = target.localToWorldMatrix;
            Matrix4x4 identity = Matrix4x4.identity;
            const float tolerance = 0.001f;
            for (int i = 0; i < 16; i++)
            {
                if (Mathf.Abs(world[i] - identity[i]) > tolerance)
                    return false;
            }
            return true;
        }

        private void ApplyTier(SectorHandle handle, GameObject prefab, SectorLoadTier target)
        {
            // Unloaded sectors must not retain inactive scene instances. With a larger
            // city, keeping every visited sector disabled still grows memory indefinitely.
            if (handle.tier == target &&
                (target == SectorLoadTier.Unloaded || handle.instance != null))
            {
                return;
            }

            if (target == SectorLoadTier.Unloaded)
            {
                handle.tier = SectorLoadTier.Unloaded;
                if (handle.instance != null)
                {
                    Destroy(handle.instance);
                    handle.instance = null;
                }
                ClearCachedReferences(handle);
                return;
            }

            if (handle.instance == null)
            {
                // OSM meshes are baked with absolute projected Unity X/Z coordinates,
                // not sector-local vertices. Their root must therefore remain at the
                // Unity world origin with an identity rotation and scale.
                string instanceName = "Sector_" + handle.sectorCoord.x + "_" + handle.sectorCoord.y;
                if (sectorsRoot != null && IsWorldIdentity(sectorsRoot))
                {
                    Transform stale = sectorsRoot.Find(instanceName);
                    if (stale != null)
                    {
                        Debug.LogWarning("[WorldStreamer] Removing an orphan duplicate sector instance: " + instanceName, stale);
                        Destroy(stale.gameObject);
                    }
                }

                handle.instance = Instantiate(prefab, Vector3.zero, Quaternion.identity);
                if (handle.instance == null)
                {
                    Debug.LogError("[WorldStreamer] Failed to instantiate sector prefab " + instanceName, this);
                    return;
                }
                handle.instance.transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
                handle.instance.transform.localScale = Vector3.one;

                // Keep the hierarchy tidy only when the organizational parent is itself
                // an identity transform. Parenting under a moved/scaled/rotated object
                // would apply that transform a second time to every baked OSM vertex.
                if (IsWorldIdentity(sectorsRoot))
                {
                    handle.instance.transform.SetParent(sectorsRoot, false);
                }
                else if (!_warnedAboutTransformedSectorRoot && sectorsRoot != null)
                {
                    _warnedAboutTransformedSectorRoot = true;
                    Debug.LogWarning(
                        "[WorldStreamer] sectorsRoot is transformed. Sector prefabs contain " +
                        "absolute world-space OSM vertices, so instances are deliberately kept " +
                        "at the world origin instead of inheriting the parent transform. " +
                        "Reset the sectorsRoot transform to position (0,0,0), rotation (0,0,0), " +
                        "and scale (1,1,1) to keep them grouped in the hierarchy.",
                        this);
                }

                handle.instance.name = instanceName;
                handle.prefab = prefab;
                CacheSectorReferences(handle);
            }
            else if (handle.lodGroups == null)
            {
                CacheSectorReferences(handle);
            }

            handle.tier = target;
            handle.instance.SetActive(true);

            // Reuse references cached once at sector instantiation; no per-tier component-array allocation.
            if (handle.lodGroups != null)
                for (int i = 0; i < handle.lodGroups.Length; i++)
                    if (handle.lodGroups[i] != null)
                        handle.lodGroups[i].ForceLOD(target == SectorLoadTier.Far ? 1 : -1);

            if (handle.detailProps != null)
                handle.detailProps.SetActive(target == SectorLoadTier.Near);
            // Collision residency is an explicit platform profile decision. Near and mid
            // sectors retain physical shells; distant sectors may use visual-only geometry
            // to reduce mobile PhysX broadphase/contact cost.
            ApplyCollisionResidency(handle, target);
        }
        private static void CacheSectorReferences(SectorHandle handle)
        {
            if (handle == null || handle.instance == null) return;
            handle.lodGroups = handle.instance.GetComponentsInChildren<LODGroup>(true);
            Transform detail = handle.instance.transform.Find("DetailProps");
            Transform colliders = handle.instance.transform.Find("BuildingColliders");
            Transform roads = handle.instance.transform.Find("Roads");
            handle.detailProps = detail != null ? detail.gameObject : null;
            handle.buildingColliders = colliders != null ? colliders.gameObject : null;
            handle.roadColliders = roads != null
                ? roads.GetComponentsInChildren<MeshCollider>(true)
                : Array.Empty<Collider>();
        }

        private static void ClearCachedReferences(SectorHandle handle)
        {
            if (handle == null) return;
            handle.lodGroups = null;
            handle.detailProps = null;
            handle.buildingColliders = null;
            handle.roadColliders = null;
        }

        private void OnDestroy()
        {
            if (_refreshRoutine != null)
            {
                StopCoroutine(_refreshRoutine);
                _refreshRoutine = null;
            }

            // Some instances intentionally remain unparented when sectorsRoot is transformed.
            // Explicitly destroy every owned instance so scene teardown and hot rebinding cannot leak them.
            foreach (var pair in _handles)
            {
                if (pair.Value.instance == null) continue;
                Destroy(pair.Value.instance);
                pair.Value.instance = null;
                ClearCachedReferences(pair.Value);
            }
            _handles.Clear();
            _prefabMap.Clear();
            _orderedCoordinates.Clear();
            _pendingUpdates.Clear();
        }

    }
}
