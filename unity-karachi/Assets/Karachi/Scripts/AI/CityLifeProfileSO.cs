using UnityEngine;

namespace Karachi.AI
{
    /// <summary>Performance and behavior budgets for ambient Karachi traffic and pedestrians.</summary>
    [CreateAssetMenu(menuName = "Karachi/City Life Profile", fileName = "KarachiCityLifeProfile")]
    public sealed class CityLifeProfileSO : ScriptableObject
    {
        [Header("Traffic Budgets")]
        [Min(0)] public int desktopTrafficAgents = 24;
        [Min(0)] public int mobileTrafficAgents = 12;
        [Range(0, 3)] public int trafficRoadSectorRadius = 1;
        [Min(20f)] public float trafficSpawnRadius = 140f;
        [Min(30f)] public float trafficDespawnRadius = 240f;
        [Min(1f)] public float trafficStopDistance = 8f;
        [Min(0.1f)] public float trafficAcceleration = 6f;
        [Min(0.1f)] public float trafficBraking = 14f;
        [Min(0.1f)] public float trafficTurnRate = 130f;
        [Min(0.1f)] public float trafficObstacleRadius = 0.85f;
        [Range(0.1f, 2f)] public float trafficFollowingTimeSeconds = 0.85f;
        [Min(1f)] public float trafficMinimumFollowingGap = 3.2f;
        [Range(0.1f, 2f)] public float trafficLookAheadSpeedFactor = 0.55f;
        [Range(0f, 1f)] public float trafficStraightRouteBias = 0.72f;
        [Min(0.5f)] public float trafficLaneChangeCooldownSeconds = 6f;
        [Range(1f, 1.2f)] public float trafficOvertakeSpeedMultiplier = 1.08f;

        [Header("Pedestrian Budgets")]
        [Min(0)] public int desktopPedestrians = 36;
        [Min(0)] public int mobilePedestrians = 18;
        [Min(5f)] public float pedestrianSpawnRadius = 38f;
        [Min(10f)] public float pedestrianDespawnRadius = 110f;
        [Min(1f)] public float pedestrianWanderRadius = 28f;
        [Min(0.1f)] public float pedestrianWalkSpeed = 1.45f;
        [Min(0.1f)] public float pedestrianFleeSpeed = 4.4f;
        [Min(0.1f)] public float pedestrianRepathMinSeconds = 4f;
        [Min(0.1f)] public float pedestrianRepathMaxSeconds = 9f;
        [Header("Pedestrian Reactions")]
        [Min(1f)] public float pedestrianThreatRadius = 13f;
        [Min(1f)] public float pedestrianFleeDistance = 26f;
        [Min(0.5f)] public float pedestrianPanicSeconds = 5.5f;
        [Min(0.1f)] public float pedestrianThreatSampleSeconds = 0.35f;

        [Header("Streaming NavMesh")]
        public Vector3 desktopNavMeshVolume = new Vector3(280f, 70f, 280f);
        public Vector3 mobileNavMeshVolume = new Vector3(160f, 45f, 160f);
        [Min(0.1f)] public float navMeshRefreshDelaySeconds = 1.5f;

        [Header("City Schedule")]
        [Min(1f)] public float densityRefreshSeconds = 12f;

        private void OnValidate()
        {
            trafficRoadSectorRadius = Mathf.Clamp(trafficRoadSectorRadius, 0, 3);
            trafficFollowingTimeSeconds = Mathf.Clamp(trafficFollowingTimeSeconds, 0.1f, 2f);
            trafficMinimumFollowingGap = Mathf.Max(1f, trafficMinimumFollowingGap);
            trafficLookAheadSpeedFactor = Mathf.Clamp(trafficLookAheadSpeedFactor, 0.1f, 2f);
            trafficStraightRouteBias = Mathf.Clamp01(trafficStraightRouteBias);
            trafficLaneChangeCooldownSeconds = Mathf.Max(0.5f, trafficLaneChangeCooldownSeconds);
            trafficOvertakeSpeedMultiplier = Mathf.Clamp(trafficOvertakeSpeedMultiplier, 1f, 1.2f);
            trafficDespawnRadius = Mathf.Max(trafficSpawnRadius + 10f, trafficDespawnRadius);
            pedestrianDespawnRadius = Mathf.Max(pedestrianSpawnRadius + 10f, pedestrianDespawnRadius);
            pedestrianRepathMaxSeconds = Mathf.Max(pedestrianRepathMinSeconds, pedestrianRepathMaxSeconds);
            pedestrianThreatRadius = Mathf.Max(1f, pedestrianThreatRadius);
            pedestrianFleeDistance = Mathf.Max(1f, pedestrianFleeDistance);
            pedestrianPanicSeconds = Mathf.Max(0.5f, pedestrianPanicSeconds);
            pedestrianThreatSampleSeconds = Mathf.Max(0.1f, pedestrianThreatSampleSeconds);
            desktopNavMeshVolume.x = Mathf.Max(40f, desktopNavMeshVolume.x);
            desktopNavMeshVolume.y = Mathf.Max(20f, desktopNavMeshVolume.y);
            desktopNavMeshVolume.z = Mathf.Max(40f, desktopNavMeshVolume.z);
            mobileNavMeshVolume.x = Mathf.Max(40f, mobileNavMeshVolume.x);
            mobileNavMeshVolume.y = Mathf.Max(20f, mobileNavMeshVolume.y);
            mobileNavMeshVolume.z = Mathf.Max(40f, mobileNavMeshVolume.z);
            navMeshRefreshDelaySeconds = Mathf.Max(0.1f, navMeshRefreshDelaySeconds);
            densityRefreshSeconds = Mathf.Max(1f, densityRefreshSeconds);
        }

        public int GetTrafficBudget() => Application.isMobilePlatform ? mobileTrafficAgents : desktopTrafficAgents;
        public int GetPedestrianBudget() => Application.isMobilePlatform ? mobilePedestrians : desktopPedestrians;
    }
}