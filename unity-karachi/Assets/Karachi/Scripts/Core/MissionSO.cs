using UnityEngine;

namespace Karachi.Core
{
    [CreateAssetMenu(menuName = "Karachi/Mission Config", fileName = "Mission_")]
    public class MissionSO : ScriptableObject
    {
        public string id;
        public string title;
        public MissionCategory category;
        public DistrictId district;
        public int reward;
        public float timeLimitSeconds;
        public VehicleId recommendedVehicle;
        [TextArea(2, 4)] public string description;
        public MissionCheckpointDef[] checkpoints;
    }
}
