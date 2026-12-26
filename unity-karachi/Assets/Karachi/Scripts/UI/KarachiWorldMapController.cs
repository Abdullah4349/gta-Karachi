using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>
    /// North-up, full-city OSM atlas with a live player marker and click-to-select
    /// destination. Put this component on the same GameObject as the map RawImage.
    /// The map texture is baked by scripts/build-karachi-world-map.py.
    /// </summary>
    [RequireComponent(typeof(RawImage))]
    public sealed class KarachiWorldMapController : MonoBehaviour, IPointerClickHandler
    {
        [Serializable]
        public sealed class MapLabel
        {
            public Text label;
            [Tooltip("Match a district or neighbourhood name stored in map-manifest.json.")]
            public string districtName;
            [Tooltip("When enabled, this normalized north-up position is read from the atlas manifest.")]
            public bool useNormalizedPosition = true;
            public Vector2 normalizedPosition;
            [Tooltip("World position in Unity coordinates (+X east, +Z north), used when normalized position is disabled.")]
            public Vector3 worldPosition;
        }

        [Serializable]
        public sealed class DestinationSelectedEvent : UnityEvent<Vector3> { }

        [Header("Map")]
        public GameObject mapPanel;
        public CanvasGroup mapCanvasGroup;
        public RawImage mapImage;
        public TextAsset atlasMetadata;
        [Tooltip("World bounds: X=minX, Y=maxX, Z=minZ, W=maxZ (Unity world coordinates).")]
        public Vector4 worldBounds = new Vector4(-1000f, 1000f, -1000f, 1000f);
        public bool showMapOnStart;
        public bool allowClickToSelectDestination = true;

        [Header("Live Markers (children of the map RawImage RectTransform)")]
        public Transform playerTransform;
        public RectTransform playerMarker;
        public RectTransform destinationMarker;
        public KarachiMapRouteGraphic routeGraphic;
        public MapLabel[] districtLabels = Array.Empty<MapLabel>();

        [Header("Navigation Event")]
        public DestinationSelectedEvent onDestinationSelected = new DestinationSelectedEvent();

        public bool IsVisible { get; private set; }
        public bool HasDestination { get; private set; }
        public Vector3 Destination { get; private set; }

        [Serializable]
        private sealed class AtlasMetadata
        {
            public AtlasWorldBounds worldBounds;
            public AtlasDistrictLabel[] districtLabels;
            public AtlasDistrictLabel[] neighborhoodLabels;
        }

        [Serializable]
        private sealed class AtlasWorldBounds
        {
            public float minX;
            public float maxX;
            public float minZ;
            public float maxZ;
        }

        [Serializable]
        private sealed class AtlasDistrictLabel
        {
            public string name;
            public float[] normalized;
        }

        private RectTransform _mapRect;

        private void Awake()
        {
            if (mapImage == null) mapImage = GetComponent<RawImage>();
            _mapRect = mapImage != null ? mapImage.rectTransform : transform as RectTransform;
            LoadAtlasMetadata();

            SetMapVisible(showMapOnStart);
            RefreshDistrictLabels();
            UpdateMarkers();
        }

        private void LateUpdate()
        {
            if (!IsVisible) return;
            UpdateMarkers();
        }

        public void SetMapVisible(bool visible)
        {
            IsVisible = visible;

            if (mapCanvasGroup != null)
            {
                mapCanvasGroup.alpha = visible ? 1f : 0f;
                mapCanvasGroup.interactable = visible;
                mapCanvasGroup.blocksRaycasts = visible;
                return;
            }

            // Never deactivate a panel that contains this controller: doing so would
            // disable the ToggleMap receiver and make the map impossible to reopen.
            bool controllerInsidePanel = mapPanel != null &&
                (transform == mapPanel.transform || transform.IsChildOf(mapPanel.transform));
            if (mapPanel != null && !controllerInsidePanel)
            {
                mapPanel.SetActive(visible);
                return;
            }

            if (mapImage != null) mapImage.enabled = visible;
            if (playerMarker != null) playerMarker.gameObject.SetActive(visible && playerTransform != null);
            if (destinationMarker != null) destinationMarker.gameObject.SetActive(visible && HasDestination);
            if (routeGraphic != null) routeGraphic.gameObject.SetActive(visible);
            foreach (MapLabel item in districtLabels ?? Array.Empty<MapLabel>())
            {
                if (item?.label != null)
                    item.label.gameObject.SetActive(visible);
            }
        }

        public void ToggleMap()
        {
            SetMapVisible(!IsVisible);
        }

        public void SetPlayer(Transform target)
        {
            playerTransform = target;
            UpdateMarkers();
        }

        public void SetWorldBounds(float minX, float maxX, float minZ, float maxZ)
        {
            worldBounds = new Vector4(minX, maxX, minZ, maxZ);
            RefreshDistrictLabels();
            UpdateMarkers();
        }

        public void SetDestination(Vector3 worldPosition)
        {
            ClearRoute();
            Destination = new Vector3(worldPosition.x, 0f, worldPosition.z);
            HasDestination = IsInsideMap(Destination);
            UpdateMarkers();
            if (HasDestination)
                onDestinationSelected.Invoke(Destination);
        }

        public void ClearDestination()
        {
            HasDestination = false;
            ClearRoute();
            UpdateMarkers();
        }

        public void SetRoute(IList<Vector3> worldPositions)
        {
            if (routeGraphic == null) return;
            var normalized = new List<Vector2>();
            if (worldPositions != null)
            {
                for (int i = 0; i < worldPositions.Count; i++)
                {
                    if (IsInsideMap(worldPositions[i]))
                        normalized.Add(WorldToMapNormalized(worldPositions[i]));
                }
            }
            routeGraphic.SetNormalizedPoints(normalized);
        }

        public void ClearRoute()
        {
            if (routeGraphic != null) routeGraphic.Clear();
        }

        public void OnPointerClick(PointerEventData eventData)
        {
            if (!allowClickToSelectDestination || !IsVisible || _mapRect == null)
                return;

            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(
                    _mapRect,
                    eventData.position,
                    eventData.pressEventCamera,
                    out Vector2 localPoint))
                return;

            Rect rect = _mapRect.rect;
            if (!rect.Contains(localPoint))
                return;

            float normalizedX = Mathf.Clamp01((localPoint.x - rect.xMin) / Mathf.Max(1f, rect.width));
            float normalizedY = Mathf.Clamp01((localPoint.y - rect.yMin) / Mathf.Max(1f, rect.height));

            float worldX = Mathf.Lerp(worldBounds.x, worldBounds.y, normalizedX);
            float worldZ = Mathf.Lerp(worldBounds.z, worldBounds.w, normalizedY);
            SetDestination(new Vector3(worldX, 0f, worldZ));
        }

        public Vector2 WorldToMapNormalized(Vector3 worldPosition)
        {
            float width = Mathf.Max(0.001f, worldBounds.y - worldBounds.x);
            float height = Mathf.Max(0.001f, worldBounds.w - worldBounds.z);
            return new Vector2(
                (worldPosition.x - worldBounds.x) / width,
                (worldPosition.z - worldBounds.z) / height);
        }

        private bool IsInsideMap(Vector3 worldPosition)
        {
            Vector2 normalized = WorldToMapNormalized(worldPosition);
            return normalized.x >= 0f && normalized.x <= 1f &&
                   normalized.y >= 0f && normalized.y <= 1f;
        }

        private void UpdateMarkers()
        {
            if (_mapRect == null) return;

            if (playerMarker != null)
            {
                bool visible = playerTransform != null && IsInsideMap(playerTransform.position);
                playerMarker.gameObject.SetActive(visible);
                if (visible)
                    PositionMarker(playerMarker, playerTransform.position);
            }

            if (destinationMarker != null)
            {
                destinationMarker.gameObject.SetActive(HasDestination);
                if (HasDestination)
                    PositionMarker(destinationMarker, Destination);
            }
        }

        private void PositionMarker(RectTransform marker, Vector3 worldPosition)
        {
            Vector2 normalized = WorldToMapNormalized(worldPosition);
            Rect rect = _mapRect.rect;
            marker.anchoredPosition = new Vector2(
                rect.xMin + normalized.x * rect.width,
                rect.yMin + normalized.y * rect.height);
        }

        private void LoadAtlasMetadata()
        {
            if (atlasMetadata == null) return;
            AtlasMetadata metadata = JsonUtility.FromJson<AtlasMetadata>(atlasMetadata.text);
            if (metadata?.worldBounds != null)
            {
                worldBounds = new Vector4(
                    metadata.worldBounds.minX,
                    metadata.worldBounds.maxX,
                    metadata.worldBounds.minZ,
                    metadata.worldBounds.maxZ);
            }

            if (metadata?.districtLabels == null) return;
            foreach (MapLabel item in districtLabels ?? Array.Empty<MapLabel>())
            {
                if (item == null || string.IsNullOrEmpty(item.districtName)) continue;
                AtlasDistrictLabel label = FindAtlasLabel(metadata.districtLabels, item.districtName);
                if (label == null)
                    label = FindAtlasLabel(metadata.neighborhoodLabels, item.districtName);

                if (label?.normalized != null && label.normalized.Length >= 2)
                {
                    item.normalizedPosition = new Vector2(label.normalized[0], label.normalized[1]);
                    item.useNormalizedPosition = true;
                }
            }
        }

        private static AtlasDistrictLabel FindAtlasLabel(AtlasDistrictLabel[] labels, string targetName)
        {
            if (labels == null) return null;
            for (int i = 0; i < labels.Length; i++)
            {
                AtlasDistrictLabel item = labels[i];
                if (item != null &&
                    string.Equals(item.name, targetName, StringComparison.OrdinalIgnoreCase))
                    return item;
            }
            return null;
        }

        private void RefreshDistrictLabels()
        {
            if (_mapRect == null || districtLabels == null) return;
            Rect rect = _mapRect.rect;
            foreach (MapLabel item in districtLabels)
            {
                if (item == null || item.label == null) continue;
                Vector2 normalized = item.useNormalizedPosition
                    ? item.normalizedPosition
                    : WorldToMapNormalized(item.worldPosition);
                item.label.rectTransform.anchoredPosition = new Vector2(
                    rect.xMin + normalized.x * rect.width,
                    rect.yMin + normalized.y * rect.height);
            }
        }
    }
}
