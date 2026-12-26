using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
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
}
