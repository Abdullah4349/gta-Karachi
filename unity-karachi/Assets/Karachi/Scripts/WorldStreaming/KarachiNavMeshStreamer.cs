using System.Collections;
using Karachi.AI;
using Karachi.Core;
using Unity.AI.Navigation;
using UnityEngine;

namespace Karachi.WorldStreaming
{
    /// <summary>
    /// Rebuilds a bounded NavMesh volume around the player after streamed sectors settle.
    /// This avoids baking a citywide NavMesh or retaining navigation data for unloaded sectors.
    /// </summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(NavMeshSurface))]
    public sealed class KarachiNavMeshStreamer : MonoBehaviour
    {
        public Transform playerTransform;
        public CityLifeProfileSO profile;
        public WorldStreamer worldStreamer;

        private NavMeshSurface _surface;
        private Coroutine _refreshRoutine;
        private Vector2Int _lastBuiltSector = new Vector2Int(int.MinValue, int.MinValue);

        private void Awake()
        {
            _surface = GetComponent<NavMeshSurface>();
            ApplyProfile();
        }

        public void Configure(Transform player, WorldStreamer streamer, CityLifeProfileSO cityProfile)
        {
            playerTransform = player;
            worldStreamer = streamer;
            profile = cityProfile;
            ApplyProfile();
            _lastBuiltSector = new Vector2Int(int.MinValue, int.MinValue);
        }

        private void ApplyProfile()
        {
            if (_surface == null) _surface = GetComponent<NavMeshSurface>();
            if (_surface == null || profile == null) return;

            _surface.collectObjects = CollectObjects.Volume;
            _surface.size = Application.isMobilePlatform
                ? profile.mobileNavMeshVolume
                : profile.desktopNavMeshVolume;
            _surface.layerMask = LayerMask.GetMask("Ground");
            _surface.useGeometry = NavMeshCollectGeometry.RenderMeshes;
            _surface.center = Vector3.zero;
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || playerTransform == null || _surface == null)
                return;

            Vector2Int sector = GeoProjection.WorldToSector(playerTransform.position);
            if (sector == _lastBuiltSector || _refreshRoutine != null)
                return;

            _lastBuiltSector = sector;
            _refreshRoutine = StartCoroutine(RefreshAfterStreamingSettles());
        }

        private IEnumerator RefreshAfterStreamingSettles()
        {
            float delay = profile != null ? profile.navMeshRefreshDelaySeconds : 1.5f;
            yield return new WaitForSeconds(delay);

            if (playerTransform != null && _surface != null)
            {
                _surface.center = transform.InverseTransformPoint(playerTransform.position);
                if (_surface.navMeshData == null)
                    _surface.BuildNavMesh();
                else
                    _surface.UpdateNavMesh(_surface.navMeshData);
            }

            _refreshRoutine = null;
        }

        private void OnDisable()
        {
            if (_refreshRoutine != null)
            {
                StopCoroutine(_refreshRoutine);
                _refreshRoutine = null;
            }
        }
    }
}