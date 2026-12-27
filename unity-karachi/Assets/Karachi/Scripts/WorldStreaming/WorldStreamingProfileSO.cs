using UnityEngine;

namespace Karachi.WorldStreaming
{
    /// <summary>Platform-specific sector budgets and collision residency policy.</summary>
    [CreateAssetMenu(menuName = "Karachi/World Streaming Profile", fileName = "KarachiWorldStreamingProfile")]
    public sealed class WorldStreamingProfileSO : ScriptableObject
    {
        [Header("Desktop Sector Radii")]
        [Min(0)] public int desktopNearRadius = 1;
        [Min(0)] public int desktopMidRadius = 2;
        [Min(0)] public int desktopFarRadius = 3;
        [Min(1)] public int desktopSectorChangesPerFrame = 3;

        [Header("Mobile Sector Radii")]
        [Min(0)] public int mobileNearRadius = 0;
        [Min(0)] public int mobileMidRadius = 1;
        [Min(0)] public int mobileFarRadius = 2;
        [Min(1)] public int mobileSectorChangesPerFrame = 2;

        [Header("Streaming Cadence")]
        [Min(0.05f)] public float sectorCheckIntervalSeconds = 0.25f;

        [Header("Collision Residency")]
        public bool nearBuildingColliders = true;
        public bool midBuildingColliders = true;
        public bool farBuildingColliders = false;
        public bool nearRoadColliders = true;
        public bool midRoadColliders = true;
        public bool farRoadColliders = false;

        public void ApplyTo(WorldStreamer streamer)
        {
            if (streamer == null) return;
            bool mobile = Application.isMobilePlatform;
            streamer.nearRadiusSectors = mobile ? mobileNearRadius : desktopNearRadius;
            streamer.midRadiusSectors = mobile ? mobileMidRadius : desktopMidRadius;
            streamer.farRadiusSectors = mobile ? mobileFarRadius : desktopFarRadius;
            streamer.maxSectorChangesPerFrame = mobile
                ? mobileSectorChangesPerFrame
                : desktopSectorChangesPerFrame;
            streamer.sectorCheckIntervalSeconds = sectorCheckIntervalSeconds;
        }

        private void OnValidate()
        {
            desktopMidRadius = Mathf.Max(desktopNearRadius, desktopMidRadius);
            desktopFarRadius = Mathf.Max(desktopMidRadius, desktopFarRadius);
            mobileMidRadius = Mathf.Max(mobileNearRadius, mobileMidRadius);
            mobileFarRadius = Mathf.Max(mobileMidRadius, mobileFarRadius);
            sectorCheckIntervalSeconds = Mathf.Max(0.05f, sectorCheckIntervalSeconds);
        }
    }
}