using System;
using Karachi.AI;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;

namespace Karachi.Gameplay
{
    public sealed class MissionManager : MonoBehaviour
    {
        public CityDatabaseSO cityDatabase;
        public Transform trackedPlayer;
        public SaveData Save { get; set; }

        public MissionSO ActiveMission { get; private set; }
        public int CheckpointIndex { get; private set; }
        public float TimeRemaining { get; private set; }
        public float ElapsedSeconds { get; private set; }

        public event Action<MissionSO, int> OnMissionCompleted;
        public event Action<MissionSO> OnMissionFailed;
        public event Action<MissionSO, int> OnCheckpointAdvanced;

        public void StartMission(string missionId)
        {
            if (cityDatabase == null) return;
            var found = cityDatabase.missions.Find(m => m != null && m.id == missionId);
            if (found == null || found.checkpoints == null || found.checkpoints.Length == 0) return;
            ActiveMission = found;
            CheckpointIndex = 0;
            TimeRemaining = found.timeLimitSeconds > 0f ? found.timeLimitSeconds : 999f;
            ElapsedSeconds = 0f;
            OnCheckpointAdvanced?.Invoke(ActiveMission, 0);
        }

        public void CancelMission()
        {
            ActiveMission = null;
            CheckpointIndex = 0;
        }

        private void Update()
        {
            if (ActiveMission == null || trackedPlayer == null) return;

            ElapsedSeconds += Time.deltaTime;
            if (ActiveMission.timeLimitSeconds > 0f)
            {
                TimeRemaining -= Time.deltaTime;
                if (TimeRemaining <= 0f)
                {
                    var failed = ActiveMission;
                    ActiveMission = null;
                    OnMissionFailed?.Invoke(failed);
                    return;
                }
            }

            var cp = ActiveMission.checkpoints[CheckpointIndex];
            float distXZ = Vector2.Distance(
                new Vector2(trackedPlayer.position.x, trackedPlayer.position.z),
                new Vector2(cp.unityPosition.x, cp.unityPosition.z)
            );
            if (distXZ <= Mathf.Max(6f, cp.radius))
            {
                CheckpointIndex++;
                if (CheckpointIndex >= ActiveMission.checkpoints.Length)
                {
                    var done = ActiveMission;
                    ActiveMission = null;
                    if (Save != null)
                    {
                        Save.money += done.reward;
                        if (!Save.completedMissions.Contains(done.id)) Save.completedMissions.Add(done.id);
                        Save.RecordBestTime(done.id, ElapsedSeconds);
                        SaveSystem.Save(Save);
                    }
                    OnMissionCompleted?.Invoke(done, done.reward);
                }
                else
                {
                    OnCheckpointAdvanced?.Invoke(ActiveMission, CheckpointIndex);
                }
            }
        }
    }

    public sealed class KarachiCameraRig : MonoBehaviour
    {
        public Transform target;
        public CameraPreset preset = CameraPreset.Chase;
        public float mouseSensitivity = 1.0f;
        public bool invertY;

        private float _yaw;
        private float _pitch = 16f;

        public void CyclePreset()
        {
            preset = (CameraPreset)(((int)preset + 1) % 4);
        }

        private void LateUpdate()
        {
            if (target == null) return;

            if (Input.GetMouseButton(1))
            {
                _yaw += Input.GetAxis("Mouse X") * 3.2f * mouseSensitivity;
                float dy = Input.GetAxis("Mouse Y") * 2.4f * mouseSensitivity * (invertY ? 1f : -1f);
                _pitch = Mathf.Clamp(_pitch + dy, -5f, 55f);
            }
            else
            {
                _yaw = Mathf.LerpAngle(_yaw, target.eulerAngles.y, Time.deltaTime * 4.5f);
            }

            (float dist, float height, float lookUp) = preset switch
            {
                CameraPreset.Wide => (10.5f, 4.2f, 1.4f),
                CameraPreset.Close => (4.4f, 2.0f, 1.1f),
                CameraPreset.Hood => (0.1f, 1.25f, 1.1f),
                _ => (7.0f, 2.8f, 1.2f)
            };

            Quaternion rot = Quaternion.Euler(_pitch, _yaw, 0f);
            Vector3 pivot = target.position + Vector3.up * lookUp;
            Vector3 desired = preset == CameraPreset.Hood
                ? target.position + target.forward * 0.65f + Vector3.up * height
                : pivot - (rot * Vector3.forward * dist) + Vector3.up * (height * 0.3f);

            transform.position = Vector3.Lerp(transform.position, desired, Time.deltaTime * 12f);
            transform.LookAt(pivot + (preset == CameraPreset.Hood ? target.forward * 25f : Vector3.zero));
        }
    }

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

    public sealed class StuntJumpTrigger : MonoBehaviour
    {
        public StuntJumpDef def;
        public SaveData save;
        public event Action<StuntJumpDef> OnStuntCompleted;

        private void OnTriggerEnter(Collider other)
        {
            var v = other.GetComponentInParent<KarachiVehicleController>();
            if (v == null || !v.isPlayerDriven || Mathf.Abs(v.ForwardSpeedMs) < 14f) return;
            if (save != null && !save.stuntJumpsDone.Contains(def.id))
            {
                save.stuntJumpsDone.Add(def.id);
                save.money += def.reward;
                SaveSystem.Save(save);
                OnStuntCompleted?.Invoke(def);
            }
        }
    }

    public sealed class SpeedTrapTrigger : MonoBehaviour
    {
        public SpeedTrapDef def;
        public SaveData save;
        public event Action<SpeedTrapDef, float> OnTrapTriggered;

        private void OnTriggerEnter(Collider other)
        {
            var v = other.GetComponentInParent<KarachiVehicleController>();
            if (v == null || !v.isPlayerDriven) return;
            float kmh = Mathf.Abs(v.ForwardSpeedMs) * 3.6f;
            if (kmh >= def.targetKmh)
            {
                if (save != null)
                {
                    save.RecordSpeedTrap(def.id, kmh);
                    save.money += def.reward;
                    SaveSystem.Save(save);
                }
                OnTrapTriggered?.Invoke(def, kmh);
            }
        }
    }

    public sealed class CashPickup : MonoBehaviour
    {
        public CashPickupDef def;
        public SaveData save;
        public event Action<CashPickupDef> OnCollected;

        private void Update() => transform.Rotate(Vector3.up, 75f * Time.deltaTime);

        private void OnTriggerEnter(Collider other)
        {
            if (other.GetComponentInParent<PlayerController>() == null &&
                other.GetComponentInParent<KarachiVehicleController>() == null) return;
            if (save != null && !save.pickupsCollected.Contains(def.id))
            {
                save.pickupsCollected.Add(def.id);
                save.money += def.amount;
                SaveSystem.Save(save);
            }
            OnCollected?.Invoke(def);
            gameObject.SetActive(false);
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
