using Karachi.Gameplay;
using UnityEngine;

namespace Karachi.AI
{
    /// <summary>
    /// Controls an individual Sindh Police interceptor cruiser following PoliceDirector tactical targets.
    /// </summary>
    public sealed class PoliceCruiserAI : MonoBehaviour
    {
        public PoliceDirector director;
        public int unitIndex;
        public bool isDisabled;
        public float turnSpeedDeg = 140f;
        public float acceleration = 14f;
        public Light redSirenLight;
        public Light blueSirenLight;

        public PoliceTacticalMode CurrentMode { get; private set; }
        public float CurrentSpeed { get; private set; }

        private void OnEnable()
        {
            if (director != null) director.RegisterCruiser(this);
        }

        private void OnDisable()
        {
            if (director != null) director.UnregisterCruiser(this);
        }

        private void Update()
        {
            if (director == null || director.playerTransform == null || director.wantedStars <= 0 || isDisabled)
            {
                SetSiren(false);
                return;
            }

            SetSiren(true);
            PlayerController player = director.playerController;
            bool inVehicle = player != null && player.InVehicle;
            float playerSpeed = 0f;
            if (player != null && player.CurrentVehicle != null && player.CurrentVehicle.Body != null)
                playerSpeed = player.CurrentVehicle.ForwardSpeedMs;
            else if (player != null && player.CurrentBoat != null && player.CurrentBoat.Body != null)
                playerSpeed = Vector3.Dot(player.CurrentBoat.Body.linearVelocity, player.CurrentBoat.transform.forward);

            var tier = PoliceDirector.GetTierConfig(director.wantedStars);
            var target = PoliceDirector.ComputePursuitTarget(
                unitIndex,
                transform.position,
                director.playerTransform.position,
                director.playerTransform.forward,
                playerSpeed,
                inVehicle,
                director.lastKnownPlayerPos,
                tier.searchRadius,
                director.suspectSpotted,
                tier.allowPit,
                Time.time
            );

            CurrentMode = target.mode;
            Vector3 toTarget = target.targetPos - transform.position;
            toTarget.y = 0f;
            if (toTarget.sqrMagnitude > 1f)
            {
                Quaternion look = Quaternion.LookRotation(toTarget.normalized, Vector3.up);
                transform.rotation = Quaternion.RotateTowards(transform.rotation, look, turnSpeedDeg * Time.deltaTime);
            }

            if (CurrentMode == PoliceTacticalMode.Roadblock && toTarget.sqrMagnitude < 25f)
            {
                CurrentSpeed = Mathf.MoveTowards(CurrentSpeed, 0f, acceleration * Time.deltaTime * 1.6f);
                Vector3 playerForward = director.playerTransform.forward;
                playerForward.y = 0f;
                if (playerForward.sqrMagnitude > 0.01f)
                {
                    Vector3 acrossRoad = Vector3.Cross(Vector3.up, playerForward.normalized);
                    Quaternion blockRotation = Quaternion.LookRotation(acrossRoad, Vector3.up);
                    transform.rotation = Quaternion.RotateTowards(
                        transform.rotation, blockRotation, turnSpeedDeg * Time.deltaTime);
                }
                return;
            }

            float targetSpeed = target.shouldBrake ? 0f : tier.cruiserMaxSpeedMs * target.speedScale;
            CurrentSpeed = Mathf.MoveTowards(CurrentSpeed, targetSpeed, acceleration * Time.deltaTime);
            transform.position += transform.forward * (CurrentSpeed * Time.deltaTime);
        }

        private void SetSiren(bool active)
        {
            if (!active)
            {
                if (redSirenLight != null) redSirenLight.enabled = false;
                if (blueSirenLight != null) blueSirenLight.enabled = false;
                return;
            }
            bool phase = Mathf.FloorToInt(Time.time * 7f) % 2 == 0;
            if (redSirenLight != null) redSirenLight.enabled = phase;
            if (blueSirenLight != null) blueSirenLight.enabled = !phase;
        }
    }
}
