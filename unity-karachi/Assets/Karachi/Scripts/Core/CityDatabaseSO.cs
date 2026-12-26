using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Core
{
    [CreateAssetMenu(menuName = "Karachi/City Database", fileName = "KarachiCityDatabase")]
    public class CityDatabaseSO : ScriptableObject
    {
        public List<DistrictConfigSO> districts = new List<DistrictConfigSO>();
        public List<MissionSO> missions = new List<MissionSO>();
        public KarachiNeighborhoodDef[] neighborhoods;
        public NpcContactDef[] npcContacts;
        public CashPickupDef[] cashPickups;
        public MapLandmarkDef[] landmarks;
        public StuntJumpDef[] stuntJumps;
        public SpeedTrapDef[] speedTraps;
        public RespawnPointDef[] hospitalRespawns;
        public RespawnPointDef[] thanaRespawns;

        public DistrictId GetDistrictAt(Vector3 worldPos)
        {
            DistrictId best = DistrictId.Saddar;
            float bestDistSq = float.MaxValue;
            foreach (var d in districts)
            {
                if (d == null) continue;
                float dx = d.spawnPosition.x - worldPos.x;
                float dz = d.spawnPosition.z - worldPos.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < bestDistSq)
                {
                    bestDistSq = d2;
                    best = d.id;
                }
            }
            return best;
        }

        public KarachiNeighborhoodDef FindNearestNeighborhood(Vector3 worldPos, out float distanceMeters)
        {
            distanceMeters = 0f;
            if (neighborhoods == null || neighborhoods.Length == 0)
            {
                return new KarachiNeighborhoodDef { id = "saddar", name = "Saddar", urdu = "صدر" };
            }
            int bestIdx = 0;
            float bestDistSq = float.MaxValue;
            for (int i = 0; i < neighborhoods.Length; i++)
            {
                float dx = neighborhoods[i].unityPosition.x - worldPos.x;
                float dz = neighborhoods[i].unityPosition.z - worldPos.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < bestDistSq)
                {
                    bestDistSq = d2;
                    bestIdx = i;
                }
            }
            distanceMeters = Mathf.Sqrt(bestDistSq);
            return neighborhoods[bestIdx];
        }

        public RespawnPointDef GetNearestRespawn(Vector3 worldPos, bool hospital)
        {
            var pool = hospital ? hospitalRespawns : thanaRespawns;
            if (pool == null || pool.Length == 0)
            {
                return new RespawnPointDef { id = "default", name = "Empress Market", unityPosition = Vector3.zero };
            }
            int best = 0;
            float bestDistSq = float.MaxValue;
            for (int i = 0; i < pool.Length; i++)
            {
                float dx = pool[i].unityPosition.x - worldPos.x;
                float dz = pool[i].unityPosition.z - worldPos.z;
                float d2 = dx * dx + dz * dz;
                if (d2 < bestDistSq)
                {
                    bestDistSq = d2;
                    best = i;
                }
            }
            return pool[best];
        }
    }
}
