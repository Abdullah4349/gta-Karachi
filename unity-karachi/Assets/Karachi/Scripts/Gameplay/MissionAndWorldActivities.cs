using System;
using Karachi.AI;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;

namespace Karachi.Gameplay
{
    public sealed class LifeStateManager : MonoBehaviour
    {
        public CityDatabaseSO cityDatabase;
        public PlayerController player;
        public PoliceDirector police;
        public LifeState State { get; private set; } = LifeState.Alive;
        public string LastFacilityName { get; private set; }
        public event Action<LifeState, string> OnLifeStateChanged;

        public void TriggerWasted()
        {
            if (State != LifeState.Alive) return;
            State = LifeState.Wasted;
            var hosp = cityDatabase != null
                ? cityDatabase.GetNearestRespawn(player.transform.position, true)
                : new RespawnPointDef { name = "Civil Hospital Saddar", unityPosition = Vector3.zero };
            LastFacilityName = hosp.name;
            OnLifeStateChanged?.Invoke(State, hosp.name);
            Invoke(nameof(RespawnNow), 2.5f);
        }

        public void TriggerBusted()
        {
            if (State != LifeState.Alive) return;
            State = LifeState.Busted;
            var thana = cityDatabase != null
                ? cityDatabase.GetNearestRespawn(player.transform.position, false)
                : new RespawnPointDef { name = "Preedy Police Station", unityPosition = Vector3.zero };
            LastFacilityName = thana.name;
            OnLifeStateChanged?.Invoke(State, thana.name);
            Invoke(nameof(RespawnNow), 2.5f);
        }

        private void RespawnNow()
        {
            bool wasWasted = State == LifeState.Wasted;
            var dest = cityDatabase != null
                ? cityDatabase.GetNearestRespawn(player.transform.position, wasWasted)
                : new RespawnPointDef { name = "Empress Market", unityPosition = Vector3.zero };
            if (player != null)
            {
                if (player.InVehicle) player.ExitVehicle();
                player.transform.position = dest.unityPosition + Vector3.up * 0.5f;
                player.health = 100f;
            }
            if (police != null) police.ClearWanted();
            State = LifeState.Alive;
            OnLifeStateChanged?.Invoke(State, dest.name);
        }
    }

    public sealed class RepairBay : MonoBehaviour
    {
        public int repairCost = 250;
        public SaveData save;
        public event Action<int> OnRepaired;

        private void OnTriggerEnter(Collider other)
        {
            var v = other.GetComponentInParent<KarachiVehicleController>();
            if (v == null || !v.isPlayerDriven || v.Damage <= 0.05f) return;
            if (save == null || save.money >= repairCost)
            {
                if (save != null) { save.money -= repairCost; SaveSystem.Save(save); }
                v.Repair();
                OnRepaired?.Invoke(repairCost);
            }
        }
    }
}
