using Karachi.Core;
using Karachi.GeoOsm;
using Karachi.WorldStreaming;
using UnityEngine;

namespace Karachi.Vehicles
{
    /// <summary>
    /// 4-corner Archimedes buoyancy + thrust/steering + hydrodynamic drag for the Harbour Speedboat.
    /// </summary>
    [RequireComponent(typeof(Rigidbody))]
    public sealed class BoatBuoyancyController : MonoBehaviour
    {
        public VehicleProfileSO profile;
        public VehicleInputAdapter inputAdapter;
        public KarachiSkyController skyController;
        public bool isPlayerDriven;

        [Header("Buoyancy Setup")]
        public float buoyancyStrength = 19.5f;
        public float waterLinearDrag = 1.65f;
        public float waterAngularDrag = 2.6f;
        public float engineThrust = 14800f;
        public float rudderTorque = 3600f;

        public Rigidbody Body { get; private set; }
        public bool IsInWater { get; private set; }

        private static readonly Vector3[] HullCorners =
        {
            new Vector3(-0.95f, 0f,  2.2f),
            new Vector3( 0.95f, 0f,  2.2f),
            new Vector3(-0.95f, 0f, -2.2f),
            new Vector3( 0.95f, 0f, -2.2f)
        };

        private void Awake()
        {
            Body = GetComponent<Rigidbody>();
            if (inputAdapter == null) inputAdapter = GetComponent<VehicleInputAdapter>();
            if (profile != null)
            {
                Body.mass = profile.massKg;
                Body.centerOfMass = new Vector3(0f, profile.centerOfMassY, 0f);
            }
        }

        private void FixedUpdate()
        {
            float t = Time.time;
            float chop = (skyController != null && skyController.IsRaining) ? 1.55f : 1.0f;
            int submergedCount = 0;

            foreach (var localPt in HullCorners)
            {
                Vector3 wp = transform.TransformPoint(localPt);
                if (!KarachiCoastalData.IsPointInCoastalWater(wp.x, wp.z)) continue;

                float waveY = OceanWaveSampler.SampleWaveHeight(wp.x, wp.z, t, chop);
                float depth = waveY - wp.y;
                if (depth > 0f)
                {
                    submergedCount++;
                    float clamped = Mathf.Min(depth, 1.4f);
                    float upForce = buoyancyStrength * (Body.mass * 0.25f) * clamped;
                    Body.AddForceAtPosition(Vector3.up * upForce, wp, ForceMode.Force);
                }
            }

            IsInWater = submergedCount > 0;
            Body.linearDamping = IsInWater ? waterLinearDrag : 0.08f;
            Body.angularDamping = IsInWater ? waterAngularDrag : 0.25f;

            if (IsInWater && isPlayerDriven && inputAdapter != null)
            {
                float throttle = inputAdapter.Throttle - inputAdapter.Brake * 0.6f;
                float steer = inputAdapter.Steer;
                float boost = inputAdapter.Boost ? 1.38f : 1.0f;
                float speed = Vector3.Dot(Body.linearVelocity, transform.forward);
                float maxSpeed = profile != null ? profile.maxSpeedMs : 30f;

                if (Mathf.Abs(speed) < maxSpeed * boost)
                {
                    Body.AddForce(transform.forward * (throttle * engineThrust * boost), ForceMode.Force);
                }
                // Rudder turn effectiveness scales with speed
                float turnScale = Mathf.Lerp(0.45f, 1.0f, Mathf.Clamp01(Mathf.Abs(speed) / 10f));
                Body.AddTorque(Vector3.up * (steer * rudderTorque * turnScale * (throttle < -0.1f ? -1f : 1f)), ForceMode.Force);
                // Mild banking into turns
                Body.AddTorque(transform.forward * (-steer * 850f * turnScale), ForceMode.Force);
            }
        }
    }
}
