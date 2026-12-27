using System;
using Karachi.Core;
using Karachi.WorldStreaming;
using UnityEngine;

namespace Karachi.Vehicles
{
    /// <summary>
    /// Production Unity PhysX WheelCollider vehicle controller implementing:
    /// Ackermann steering, automatic gearbox + torque curve, ABS/TC, handbrake drift,
    /// anti-roll bars, surface/rain grip scaling, damage tracking, and flip recovery.
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    public sealed class KarachiVehicleController : MonoBehaviour
    {
        [Header("Configuration")]
        public VehicleProfileSO profile;
        public WheelCollider[] wheelColliders;
        public Transform[] wheelVisuals;
        public VehicleInputAdapter inputAdapter;
        public KarachiSkyController skyController;
        public bool isPlayerDriven;

        [Header("Runtime Tuning")]
        [HideInInspector] public float antiRollStiffness = 3800f;
        [HideInInspector] public float boostForceMultiplier = 1.45f;
        [HideInInspector] public float wetGripPenalty = 0.76f;

        public Rigidbody Body { get; private set; }
        public VehicleTelemetry Telemetry { get; private set; }
        public float ForwardSpeedMs { get; private set; }
        public int CurrentGear { get; private set; } = 1; // -1 = R, 1..N = forward
        public float CurrentRpm { get; private set; }
        public SurfaceType CurrentSurface { get; private set; } = SurfaceType.Asphalt;
        public float Damage { get; private set; }
        public bool IsFlipped { get; private set; }

        private float _shiftCooldown;
        private float _lastImpact;
        private float _steerSmoothed;
        private float[] _compressions = Array.Empty<float>();

        private void Awake()
        {
            Body = GetComponent<Rigidbody>();
            if (inputAdapter == null) inputAdapter = GetComponent<VehicleInputAdapter>();
            ApplyProfile();
        }

        public void ApplyProfile()
        {
            if (profile == null) return;
            Body.mass = profile.massKg;
            Body.centerOfMass = new Vector3(0f, profile.centerOfMassY, 0f);
            Body.linearDamping = profile.linearDamping;
            Body.angularDamping = profile.angularDamping;
            Body.interpolation = RigidbodyInterpolation.Interpolate;
            CurrentRpm = profile.idleRpm;

            if (wheelColliders != null && wheelColliders.Length > 0)
            {
                _compressions = new float[wheelColliders.Length];
                for (int i = 0; i < wheelColliders.Length; i++)
                {
                    var wc = wheelColliders[i];
                    if (wc == null) continue;
                    if (profile.wheels != null && i < profile.wheels.Length)
                    {
                        wc.radius = profile.wheels[i].radius;
                        wc.suspensionDistance = profile.wheels[i].suspensionDistance;
                    }
                    var spring = wc.suspensionSpring;
                    spring.spring = profile.suspensionStiffness * profile.massKg * profile.suspensionSpringMassFactor;
                    spring.damper = profile.suspensionCompression * profile.massKg * profile.suspensionDamperMassFactor;
                    spring.targetPosition = 0.5f;
                    wc.suspensionSpring = spring;
                }
            }
        }

        private void LateUpdate()
        {
            // WheelCollider simulation runs on the fixed physics clock. Synchronize visual
            // wheels during the render frame so they do not visibly step between physics ticks.
            if (wheelColliders == null || wheelVisuals == null) return;

            int count = Mathf.Min(wheelColliders.Length, wheelVisuals.Length);
            for (int i = 0; i < count; i++)
            {
                WheelCollider wheel = wheelColliders[i];
                Transform visual = wheelVisuals[i];
                if (wheel == null || visual == null) continue;

                wheel.GetWorldPose(out Vector3 wheelPosition, out Quaternion wheelRotation);
                visual.SetPositionAndRotation(wheelPosition, wheelRotation);
            }
        }

        private void FixedUpdate()
        {
            if (profile == null || profile.category == VehicleCategory.Boat) return;
            if (wheelColliders == null || wheelColliders.Length == 0) return;

            float throttle = (isPlayerDriven && inputAdapter != null) ? inputAdapter.Throttle : 0f;
            float brake = (isPlayerDriven && inputAdapter != null) ? inputAdapter.Brake : 0f;
            float rawSteer = (isPlayerDriven && inputAdapter != null) ? inputAdapter.Steer : 0f;
            bool handbrake = (isPlayerDriven && inputAdapter != null) && inputAdapter.Handbrake;
            bool boost = (isPlayerDriven && inputAdapter != null) && inputAdapter.Boost;

            if (isPlayerDriven && inputAdapter != null && inputAdapter.FlipRecoverPressed && IsFlipped)
            {
                RecoverFlip();
            }

            ForwardSpeedMs = Vector3.Dot(Body.linearVelocity, transform.forward);
            float absSpeed = Mathf.Abs(ForwardSpeedMs);

            // Reverse vs forward brake intent
            float motorInput = throttle;
            float brakeInput = brake;
            if (ForwardSpeedMs < 1.5f && brake > 0.1f && throttle < 0.1f)
            {
                CurrentGear = -1;
                motorInput = -brake;
                brakeInput = 0f;
            }
            else if (CurrentGear == -1 && throttle > 0.1f)
            {
                CurrentGear = 1;
            }

            // Smooth steering slightly tightened at highway speeds
            float speedSteerScale = Mathf.Lerp(1.0f, profile.highSpeedSteeringFactor,
                Mathf.Clamp01(absSpeed / Mathf.Max(10f, profile.maxSpeedMs)));
            float damageSteeringScale = Mathf.Lerp(1f, 0.72f, Damage);
            _steerSmoothed = Mathf.MoveTowards(_steerSmoothed, rawSteer * speedSteerScale * damageSteeringScale,
                Time.fixedDeltaTime * profile.steeringResponse);

            UpdateGearboxAndRpm(absSpeed);

            float rpmRatio = Mathf.Clamp01(CurrentRpm / Mathf.Max(1000f, profile.redlineRpm));
            float torqueMult = VehicleProfileSO.SampleTorqueCurve(rpmRatio);
            float forwardGearRatio = profile.gearRatios != null && profile.gearRatios.Length > 0
                ? profile.gearRatios[Mathf.Clamp(CurrentGear - 1, 0, profile.gearRatios.Length - 1)]
                : 1f;
            float gearRatio = CurrentGear < 0 ? profile.reverseRatio : forwardGearRatio;

            // Collision damage progressively reduces delivered engine torque.
            float damageTorqueScale = Mathf.Lerp(1f, 0.58f, Damage);
            float totalWheelTorque = motorInput * profile.enginePeakTorqueNm * gearRatio *
                profile.finalDrive * torqueMult * profile.engineTorqueDelivery * damageTorqueScale;
            if (boost && motorInput > 0.1f && absSpeed < profile.maxSpeedMs * 1.18f)
            {
                totalWheelTorque *= profile.boostForceMultiplier;
            }
            if (absSpeed >= profile.maxSpeedMs * (boost ? 1.18f : 1.0f) && Mathf.Sign(motorInput) == Mathf.Sign(ForwardSpeedMs))
            {
                totalWheelTorque = 0f;
            }

            float wetness = skyController != null ? skyController.RainWetness : 0f;
            float surfaceGrip = CurrentSurface == SurfaceType.Sand ? 0.68f : (CurrentSurface == SurfaceType.Offroad ? 0.80f : 1.0f);
            float gripScale = surfaceGrip * Mathf.Lerp(1.0f, profile.wetGripPenalty, wetness);

            bool absTriggered = false;
            bool tcTriggered = false;
            int drivenCount = 0;
            for (int i = 0; i < wheelColliders.Length; i++)
            {
                if (profile.wheels != null && i < profile.wheels.Length && profile.wheels[i].isDriven) drivenCount++;
            }
            drivenCount = Mathf.Max(1, drivenCount);

            float steerDeg = _steerSmoothed * profile.maxSteerAngleDeg;

            for (int i = 0; i < wheelColliders.Length; i++)
            {
                var wc = wheelColliders[i];
                if (wc == null) continue;
                bool hasSpec = profile.wheels != null && i < profile.wheels.Length;
                bool isSteered = hasSpec ? profile.wheels[i].isSteered : i < 2;
                bool isDriven = hasSpec ? profile.wheels[i].isDriven : (profile.driveType == DriveType.Fwd ? i < 2 : i >= 2);
                bool isFront = hasSpec ? profile.wheels[i].isFront : i < 2;
                bool isLeft = hasSpec && profile.wheels[i].localPosition.x < -0.05f;

                if (isSteered)
                {
                    float ackermann = 1f;
                    if (profile.ackermannFactor > 0.01f && Mathf.Abs(_steerSmoothed) > 0.02f)
                    {
                        bool inner = (rawSteer > 0f && !isLeft) || (rawSteer < 0f && isLeft);
                        ackermann = inner ? (1f + profile.ackermannFactor * 0.25f) : (1f - profile.ackermannFactor * 0.2f);
                    }
                    wc.steerAngle = steerDeg * ackermann;
                }

                float appliedMotor = isDriven ? (totalWheelTorque / drivenCount) : 0f;
                float appliedBrake = brakeInput * profile.maxBrakeForce * profile.brakeTorqueMultiplier;
                if (handbrake && !isFront)
                {
                    appliedBrake = Mathf.Max(appliedBrake, profile.handbrakeForce * profile.handbrakeTorqueMultiplier);
                }

                bool grounded = wc.GetGroundHit(out var hit);
                if (grounded)
                {
                    float ratio = Mathf.Clamp01((-wc.transform.InverseTransformPoint(hit.point).y - wc.radius) / Mathf.Max(0.05f, wc.suspensionDistance));
                    if (i < _compressions.Length) _compressions[i] = 1f - ratio;

                    // Simple ABS modulation
                    if (profile.hasAbs && brakeInput > 0.5f && Mathf.Abs(hit.forwardSlip) > profile.absSlipThreshold)
                    {
                        appliedBrake *= profile.absBrakeReduction;
                        absTriggered = true;
                    }
                    // Simple Traction Control modulation
                    if (profile.hasTractionControl && isDriven && Mathf.Abs(hit.forwardSlip) > profile.tractionSlipThreshold)
                    {
                        appliedMotor *= profile.tractionTorqueReduction;
                        tcTriggered = true;
                    }
                }
                else if (i < _compressions.Length)
                {
                    _compressions[i] = 0f;
                }

                wc.motorTorque = appliedMotor;
                wc.brakeTorque = appliedBrake;

                // Dynamic tire friction curves
                var fwd = wc.forwardFriction;
                fwd.stiffness = profile.frictionSlip * profile.forwardFrictionMultiplier * gripScale;
                wc.forwardFriction = fwd;

                var side = wc.sidewaysFriction;
                float hbDrift = (handbrake && !isFront) ? profile.handbrakeSideGripMultiplier : 1.0f;
                side.stiffness = profile.sideFrictionStiffness * profile.sidewaysFrictionMultiplier * gripScale * hbDrift;
                wc.sidewaysFriction = side;

            }

            // Anti-roll bar stabilization for 4-wheel vehicles
            if (wheelColliders.Length == 4)
            {
                ApplyAntiRoll(wheelColliders[0], wheelColliders[1]);
                ApplyAntiRoll(wheelColliders[2], wheelColliders[3]);
            }

            // Extra gentle engine braking when coasting
            if (Mathf.Abs(motorInput) < 0.05f && absSpeed > 0.5f)
            {
                Body.AddForce(-transform.forward * (Mathf.Sign(ForwardSpeedMs) * profile.engineBrakeStrength * profile.massKg * profile.engineBrakeMassMultiplier));
            }

            Vector3 euler = transform.localEulerAngles;
            float roll = Mathf.DeltaAngle(0f, euler.z);
            float pitch = Mathf.DeltaAngle(0f, euler.x);
            IsFlipped = Vector3.Dot(transform.up, Vector3.up) < 0.25f && absSpeed < 3.5f;

            float driftAngle = 0f;
            if (absSpeed > 2.5f)
            {
                Vector3 velFlat = new Vector3(Body.linearVelocity.x, 0f, Body.linearVelocity.z).normalized;
                Vector3 fwdFlat = new Vector3(transform.forward.x, 0f, transform.forward.z).normalized;
                driftAngle = Vector3.SignedAngle(fwdFlat, velFlat, Vector3.up);
            }

            Telemetry = new VehicleTelemetry
            {
                gearLabel = CurrentGear < 0 ? "R" : CurrentGear.ToString(),
                rpm = CurrentRpm,
                redlineRpm = profile.redlineRpm,
                speedKmh = absSpeed * 3.6f,
                absActive = absTriggered,
                tcActive = tcTriggered,
                handbrakeActive = handbrake,
                driftAngleDeg = driftAngle,
                rollDeg = roll,
                pitchDeg = pitch,
                wheelCompressions = _compressions,
                damage = Damage,
                isFlipped = IsFlipped,
                lastImpactImpulse = _lastImpact
            };

            _lastImpact = Mathf.MoveTowards(_lastImpact, 0f, Time.fixedDeltaTime * 50f);
        }

        private void UpdateGearboxAndRpm(float absSpeed)
        {
            if (_shiftCooldown > 0f) _shiftCooldown -= Time.fixedDeltaTime;
            int maxGear = profile.gearRatios != null ? Mathf.Max(1, profile.gearRatios.Length) : 1;
            float wheelR = (profile.wheels != null && profile.wheels.Length > 0) ? profile.wheels[0].radius : 0.31f;
            float wheelRpm = (absSpeed / Mathf.Max(0.15f, 2f * Mathf.PI * wheelR)) * 60f;
            float ratio = CurrentGear < 0
                ? profile.reverseRatio
                : (profile.gearRatios != null && profile.gearRatios.Length > 0
                    ? profile.gearRatios[Mathf.Clamp(CurrentGear - 1, 0, maxGear - 1)]
                    : 1f);

            float rawRpm = wheelRpm * ratio * profile.finalDrive;
            CurrentRpm = Mathf.Lerp(CurrentRpm, Mathf.Clamp(rawRpm, profile.idleRpm, profile.redlineRpm), Time.fixedDeltaTime * 9f);

            if (CurrentGear >= 1 && _shiftCooldown <= 0f)
            {
                if (CurrentRpm > profile.redlineRpm * 0.90f && CurrentGear < maxGear)
                {
                    CurrentGear++;
                    _shiftCooldown = 0.28f;
                }
                else if (CurrentRpm < profile.redlineRpm * 0.36f && CurrentGear > 1)
                {
                    CurrentGear--;
                    _shiftCooldown = 0.24f;
                }
            }
        }

        private void ApplyAntiRoll(WheelCollider left, WheelCollider right)
        {
            if (left == null || right == null) return;
            float travelL = 1f, travelR = 1f;
            bool gL = left.GetGroundHit(out var hitL);
            bool gR = right.GetGroundHit(out var hitR);
            if (gL) travelL = (-left.transform.InverseTransformPoint(hitL.point).y - left.radius) / Mathf.Max(0.05f, left.suspensionDistance);
            if (gR) travelR = (-right.transform.InverseTransformPoint(hitR.point).y - right.radius) / Mathf.Max(0.05f, right.suspensionDistance);
            float stiffness = profile != null ? profile.antiRollStiffness : antiRollStiffness;
            float antiRollForce = (travelL - travelR) * stiffness;
            if (gL) Body.AddForceAtPosition(left.transform.up * -antiRollForce, left.transform.position);
            if (gR) Body.AddForceAtPosition(right.transform.up * antiRollForce, right.transform.position);
        }

        public void RecoverFlip()
        {
            transform.position += Vector3.up * 1.1f;
            transform.rotation = Quaternion.Euler(0f, transform.eulerAngles.y, 0f);
            Body.linearVelocity = Vector3.zero;
            Body.angularVelocity = Vector3.zero;
            IsFlipped = false;
        }

        public void Repair()
        {
            Damage = 0f;
        }

        private void OnCollisionEnter(Collision collision)
        {
            float impulse = collision.impulse.magnitude / Mathf.Max(100f, Body.mass);
            if (impulse > 1.2f)
            {
                _lastImpact = Mathf.Max(_lastImpact, impulse);
                Damage = Mathf.Clamp01(Damage + impulse * 0.018f);
                if (Damage > 0.72f && impulse > 4.5f)
                    CurrentRpm = Mathf.Max(profile != null ? profile.idleRpm : 800f, CurrentRpm * 0.72f);
            }
        }
    }
}
