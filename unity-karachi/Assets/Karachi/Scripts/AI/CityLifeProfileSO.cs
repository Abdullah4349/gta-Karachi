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

        [Header("City Schedule")]
        [Min(1f)] public float densityRefreshSeconds = 12f;
        [Range(0f, 1f)] public float rainTrafficMultiplier = 0.78f;
        [Range(0f, 1f)] public float rainPedestrianMultiplier = 0.62f;

        private void OnValidate()
        {
            trafficRoadSectorRadius = Mathf.Clamp(trafficRoadSectorRadius, 0, 3);
            trafficDespawnRadius = Mathf.Max(trafficSpawnRadius + 10f, trafficDespawnRadius);
            pedestrianDespawnRadius = Mathf.Max(pedestrianSpawnRadius + 10f, pedestrianDespawnRadius);
            pedestrianRepathMaxSeconds = Mathf.Max(pedestrianRepathMinSeconds, pedestrianRepathMaxSeconds);
            densityRefreshSeconds = Mathf.Max(1f, densityRefreshSeconds);
        }

        public int GetTrafficBudget() => Application.isMobilePlatform ? mobileTrafficAgents : desktopTrafficAgents;
        public int GetPedestrianBudget() => Application.isMobilePlatform ? mobilePedestrians : desktopPedestrians;
    }
}