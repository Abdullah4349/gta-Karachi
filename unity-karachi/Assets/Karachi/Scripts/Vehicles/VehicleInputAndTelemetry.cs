using System;
using Karachi.Core;
using UnityEngine;

namespace Karachi.Vehicles
{
    [Serializable]
    public struct VehicleTelemetry
    {
        public string gearLabel;
        public float rpm;
        public float redlineRpm;
        public float speedKmh;
        public bool absActive;
        public bool tcActive;
        public bool handbrakeActive;
        public float driftAngleDeg;
        public float rollDeg;
        public float pitchDeg;
        public float[] wheelCompressions;
        public float damage;
        public bool isFlipped;
        public float lastImpactImpulse;
    }

    /// <summary>
    /// Cross-platform vehicle input bridge accepting keyboard/gamepad OR mobile virtual touch controls.
    /// </summary>
    public sealed class VehicleInputAdapter : MonoBehaviour
    {
        public float Throttle { get; private set; }
        public float Brake { get; private set; }
        public float Steer { get; private set; }
        public bool Handbrake { get; private set; }
        public bool Boost { get; private set; }
        public bool Horn { get; private set; }
        public bool FlipRecoverPressed { get; private set; }

        public bool UseVirtualTouch { get; set; }
        public VirtualInputState VirtualInput { get; set; }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive)
            {
                Throttle = 0f;
                Brake = 0f;
                Steer = 0f;
                Handbrake = false;
                Boost = false;
                Horn = false;
                FlipRecoverPressed = false;
                return;
            }

            if (UseVirtualTouch)
            {
                Throttle = VirtualInput.throttleAmount > 0f ? VirtualInput.throttleAmount : (VirtualInput.throttle ? 1f : Mathf.Max(0f, VirtualInput.moveY));
                Brake = VirtualInput.brakeAmount > 0f ? VirtualInput.brakeAmount : (VirtualInput.brake ? 1f : Mathf.Max(0f, -VirtualInput.moveY));
                float btnSteer = (VirtualInput.steerRight ? 1f : 0f) - (VirtualInput.steerLeft ? 1f : 0f);
                Steer = Mathf.Abs(VirtualInput.moveX) > 0.05f ? Mathf.Clamp(VirtualInput.moveX, -1f, 1f) : btnSteer;
                Handbrake = VirtualInput.handbrake;
                Boost = VirtualInput.boost;
                Horn = VirtualInput.horn;
                FlipRecoverPressed = false;
                return;
            }

            // Default Unity legacy/axis-safe polling (swap to generated InputActions asset once bound in Editor)
            float v = Input.GetAxisRaw("Vertical");
            float h = Input.GetAxisRaw("Horizontal");
            Throttle = Mathf.Max(0f, v);
            Brake = Mathf.Max(0f, -v);
            Steer = Mathf.Clamp(h, -1f, 1f);
            Handbrake = Input.GetKey(KeyCode.Space);
            Boost = Input.GetKey(KeyCode.LeftShift);
            Horn = Input.GetKey(KeyCode.H);
            FlipRecoverPressed = Input.GetKeyDown(KeyCode.R);
        }
    }
}
