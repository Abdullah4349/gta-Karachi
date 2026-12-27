using Karachi.Core;
using UnityEngine;

namespace Karachi.Vehicles
{
    /// <summary>
    /// All 9 calibrated Karachi vehicle specifications ported directly from vehicleData.ts &amp; vehiclePhysicsConfig.ts.
    /// </summary>
    public static class KarachiVehicleDefaults
    {
        public static readonly VehicleId[] VehicleOrder =
        {
            VehicleId.Khyber800, VehicleId.ThreeWheelRickshaw, VehicleId.Commuter70, VehicleId.SaddarKei,
            VehicleId.Street125, VehicleId.IndusClassic, VehicleId.W11Coach, VehicleId.CliftonRS, VehicleId.HarbourSpeedboat
        };

        private static Color Hex(string h) => ColorUtility.TryParseHtmlString(h, out var c) ? c : Color.white;

        private static WheelMountSpec[] FourWheels(float trackHalf, float frontZ, float rearZ, float y, float radius, float restLen, DriveType drive) => new[]
        {
            new WheelMountSpec { id = "FL", localPosition = new Vector3(-trackHalf, y, frontZ), isFront = true,  isDriven = drive != DriveType.Rwd, isSteered = true,  radius = radius, suspensionDistance = restLen },
            new WheelMountSpec { id = "FR", localPosition = new Vector3( trackHalf, y, frontZ), isFront = true,  isDriven = drive != DriveType.Rwd, isSteered = true,  radius = radius, suspensionDistance = restLen },
            new WheelMountSpec { id = "RL", localPosition = new Vector3(-trackHalf, y, rearZ),  isFront = false, isDriven = drive != DriveType.Fwd, isSteered = false, radius = radius, suspensionDistance = restLen },
            new WheelMountSpec { id = "RR", localPosition = new Vector3( trackHalf, y, rearZ),  isFront = false, isDriven = drive != DriveType.Fwd, isSteered = false, radius = radius, suspensionDistance = restLen }
        };

        public static void PopulateProfile(VehicleProfileSO p, VehicleId id)
        {
            p.id = id;
            switch (id)
            {
                case VehicleId.Khyber800:
                    p.displayName = "Saddar Mini"; p.urduName = "صدر منی"; p.category = VehicleCategory.Car; p.price = 0;
                    p.description = "An original compact city car. Light, nimble, and fits down the narrow streets around Saddar and Burns Road.";
                    p.defaultColor = Hex("#f3f1ea"); p.palette = new[] { Hex("#f3f1ea"), Hex("#c7ccd1"), Hex("#2c5b8c"), Hex("#9e2a2b"), Hex("#1b5e4b") };
                    p.length = 3.4f; p.width = 1.52f; p.height = 1.42f; p.seatY = 0.72f;
                    p.massKg = 680f; p.chassisHalfExtents = new Vector3(0.72f, 0.44f, 1.62f); p.chassisOffsetY = 0.62f; p.centerOfMassY = -0.22f;
                    p.driveType = DriveType.Fwd; p.diffLock = 0.22f; p.enginePeakTorqueNm = 76f; p.enginePeakForce = 4550f;
                    p.redlineRpm = 6200f; p.idleRpm = 880f; p.gearRatios = new[] { 3.65f, 2.04f, 1.35f, 0.94f }; p.finalDrive = 4.5f; p.reverseRatio = 3.4f;
                    p.engineBrakeStrength = 0.48f; p.maxBrakeForce = 54f; p.handbrakeForce = 68f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.62f * Mathf.Rad2Deg; p.ackermannFactor = 0.34f;
                    p.suspensionStiffness = 34f; p.suspensionCompression = 4.4f; p.suspensionRelaxation = 3.6f; p.maxSuspensionTravel = 0.34f;
                    p.frictionSlip = 2.35f; p.sideFrictionStiffness = 1.55f; p.rollInfluence = 0.1f; p.maxSpeedMs = 28f;
                    p.angularDamping = 0.48f; p.linearDamping = 0.055f; p.wheelBase = 2.2f; p.trackWidth = 1.4f; p.bikeLeanMaxRad = 0f;
                    p.wheels = FourWheels(0.71f, 1.12f, -1.08f, 0.46f, 0.27f, 0.32f, DriveType.Fwd);
                    break;

                case VehicleId.SaddarKei:
                    p.displayName = "Saddar Kei"; p.urduName = "صدر کیئی"; p.category = VehicleCategory.Car; p.price = 4500;
                    p.description = "Modern compact hatchback built for quick errands across Shahrah-e-Faisal.";
                    p.defaultColor = Hex("#cfd5dc"); p.palette = new[] { Hex("#cfd5dc"), Hex("#f5f5f2"), Hex("#26384d"), Hex("#5c2c35"), Hex("#3e7a6d") };
                    p.length = 3.45f; p.width = 1.54f; p.height = 1.48f; p.seatY = 0.76f;
                    p.massKg = 655f; p.chassisHalfExtents = new Vector3(0.74f, 0.46f, 1.65f); p.chassisOffsetY = 0.64f; p.centerOfMassY = -0.25f;
                    p.driveType = DriveType.Fwd; p.diffLock = 0.25f; p.enginePeakTorqueNm = 72f; p.enginePeakForce = 4850f;
                    p.redlineRpm = 6500f; p.idleRpm = 850f; p.gearRatios = new[] { 3.72f, 2.08f, 1.38f, 0.96f, 0.76f }; p.finalDrive = 4.35f; p.reverseRatio = 3.5f;
                    p.engineBrakeStrength = 0.5f; p.maxBrakeForce = 58f; p.handbrakeForce = 72f; p.hasAbs = true; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.64f * Mathf.Rad2Deg; p.ackermannFactor = 0.36f;
                    p.suspensionStiffness = 38f; p.suspensionCompression = 4.8f; p.suspensionRelaxation = 3.9f; p.maxSuspensionTravel = 0.32f;
                    p.frictionSlip = 2.5f; p.sideFrictionStiffness = 1.65f; p.rollInfluence = 0.09f; p.maxSpeedMs = 31f;
                    p.angularDamping = 0.5f; p.linearDamping = 0.05f; p.wheelBase = 2.24f; p.trackWidth = 1.42f; p.bikeLeanMaxRad = 0f;
                    p.wheels = FourWheels(0.72f, 1.14f, -1.10f, 0.48f, 0.29f, 0.32f, DriveType.Fwd);
                    break;

                case VehicleId.IndusClassic:
                    p.displayName = "Indus Classic"; p.urduName = "انڈس کلاسک"; p.category = VehicleCategory.Car; p.price = 9000;
                    p.description = "Balanced Karachi sedan with smooth suspension and rock-solid high-speed stability.";
                    p.defaultColor = Hex("#f0f0ec"); p.palette = new[] { Hex("#f0f0ec"), Hex("#9ba3ab"), Hex("#181c22"), Hex("#233b5d"), Hex("#6e1d26") };
                    p.length = 4.55f; p.width = 1.78f; p.height = 1.44f; p.seatY = 0.76f;
                    p.massKg = 1280f; p.chassisHalfExtents = new Vector3(0.86f, 0.48f, 2.18f); p.chassisOffsetY = 0.66f; p.centerOfMassY = -0.28f;
                    p.driveType = DriveType.Fwd; p.diffLock = 0.32f; p.enginePeakTorqueNm = 192f; p.enginePeakForce = 9600f;
                    p.redlineRpm = 6600f; p.idleRpm = 780f; p.gearRatios = new[] { 3.68f, 2.14f, 1.44f, 1.05f, 0.82f, 0.68f }; p.finalDrive = 4.18f; p.reverseRatio = 3.35f;
                    p.engineBrakeStrength = 0.56f; p.maxBrakeForce = 102f; p.handbrakeForce = 126f; p.hasAbs = true; p.hasTractionControl = true;
                    p.maxSteerAngleDeg = 0.54f * Mathf.Rad2Deg; p.ackermannFactor = 0.32f;
                    p.suspensionStiffness = 46f; p.suspensionCompression = 5.8f; p.suspensionRelaxation = 4.4f; p.maxSuspensionTravel = 0.32f;
                    p.frictionSlip = 2.7f; p.sideFrictionStiffness = 1.8f; p.rollInfluence = 0.07f; p.maxSpeedMs = 38f;
                    p.angularDamping = 0.54f; p.linearDamping = 0.05f; p.wheelBase = 2.82f; p.trackWidth = 1.68f; p.bikeLeanMaxRad = 0f;
                    p.wheels = FourWheels(0.84f, 1.41f, -1.41f, 0.52f, 0.33f, 0.33f, DriveType.Fwd);
                    break;

                case VehicleId.CliftonRS:
                    p.displayName = "Clifton RS"; p.urduName = "کلفٹن آر ایس"; p.category = VehicleCategory.Car; p.price = 15000;
                    p.description = "Top-tier Shahrah-e-Faisal cruiser. Fast, low-slung, and built for drift challenges.";
                    p.defaultColor = Hex("#b92228"); p.palette = new[] { Hex("#b92228"), Hex("#171b22"), Hex("#e8edf2"), Hex("#1d4c8a"), Hex("#d99a1e") };
                    p.length = 4.65f; p.width = 1.82f; p.height = 1.38f; p.seatY = 0.70f;
                    p.massKg = 1310f; p.chassisHalfExtents = new Vector3(0.89f, 0.44f, 2.22f); p.chassisOffsetY = 0.62f; p.centerOfMassY = -0.34f;
                    p.driveType = DriveType.Fwd; p.diffLock = 0.5f; p.enginePeakTorqueNm = 245f; p.enginePeakForce = 12200f;
                    p.redlineRpm = 7000f; p.idleRpm = 800f; p.gearRatios = new[] { 3.76f, 2.22f, 1.52f, 1.14f, 0.9f, 0.72f }; p.finalDrive = 4.3f; p.reverseRatio = 3.45f;
                    p.engineBrakeStrength = 0.62f; p.maxBrakeForce = 122f; p.handbrakeForce = 145f; p.hasAbs = true; p.hasTractionControl = true;
                    p.maxSteerAngleDeg = 0.58f * Mathf.Rad2Deg; p.ackermannFactor = 0.38f;
                    p.suspensionStiffness = 54f; p.suspensionCompression = 6.6f; p.suspensionRelaxation = 5.0f; p.maxSuspensionTravel = 0.27f;
                    p.frictionSlip = 2.95f; p.sideFrictionStiffness = 2.0f; p.rollInfluence = 0.05f; p.maxSpeedMs = 44f;
                    p.angularDamping = 0.52f; p.linearDamping = 0.045f; p.wheelBase = 2.88f; p.trackWidth = 1.72f; p.bikeLeanMaxRad = 0f;
                    p.wheels = FourWheels(0.86f, 1.44f, -1.44f, 0.5f, 0.33f, 0.30f, DriveType.Fwd);
                    break;

                case VehicleId.ThreeWheelRickshaw:
                    p.displayName = "Three-Wheel Rickshaw"; p.urduName = "تین پہیوں والا رکشہ"; p.category = VehicleCategory.Rickshaw; p.price = 0;
                    p.description = "Original three-wheeled Karachi street vehicle. Unbeatable turning radius around Empress Market traffic.";
                    p.defaultColor = Hex("#f5b31a"); p.palette = new[] { Hex("#f5b31a"), Hex("#168a5b"), Hex("#d94826"), Hex("#2176ae") };
                    p.length = 2.8f; p.width = 1.38f; p.height = 1.72f; p.seatY = 0.78f;
                    p.massKg = 420f; p.chassisHalfExtents = new Vector3(0.62f, 0.52f, 1.28f); p.chassisOffsetY = 0.68f; p.centerOfMassY = -0.14f;
                    p.driveType = DriveType.Rwd; p.diffLock = 0.28f; p.enginePeakTorqueNm = 34f; p.enginePeakForce = 3250f;
                    p.redlineRpm = 6800f; p.idleRpm = 1100f; p.gearRatios = new[] { 3.35f, 1.95f, 1.28f, 0.94f }; p.finalDrive = 4.75f; p.reverseRatio = 3.25f;
                    p.engineBrakeStrength = 0.44f; p.maxBrakeForce = 38f; p.handbrakeForce = 48f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.72f * Mathf.Rad2Deg; p.ackermannFactor = 0.1f;
                    p.suspensionStiffness = 29f; p.suspensionCompression = 3.6f; p.suspensionRelaxation = 2.8f; p.maxSuspensionTravel = 0.30f;
                    p.frictionSlip = 2.05f; p.sideFrictionStiffness = 1.38f; p.rollInfluence = 0.20f; p.maxSpeedMs = 21f;
                    p.angularDamping = 0.44f; p.linearDamping = 0.065f; p.wheelBase = 1.9f; p.trackWidth = 1.28f; p.bikeLeanMaxRad = 0f;
                    p.wheels = new[]
                    {
                        new WheelMountSpec { id = "F",  localPosition = new Vector3( 0f,    0.42f,  1.0f), isFront = true,  isDriven = false, isSteered = true,  radius = 0.24f, suspensionDistance = 0.30f },
                        new WheelMountSpec { id = "RL", localPosition = new Vector3(-0.64f, 0.42f, -0.9f), isFront = false, isDriven = true,  isSteered = false, radius = 0.24f, suspensionDistance = 0.30f },
                        new WheelMountSpec { id = "RR", localPosition = new Vector3( 0.64f, 0.42f, -0.9f), isFront = false, isDriven = true,  isSteered = false, radius = 0.24f, suspensionDistance = 0.30f }
                    };
                    break;

                case VehicleId.W11Coach:
                    p.displayName = "W-11 Karachi Coach"; p.urduName = "ڈبلیو 11 کوچ"; p.category = VehicleCategory.Bus; p.price = 12000;
                    p.description = "Iconic truck-art painted Karachi coach. Heavy momentum and unmistakable presence.";
                    p.defaultColor = Hex("#e9eef2"); p.palette = new[] { Hex("#e9eef2"), Hex("#d94d2e"), Hex("#1e7b5c"), Hex("#2b5ea8") };
                    p.length = 7.6f; p.width = 2.38f; p.height = 3.05f; p.seatY = 1.35f;
                    p.massKg = 5600f; p.chassisHalfExtents = new Vector3(1.15f, 1.08f, 3.65f); p.chassisOffsetY = 1.38f; p.centerOfMassY = -0.28f;
                    p.driveType = DriveType.Rwd; p.diffLock = 0.42f; p.enginePeakTorqueNm = 610f; p.enginePeakForce = 29500f;
                    p.redlineRpm = 3600f; p.idleRpm = 620f; p.gearRatios = new[] { 5.2f, 3.05f, 1.9f, 1.26f, 0.88f }; p.finalDrive = 4.55f; p.reverseRatio = 4.5f;
                    p.engineBrakeStrength = 0.78f; p.maxBrakeForce = 245f; p.handbrakeForce = 310f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.50f * Mathf.Rad2Deg; p.ackermannFactor = 0.3f;
                    p.suspensionStiffness = 36f; p.suspensionCompression = 5.8f; p.suspensionRelaxation = 4.6f; p.maxSuspensionTravel = 0.42f;
                    p.frictionSlip = 1.92f; p.sideFrictionStiffness = 1.35f; p.rollInfluence = 0.13f; p.maxSpeedMs = 26f;
                    p.angularDamping = 0.62f; p.linearDamping = 0.055f; p.wheelBase = 4.7f; p.trackWidth = 2.2f; p.bikeLeanMaxRad = 0f;
                    p.wheels = FourWheels(1.1f, 2.42f, -2.28f, 0.78f, 0.48f, 0.42f, DriveType.Rwd);
                    break;

                case VehicleId.Commuter70:
                    p.displayName = "Commuter 70"; p.urduName = "کمیوٹر 70"; p.category = VehicleCategory.Bike; p.price = 2500;
                    p.description = "Karachi's fastest commuter legend. Threads through jams effortlessly.";
                    p.defaultColor = Hex("#c82027"); p.palette = new[] { Hex("#c82027"), Hex("#1c1f24"), Hex("#1e4b8a") };
                    p.length = 2.0f; p.width = 0.74f; p.height = 1.12f; p.seatY = 0.80f;
                    p.massKg = 155f; p.chassisHalfExtents = new Vector3(0.34f, 0.44f, 0.92f); p.chassisOffsetY = 0.56f; p.centerOfMassY = -0.40f;
                    p.driveType = DriveType.Rwd; p.diffLock = 0f; p.enginePeakTorqueNm = 14f; p.enginePeakForce = 1750f;
                    p.redlineRpm = 8800f; p.idleRpm = 1250f; p.gearRatios = new[] { 3.2f, 1.9f, 1.26f, 0.95f }; p.finalDrive = 4.5f; p.reverseRatio = 2.0f;
                    p.engineBrakeStrength = 0.52f; p.maxBrakeForce = 22f; p.handbrakeForce = 26f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.55f * Mathf.Rad2Deg; p.ackermannFactor = 0f;
                    p.suspensionStiffness = 40f; p.suspensionCompression = 5.0f; p.suspensionRelaxation = 3.8f; p.maxSuspensionTravel = 0.28f;
                    p.frictionSlip = 2.8f; p.sideFrictionStiffness = 1.9f; p.rollInfluence = 0.015f; p.maxSpeedMs = 30f;
                    p.angularDamping = 0.72f; p.linearDamping = 0.06f; p.wheelBase = 1.42f; p.trackWidth = 0.25f; p.bikeLeanMaxRad = 0.46f;
                    p.wheels = new[]
                    {
                        new WheelMountSpec { id = "F", localPosition = new Vector3(0f, 0.46f,  0.72f), isFront = true,  isDriven = false, isSteered = true,  radius = 0.31f, suspensionDistance = 0.28f },
                        new WheelMountSpec { id = "R", localPosition = new Vector3(0f, 0.46f, -0.70f), isFront = false, isDriven = true,  isSteered = false, radius = 0.31f, suspensionDistance = 0.28f }
                    };
                    break;

                case VehicleId.Street125:
                    p.displayName = "Street 125"; p.urduName = "سٹریٹ 125"; p.category = VehicleCategory.Bike; p.price = 6500;
                    p.description = "Sporty 125cc street bike with sharp acceleration for Sea View speed runs.";
                    p.defaultColor = Hex("#1d4ea3"); p.palette = new[] { Hex("#1d4ea3"), Hex("#d1262c"), Hex("#202429"), Hex("#e8a825") };
                    p.length = 2.1f; p.width = 0.78f; p.height = 1.16f; p.seatY = 0.82f;
                    p.massKg = 185f; p.chassisHalfExtents = new Vector3(0.36f, 0.46f, 0.96f); p.chassisOffsetY = 0.58f; p.centerOfMassY = -0.42f;
                    p.driveType = DriveType.Rwd; p.diffLock = 0f; p.enginePeakTorqueNm = 22f; p.enginePeakForce = 2350f;
                    p.redlineRpm = 9200f; p.idleRpm = 1200f; p.gearRatios = new[] { 3.3f, 2.08f, 1.45f, 1.12f, 0.89f }; p.finalDrive = 4.35f; p.reverseRatio = 2.0f;
                    p.engineBrakeStrength = 0.56f; p.maxBrakeForce = 28f; p.handbrakeForce = 32f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.53f * Mathf.Rad2Deg; p.ackermannFactor = 0f;
                    p.suspensionStiffness = 46f; p.suspensionCompression = 5.6f; p.suspensionRelaxation = 4.2f; p.maxSuspensionTravel = 0.27f;
                    p.frictionSlip = 3.05f; p.sideFrictionStiffness = 2.05f; p.rollInfluence = 0.015f; p.maxSpeedMs = 36f;
                    p.angularDamping = 0.74f; p.linearDamping = 0.055f; p.wheelBase = 1.44f; p.trackWidth = 0.25f; p.bikeLeanMaxRad = 0.52f;
                    p.wheels = new[]
                    {
                        new WheelMountSpec { id = "F", localPosition = new Vector3(0f, 0.48f,  0.72f), isFront = true,  isDriven = false, isSteered = true,  radius = 0.33f, suspensionDistance = 0.28f },
                        new WheelMountSpec { id = "R", localPosition = new Vector3(0f, 0.48f, -0.70f), isFront = false, isDriven = true,  isSteered = false, radius = 0.33f, suspensionDistance = 0.28f }
                    };
                    break;

                case VehicleId.HarbourSpeedboat:
                    p.displayName = "Harbour Speedboat"; p.urduName = "سمندری کشتی"; p.category = VehicleCategory.Boat; p.price = 0;
                    p.description = "Fiberglass Arabian Sea speedboat built to cut across Karachi harbour, creeks, and coastline.";
                    p.defaultColor = Hex("#f1f5f9"); p.palette = new[] { Hex("#f1f5f9"), Hex("#0284c7"), Hex("#dc2626"), Hex("#0f766e"), Hex("#eab308") };
                    p.length = 5.8f; p.width = 2.25f; p.height = 1.75f; p.seatY = 0.72f;
                    p.massKg = 980f; p.chassisHalfExtents = new Vector3(1.12f, 0.52f, 2.85f); p.chassisOffsetY = 0.48f; p.centerOfMassY = -0.35f;
                    p.driveType = DriveType.Rwd; p.diffLock = 0f; p.enginePeakTorqueNm = 320f; p.enginePeakForce = 0f;
                    p.redlineRpm = 5800f; p.idleRpm = 720f; p.gearRatios = new[] { 1.85f }; p.finalDrive = 1.0f; p.reverseRatio = 1.6f;
                    p.engineBrakeStrength = 0.75f; p.maxBrakeForce = 40f; p.handbrakeForce = 40f; p.hasAbs = false; p.hasTractionControl = false;
                    p.maxSteerAngleDeg = 0.55f * Mathf.Rad2Deg; p.ackermannFactor = 0f;
                    p.suspensionStiffness = 0f; p.suspensionCompression = 0f; p.suspensionRelaxation = 0f; p.maxSuspensionTravel = 0f;
                    p.frictionSlip = 1.0f; p.sideFrictionStiffness = 1.0f; p.rollInfluence = 0f; p.maxSpeedMs = 30f;
                    p.angularDamping = 1.2f; p.linearDamping = 0.45f; p.wheelBase = 3.6f; p.trackWidth = 1.9f; p.bikeLeanMaxRad = 0f;
                    p.wheels = System.Array.Empty<WheelMountSpec>();
                    break;
            }
        }
    }
}
