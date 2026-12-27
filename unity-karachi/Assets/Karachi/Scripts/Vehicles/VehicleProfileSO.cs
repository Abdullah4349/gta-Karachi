using System;
using Karachi.Core;
using UnityEngine;

namespace Karachi.Vehicles
{
    [Serializable]
    public struct WheelMountSpec
    {
        public string id; // FL, FR, RL, RR, F, R
        public Vector3 localPosition;
        public bool isFront;
        public bool isDriven;
        public bool isSteered;
        public float radius;
        public float suspensionDistance;
    }

    [CreateAssetMenu(menuName = "Karachi/Vehicle Profile", fileName = "Vehicle_")]
    public class VehicleProfileSO : ScriptableObject
    {
        [Header("Identity & Economy")]
        public VehicleId id;
        public string displayName;
        public string urduName;
        public VehicleCategory category;
        public int price;
        [TextArea(2, 3)] public string description;
        public Color defaultColor = Color.white;
        public Color[] palette;

        [Header("Dimensions & Seating")]
        public float length = 3.4f;
        public float width = 1.52f;
        public float height = 1.42f;
        public float seatY = 0.72f;
        public Vector3 chassisHalfExtents = new Vector3(0.72f, 0.44f, 1.62f);
        public float chassisOffsetY = 0.62f;

        [Header("Drivetrain & Mass")]
        public float massKg = 680f;
        public float centerOfMassY = -0.22f;
        public DriveType driveType = DriveType.Fwd;
        [Range(0f, 1f)] public float diffLock = 0.22f;
        public float enginePeakTorqueNm = 76f;
        public float enginePeakForce = 4550f;
        public float idleRpm = 880f;
        public float redlineRpm = 6200f;
        public float[] gearRatios = { 3.65f, 2.04f, 1.35f, 0.94f };
        public float finalDrive = 4.5f;
        public float reverseRatio = 3.4f;
        public float engineBrakeStrength = 0.48f;
        [Min(0.05f)] public float engineTorqueDelivery = 0.45f;
        [Min(0f)] public float engineBrakeMassMultiplier = 0.65f;

        [Header("Brakes, Assists & Steering")]
        public float maxBrakeForce = 54f;
        public float handbrakeForce = 68f;
        public bool hasAbs;
        public bool hasTractionControl;
        public float maxSteerAngleDeg = 35.5f;
        public float ackermannFactor = 0.34f;
        [Min(0.1f)] public float steeringResponse = 5.2f;
        [Range(0.1f, 1f)] public float highSpeedSteeringFactor = 0.48f;
        [Min(1f)] public float antiRollStiffness = 3800f;
        [Min(1f)] public float brakeTorqueMultiplier = 22f;
        [Min(1f)] public float handbrakeTorqueMultiplier = 28f;
        [Range(0.1f, 1f)] public float absBrakeReduction = 0.48f;
        [Range(0.1f, 1f)] public float tractionTorqueReduction = 0.52f;
        [Min(0.1f)] public float absSlipThreshold = 0.65f;
        [Min(0.1f)] public float tractionSlipThreshold = 0.72f;

        [Header("Suspension & Tire Grip")]
        public float suspensionStiffness = 34f;
        public float suspensionCompression = 4.4f;
        public float suspensionRelaxation = 3.6f;
        public float maxSuspensionTravel = 0.34f;
        public float frictionSlip = 2.35f;
        public float sideFrictionStiffness = 1.55f;
        public float rollInfluence = 0.1f;
        [Range(0.1f, 1.5f)] public float forwardFrictionMultiplier = 0.55f;
        [Range(0.1f, 1.5f)] public float sidewaysFrictionMultiplier = 0.68f;
        [Range(0.1f, 1f)] public float handbrakeSideGripMultiplier = 0.42f;
        [Range(0.1f, 1f)] public float wetGripPenalty = 0.76f;

        [Header("Dynamics")]
        public float maxSpeedMs = 28f;
        [Min(1f)] public float boostForceMultiplier = 1.45f;
        [Min(0.1f)] public float suspensionSpringMassFactor = 0.45f;
        [Min(0.1f)] public float suspensionDamperMassFactor = 0.25f;
        public float angularDamping = 0.48f;
        public float linearDamping = 0.055f;
        public float wheelBase = 2.2f;
        public float trackWidth = 1.4f;
        public float bikeLeanMaxRad = 0f;
        public WheelMountSpec[] wheels;

        private void OnValidate()
        {
            massKg = Mathf.Max(50f, massKg);
            enginePeakTorqueNm = Mathf.Max(1f, enginePeakTorqueNm);
            idleRpm = Mathf.Max(100f, idleRpm);
            redlineRpm = Mathf.Max(idleRpm + 500f, redlineRpm);
            finalDrive = Mathf.Max(0.1f, finalDrive);
            reverseRatio = Mathf.Max(0.1f, reverseRatio);
            maxBrakeForce = Mathf.Max(1f, maxBrakeForce);
            handbrakeForce = Mathf.Max(1f, handbrakeForce);
            maxSteerAngleDeg = Mathf.Clamp(maxSteerAngleDeg, 1f, 65f);
            suspensionStiffness = Mathf.Max(0.1f, suspensionStiffness);
            suspensionCompression = Mathf.Max(0.1f, suspensionCompression);
            suspensionRelaxation = Mathf.Max(0.1f, suspensionRelaxation);
            frictionSlip = Mathf.Max(0.1f, frictionSlip);
            sideFrictionStiffness = Mathf.Max(0.1f, sideFrictionStiffness);
            maxSpeedMs = Mathf.Max(1f, maxSpeedMs);
            steeringResponse = Mathf.Max(0.1f, steeringResponse);
            antiRollStiffness = Mathf.Max(1f, antiRollStiffness);
            brakeTorqueMultiplier = Mathf.Max(1f, brakeTorqueMultiplier);
            handbrakeTorqueMultiplier = Mathf.Max(1f, handbrakeTorqueMultiplier);
            boostForceMultiplier = Mathf.Max(1f, boostForceMultiplier);
            engineTorqueDelivery = Mathf.Max(0.05f, engineTorqueDelivery);
            if (gearRatios == null || gearRatios.Length == 0)
                gearRatios = new[] { 3.65f, 2.04f, 1.35f, 0.94f };
            for (int i = 0; i < gearRatios.Length; i++)
                gearRatios[i] = Mathf.Max(0.1f, gearRatios[i]);
            if (wheels != null)
            {
                for (int i = 0; i < wheels.Length; i++)
                {
                    wheels[i].radius = Mathf.Max(0.05f, wheels[i].radius);
                    wheels[i].suspensionDistance = Mathf.Max(0.01f, wheels[i].suspensionDistance);
                }
            }
        }

        /// <summary>Bell-shaped engine torque curve (0.48 .. 1.0 .. 0.62) ported from vehiclePhysicsConfig.ts.</summary>
        public static float SampleTorqueCurve(float rpmRatio)
        {
            float r = Mathf.Clamp(rpmRatio, 0f, 1.1f);
            const float peak = 0.64f;
            if (r <= peak)
            {
                float t = r / peak;
                return 0.48f + 0.52f * (1f - (1f - t) * (1f - t));
            }
            float tFall = Mathf.Min(1f, (r - peak) / (1.1f - peak));
            return 1.0f - 0.38f * tFall * tFall;
        }
    }
}
