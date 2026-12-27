using Karachi.Vehicles;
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

        private Vector3 _homePosition;
        private Quaternion _homeRotation;

        private void Awake()
        {
            _homePosition = transform.position;
            _homeRotation = transform.rotation;
        }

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
            if (director == null || isDisabled)
            {
                SetSiren(false);
                return;
            }

            if (director.wantedStars <= 0)
            {
                SetSiren(false);
                if (CurrentMode == PoliceTacticalMode.Roadblock)
                {
                    Vector3 homeOffset = _homePosition - transform.position;
                    homeOffset.y = 0f;
                    if (homeOffset.sqrMagnitude > 1.5f)
                    {
                        Quaternion homeHeading = Quaternion.LookRotation(homeOffset.normalized, Vector3.up);
                        transform.rotation = Quaternion.RotateTowards(
                            transform.rotation, homeHeading, turnSpeedDeg * Time.deltaTime);
                        transform.position = Vector3.MoveTowards(
                            transform.position, _homePosition, Mathf.Max(4f, CurrentSpeed) * Time.deltaTime);
                    }
                    else
                    {
                        transform.SetPositionAndRotation(_homePosition, _homeRotation);
                        CurrentMode = PoliceTacticalMode.Intercept;
                        CurrentSpeed = 0f;
                    }
                }
                else
                {
                    CurrentSpeed = 0f;
                }
                return;
            }

            if (director.playerTransform == null)
            {
                SetSiren(false);
                return;
            }

            SetSiren(true);
            // The player character is parented to its driven vehicle/boat while seated.
            // Resolve from the transform hierarchy so the AI assembly does not depend on Gameplay.
            Transform playerRoot = director.playerTransform;
            KarachiVehicleController currentVehicle = playerRoot != null
                ? playerRoot.GetComponentInParent<KarachiVehicleController>(true)
                : null;
            BoatBuoyancyController currentBoat = playerRoot != null
                ? playerRoot.GetComponentInParent<BoatBuoyancyController>(true)
                : null;
            bool inVehicle = currentVehicle != null || currentBoat != null;
            float playerSpeed = 0f;
            if (currentVehicle != null && currentVehicle.Body != null)
                playerSpeed = currentVehicle.ForwardSpeedMs;
            else if (currentBoat != null && currentBoat.Body != null)
                playerSpeed = Vector3.Dot(currentBoat.Body.linearVelocity, currentBoat.transform.forward);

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
