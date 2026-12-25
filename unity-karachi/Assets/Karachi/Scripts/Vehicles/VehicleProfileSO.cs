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

        [Header("Brakes, Assists & Steering")]
        public float maxBrakeForce = 54f;
        public float handbrakeForce = 68f;
        public bool hasAbs;
        public bool hasTractionControl;
        public float maxSteerAngleDeg = 35.5f;
        public float ackermannFactor = 0.34f;

        [Header("Suspension & Tire Grip")]
        public float suspensionStiffness = 34f;
        public float suspensionCompression = 4.4f;
        public float suspensionRelaxation = 3.6f;
        public float maxSuspensionTravel = 0.34f;
        public float frictionSlip = 2.35f;
        public float sideFrictionStiffness = 1.55f;
        public float rollInfluence = 0.1f;

        [Header("Dynamics")]
        public float maxSpeedMs = 28f;
        public float angularDamping = 0.48f;
        public float linearDamping = 0.055f;
        public float wheelBase = 2.2f;
        public float trackWidth = 1.4f;
        public float bikeLeanMaxRad = 0f;
        public WheelMountSpec[] wheels;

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
