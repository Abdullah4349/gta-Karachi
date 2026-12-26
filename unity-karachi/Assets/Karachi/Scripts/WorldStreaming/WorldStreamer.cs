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

        [Header("Streaming Radii (in 500 Unity-unit sectors; ~2.5km each)")]
        public int nearRadiusSectors = 1;
        public int midRadiusSectors = 2;
        public int farRadiusSectors = 3;
        [Min(1)] public int maxSectorChangesPerFrame = 3;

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
        private Vector2Int _lastCenterSector = new Vector2Int(9999, 9999);
        private float _checkTimer;
        private Coroutine _refreshRoutine;

        private struct SectorUpdate
        {
            public SectorHandle handle;
            public GameObject prefab;
            public SectorLoadTier target;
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
            _prefabMap.Clear();
            foreach (var entry in sectorPrefabs)
            {
                if (entry.prefab != null) _prefabMap[entry.coord] = entry.prefab;
            }
        }

        private void Update()
        {
            if (playerTransform == null) return;
            _checkTimer -= Time.deltaTime;
            if (_checkTimer > 0f) return;
            _checkTimer = 0.25f;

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
            var pending = new List<SectorUpdate>();

            foreach (var kv in _prefabMap)
            {
                var coord = kv.Key;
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
                    pending.Add(new SectorUpdate
                    {
                        handle = handle,
                        prefab = kv.Value,
                        target = target
                    });
                }
            }

            NearCount = near;
            MidCount = mid;
            FarCount = far;
            UnloadedCount = unloaded;

            if (pending.Count > 0)
                _refreshRoutine = StartCoroutine(ApplySectorUpdates(pending));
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

        private void ApplyTier(SectorHandle handle, GameObject prefab, SectorLoadTier target)
        {
            // Unloaded sectors must not retain inactive scene instances. With a larger
            // city, keeping every visited sector disabled still grows memory indefinitely.
            if (handle.tier == target &&
                (target == SectorLoadTier.Unloaded || handle.instance != null))
            {
                return;
            }

            handle.tier = target;

            if (target == SectorLoadTier.Unloaded)
            {
                if (handle.instance != null)
                {
                    Destroy(handle.instance);
                    handle.instance = null;
                }
                return;
            }

            if (handle.instance == null)
            {
                handle.instance = Instantiate(prefab, sectorsRoot);
                handle.instance.name = $"Sector_{handle.sectorCoord.x}_{handle.sectorCoord.y}";
            }
            handle.instance.SetActive(true);

            // Far sectors force the simplified combined building mesh; near/mid
            // sectors return to screen-size-driven LOD transitions.
            var lodGroups = handle.instance.GetComponentsInChildren<LODGroup>(true);
            for (int i = 0; i < lodGroups.Length; i++)
                lodGroups[i].ForceLOD(target == SectorLoadTier.Far ? 1 : -1);

            // Toggle detailed collider/prop child groups when outside Near/Mid tier
            var lodDetail = handle.instance.transform.Find("DetailProps");
            if (lodDetail != null) lodDetail.gameObject.SetActive(target == SectorLoadTier.Near);
            var colliders = handle.instance.transform.Find("BuildingColliders");
            if (colliders != null) colliders.gameObject.SetActive(target == SectorLoadTier.Near || target == SectorLoadTier.Mid);
        }
    }
}
