using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Smooth third-person camera rig for on-foot and vehicle targets.
    /// Includes a keyboard control guide and camera preset cycling.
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

        [Header("Controls Help")]
        public bool showControlsOnStart = true;
        public KeyCode controlsToggleKey = KeyCode.F1;
        public KeyCode cameraCycleKey = KeyCode.C;

        private float _yaw;
        private float _pitch = 16f;
        private float _yawVelocity;
        private Vector3 _positionVelocity;
        private Transform _lastTarget;
        private bool _showControls;

        private void Awake()
        {
            _showControls = showControlsOnStart;
        }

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
            if (Input.GetKeyDown(controlsToggleKey))
            {
                _showControls = !_showControls;
            }

            if (Input.GetKeyDown(cameraCycleKey))
            {
                CyclePreset();
            }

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
            // This keeps the chase offset and camera look direction synchronized through turns.
            Vector3 desiredLookDirection = lookPoint - desiredPosition;

            if (desiredLookDirection.sqrMagnitude > 0.0001f)
            {
                Quaternion desiredRotation = Quaternion.LookRotation(desiredLookDirection, Vector3.up);
                float rotationBlend = 1f - Mathf.Exp(-rotationSmoothSpeed * dt);
                transform.rotation = Quaternion.Slerp(transform.rotation, desiredRotation, rotationBlend);
            }
        }

        private void OnGUI()
        {
            if (!_showControls) return;

            const float panelWidth = 326f;
            const float panelHeight = 326f;
            float scale = Mathf.Clamp(Screen.width / 1500f, 0.78f, 1f);
            Rect panel = new Rect(16f, 16f, panelWidth * scale, panelHeight * scale);

            Color previousColor = GUI.color;
            GUI.color = new Color(0.035f, 0.045f, 0.06f, 0.93f);
            GUI.Box(panel, GUIContent.none);
            GUI.color = previousColor;

            GUI.BeginGroup(new Rect(panel.x + 14f * scale, panel.y + 10f * scale,
                panel.width - 28f * scale, panel.height - 20f * scale));

            GUIStyle heading = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(16f * scale),
                fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(1f, 0.48f, 0.12f) }
            };
            GUIStyle section = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(11f * scale),
                fontStyle = FontStyle.Bold,
                normal = { textColor = new Color(1f, 0.72f, 0.40f) }
            };
            GUIStyle line = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.RoundToInt(11f * scale),
                normal = { textColor = Color.white }
            };

            float y = 0f;
            float lineHeight = 17f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 22f * scale), "KARACHI STREETS  |  CONTROLS", heading);
            y += 25f * scale;

            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "ON FOOT", section);
            y += lineHeight;
            DrawControlLine(line, scale, ref y, "W A S D / Arrows", "Move");
            DrawControlLine(line, scale, ref y, "Left Shift", "Sprint");
            DrawControlLine(line, scale, ref y, "Space", "Jump");
            DrawControlLine(line, scale, ref y, "E", "Enter / exit nearby vehicle");

            y += 4f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "DRIVING", section);
            y += lineHeight;
            DrawControlLine(line, scale, ref y, "W", "Accelerate");
            DrawControlLine(line, scale, ref y, "S", "Brake / reverse");
            DrawControlLine(line, scale, ref y, "A / D", "Steer left / right");
            DrawControlLine(line, scale, ref y, "Space", "Handbrake");
            DrawControlLine(line, scale, ref y, "Left Shift", "Boost");
            DrawControlLine(line, scale, ref y, "H", "Horn");
            DrawControlLine(line, scale, ref y, "R", "Recover flipped vehicle");

            y += 4f * scale;
            GUI.Label(new Rect(0f, y, 280f * scale, 18f * scale), "CAMERA", section);
            y += lineHeight;
            DrawControlLine(line, scale, ref y, "Hold Right Mouse + Move", "Look around");
            DrawControlLine(line, scale, ref y, "C", "Cycle camera view (" + preset + ")");
            DrawControlLine(line, scale, ref y, "F1", "Show / hide this guide");

            GUI.EndGroup();
        }

        private static void DrawControlLine(GUIStyle style, float scale, ref float y, string key, string action)
        {
            const float rowHeight = 17f;
            GUI.Label(new Rect(0f, y, 142f * scale, rowHeight * scale), key, style);
            GUI.Label(new Rect(145f * scale, y, 160f * scale, rowHeight * scale), action, style);
            y += rowHeight * scale;
        }
    }
}
