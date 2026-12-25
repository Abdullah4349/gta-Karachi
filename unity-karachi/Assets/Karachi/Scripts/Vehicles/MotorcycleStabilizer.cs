using UnityEngine;

namespace Karachi.Vehicles
{
    /// <summary>
    /// Gyroscopic upright stabilizer and speed-dependent counter-steer lean for CD-70 and YBR-125 motorcycles.
    /// </summary>
    [RequireComponent(typeof(Rigidbody), typeof(KarachiVehicleController))]
    public sealed class MotorcycleStabilizer : MonoBehaviour
    {
        public Transform visualTiltRoot;
        public float uprightKp = 42f;
        public float uprightKd = 9f;

        private Rigidbody _rb;
        private KarachiVehicleController _vehicle;
        private float _currentLean;

        private void Awake()
        {
            _rb = GetComponent<Rigidbody>();
            _vehicle = GetComponent<KarachiVehicleController>();
        }

        private void FixedUpdate()
        {
            if (_vehicle.profile == null || _vehicle.profile.bikeLeanMaxRad <= 0.01f) return;

            float steer = (_vehicle.isPlayerDriven && _vehicle.inputAdapter != null) ? _vehicle.inputAdapter.Steer : 0f;
            float speedFactor = Mathf.Clamp01(Mathf.Abs(_vehicle.ForwardSpeedMs) / 14f);
            float targetLeanRad = -steer * _vehicle.profile.bikeLeanMaxRad * speedFactor;
            _currentLean = Mathf.Lerp(_currentLean, targetLeanRad, Time.fixedDeltaTime * 7.5f);

            // Keep physics collider upright while tilting visual hierarchy realistically
            Vector3 desiredUp = Quaternion.AngleAxis(0f, transform.forward) * Vector3.up;
            Vector3 axis = Vector3.Cross(transform.up, desiredUp);
            _rb.AddTorque(axis * (uprightKp * _rb.mass * 0.1f) - _rb.angularVelocity * (uprightKd * _rb.mass * 0.04f), ForceMode.Force);

            if (visualTiltRoot != null)
            {
                visualTiltRoot.localRotation = Quaternion.Euler(0f, 0f, _currentLean * Mathf.Rad2Deg);
            }
        }
    }
}
