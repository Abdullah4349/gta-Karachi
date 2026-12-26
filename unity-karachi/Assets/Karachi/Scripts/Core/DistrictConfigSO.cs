using UnityEngine;

namespace Karachi.Core
{
    [CreateAssetMenu(menuName = "Karachi/District Config", fileName = "District_")]
    public class DistrictConfigSO : ScriptableObject
    {
        public DistrictId id;
        public string displayName;
        public string urduName;
        public double spawnLat;
        public double spawnLng;
        public Vector3 spawnPosition;
        public float spawnHeadingRad;
        public Bounds bounds;
        [TextArea(2, 4)] public string description;
    }
}
