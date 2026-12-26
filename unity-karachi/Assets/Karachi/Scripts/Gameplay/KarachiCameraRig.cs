using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Smooth third-person camera rig for on-foot and vehicle targets.
    /// Position and rotation are both smoothed in LateUpdate to avoid visible
    /// stepping when following interpolated Rigidbody motion.
    /// </summary>
    public sealed class KarachiCameraRig : MonoBehaviour
    {
        [Header("Target")]
        public Transform target;
        public CameraPreset preset = CameraPreset.Chase;

        [Header("Camera Input")]
        public float mouseSensitivity = 1.0f;
        public bool invertY;

        [Header("Follow Smoothing")]
        [Min(0.01f)] public float positionSmoothTime = 0.08f;
        [Min(0.01f)] public float yawSmoothTime = 0.14f;
        [Min(0.1f)] public float rotationSmoothSpeed = 12f;
        [Min(1f)] public float maxFollowSpeed = 120f;

        private float _yaw;
        private float _pitch = 16f;
        private float _yawVelocity;
        private Vector3 _positionVelocity;
        private Transform _lastTarget;

        public void CyclePreset()
        {
            preset = (CameraPreset)(((int)preset + 1) % 4);
        }

        public void SetTarget(Transform newTarget)
        {
            target = newTarget;
            _lastTarget = null;
            _positionVelocity = Vector3.zero;
            _yawVelocity = 0f;

            if (target != null)
            {
                _yaw = target.eulerAngles.y;
            }
        }

        private void LateUpdate()
        {
            if (target == null)
            {
                _lastTarget = null;
                return;
            }

            // Reset the follow state when switching between the player and a vehicle.
            if (_lastTarget != target)
            {
                _lastTarget = target;
                _positionVelocity = Vector3.zero;
                _yawVelocity = 0f;
                _yaw = target.eulerAngles.y;
            }

            float dt = Time.deltaTime;
            if (dt <= 0f) return;

            if (Input.GetMouseButton(1))
            {
                _yaw += Input.GetAxis("Mouse X") * 3.2f * mouseSensitivity;
                float dy = Input.GetAxis("Mouse Y") * 2.4f * mouseSensitivity * (invertY ? 1f : -1f);
                _pitch = Mathf.Clamp(_pitch + dy, -5f, 55f);
            }
            else
            {
                _yaw = Mathf.SmoothDampAngle(
                    _yaw,
                    target.eulerAngles.y,
                    ref _yawVelocity,
                    Mathf.Max(0.02f, yawSmoothTime),
                    Mathf.Infinity,
                    dt);
            }

            (float dist, float height, float lookUp) = preset switch
            {
                CameraPreset.Wide => (10.5f, 4.2f, 1.4f),
                CameraPreset.Close => (4.4f, 2.0f, 1.1f),
                CameraPreset.Hood => (0.1f, 1.25f, 1.1f),
                _ => (7.0f, 2.8f, 1.2f)
            };

            Quaternion orbitRotation = Quaternion.Euler(_pitch, _yaw, 0f);
            Vector3 pivot = target.position + Vector3.up * lookUp;
            Vector3 desiredPosition = preset == CameraPreset.Hood
                ? target.position + target.forward * 0.65f + Vector3.up * height
                : pivot - (orbitRotation * Vector3.forward * dist) + Vector3.up * (height * 0.3f);

            transform.position = Vector3.SmoothDamp(
                transform.position,
                desiredPosition,
                ref _positionVelocity,
                Mathf.Max(0.02f, positionSmoothTime),
                maxFollowSpeed,
                dt);

            Vector3 lookPoint = pivot + (preset == CameraPreset.Hood ? target.forward * 25f : Vector3.zero);

            // Build orientation from the same ideal camera pose as desiredPosition.
            // Using the lagging current position here makes the look direction swing
            // differently from the chase offset during continuous vehicle turns.
            Vector3 desiredLookDirection = lookPoint - desiredPosition;

            if (desiredLookDirection.sqrMagnitude > 0.0001f)
            {
                Quaternion desiredRotation = Quaternion.LookRotation(desiredLookDirection, Vector3.up);
                float rotationBlend = 1f - Mathf.Exp(-rotationSmoothSpeed * dt);
                transform.rotation = Quaternion.Slerp(transform.rotation, desiredRotation, rotationBlend);
            }
        }
    }
}
