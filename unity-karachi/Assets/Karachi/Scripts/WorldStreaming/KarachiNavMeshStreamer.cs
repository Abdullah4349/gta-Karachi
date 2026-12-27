using System.Collections;
using System.Collections.Generic;
using Karachi.Core;
using UnityEngine;
using UnityEngine.AI;

namespace Karachi.WorldStreaming
{
    /// <summary>
    /// Builds and incrementally updates a bounded NavMesh from streamed Ground-layer render meshes.
    /// Uses UnityEngine.AI directly; no external NavMeshSurface package dependency is required.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class KarachiNavMeshStreamer : MonoBehaviour
    {
        public Transform playerTransform;
        public WorldStreamer worldStreamer;
        public Vector3 desktopNavMeshVolume = new Vector3(280f, 70f, 280f);
        public Vector3 mobileNavMeshVolume = new Vector3(160f, 45f, 160f);
        [Min(0.1f)] public float navMeshRefreshDelaySeconds = 1.5f;
        [Min(0)] public int agentTypeId;

        private readonly List<NavMeshBuildSource> _sources = new List<NavMeshBuildSource>();
        private readonly List<NavMeshBuildMarkup> _markups = new List<NavMeshBuildMarkup>();
        private NavMeshData _navMeshData;
        private NavMeshDataInstance _navMeshInstance;
        private Coroutine _refreshRoutine;
        private Vector2Int _lastBuiltSector = new Vector2Int(int.MinValue, int.MinValue);
        private Vector3 _volumeSize = new Vector3(280f, 70f, 280f);
        private int _groundLayerMask;

        private void Awake()
        {
            ApplyPlatformVolume();
            _groundLayerMask = LayerMask.GetMask("Ground");
        }

        public void Configure(
            Transform player,
            WorldStreamer streamer,
            Vector3 desktopVolume,
            Vector3 mobileVolume,
            float refreshDelaySeconds)
        {
            playerTransform = player;
            worldStreamer = streamer;
            desktopNavMeshVolume = Vector3.Max(Vector3.one, desktopVolume);
            mobileNavMeshVolume = Vector3.Max(Vector3.one, mobileVolume);
            navMeshRefreshDelaySeconds = Mathf.Max(0.1f, refreshDelaySeconds);
            ApplyPlatformVolume();
            _lastBuiltSector = new Vector2Int(int.MinValue, int.MinValue);
        }

        private void ApplyPlatformVolume()
        {
            _volumeSize = Application.isMobilePlatform
                ? mobileNavMeshVolume
                : desktopNavMeshVolume;
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || playerTransform == null)
                return;

            Vector2Int sector = GeoProjection.WorldToSector(playerTransform.position);
            if (sector == _lastBuiltSector || _refreshRoutine != null)
                return;

            _lastBuiltSector = sector;
            _refreshRoutine = StartCoroutine(RefreshAfterStreamingSettles());
        }

        private IEnumerator RefreshAfterStreamingSettles()
        {
            float delay = navMeshRefreshDelaySeconds;
            yield return new WaitForSeconds(delay);

            if (playerTransform != null)
                RebuildBoundedNavMesh();

            _refreshRoutine = null;
        }

        private void RebuildBoundedNavMesh()
        {
            if (playerTransform == null) return;
            if (_groundLayerMask == 0)
                _groundLayerMask = LayerMask.GetMask("Ground");
            if (_groundLayerMask == 0)
            {
                Debug.LogWarning("[KarachiNavMeshStreamer] Ground layer is missing; pedestrian navigation cannot be built.", this);
                return;
            }

            Vector3 center = playerTransform.position;
            Bounds worldBounds = new Bounds(center, _volumeSize);
            // NavMeshData remains at world origin; local bounds therefore use world coordinates.
            Bounds localBounds = new Bounds(center, _volumeSize);
            _sources.Clear();
            _markups.Clear();
            NavMeshBuilder.CollectSources(
                worldBounds,
                _groundLayerMask,
                NavMeshCollectGeometry.RenderMeshes,
                0,
                _markups,
                _sources);

            if (_sources.Count == 0)
            {
                if (_navMeshInstance.valid)
                    _navMeshInstance.Remove();
                _navMeshInstance = default;
                if (_navMeshData != null)
                    Destroy(_navMeshData);
                _navMeshData = null;
                Debug.LogWarning("[KarachiNavMeshStreamer] No Ground-layer render meshes were found in the active NavMesh volume.", this);
                return;
            }

            NavMeshBuildSettings settings = NavMesh.GetSettingsByID(agentTypeId);
            if (_navMeshData == null)
            {
                _navMeshData = NavMeshBuilder.BuildNavMeshData(
                    settings,
                    _sources,
                    localBounds,
                    Vector3.zero,
                    Quaternion.identity);
                if (_navMeshData == null)
                {
                    Debug.LogError("[KarachiNavMeshStreamer] NavMeshBuilder did not return NavMeshData.", this);
                    return;
                }
                _navMeshInstance = NavMesh.AddNavMeshData(_navMeshData);
                if (!_navMeshInstance.valid)
                    Debug.LogError("[KarachiNavMeshStreamer] Failed to register the generated NavMeshData.", this);
            }
            else if (!_navMeshInstance.valid)
            {
                _navMeshInstance = NavMesh.AddNavMeshData(_navMeshData);
            }
            else
            {
                AsyncOperation operation = NavMeshBuilder.UpdateNavMeshDataAsync(
                    _navMeshData,
                    settings,
                    _sources,
                    localBounds);
                if (operation != null)
                    StartCoroutine(WaitForUpdate(operation));
            }
        }

        private IEnumerator WaitForUpdate(AsyncOperation operation)
        {
            yield return operation;
        }

        private void OnDisable()
        {
            if (_refreshRoutine != null)
            {
                StopCoroutine(_refreshRoutine);
                _refreshRoutine = null;
            }
        }

        private void OnDestroy()
        {
            if (_navMeshInstance.valid)
                _navMeshInstance.Remove();
            if (_navMeshData != null)
                Destroy(_navMeshData);
        }
    }
}