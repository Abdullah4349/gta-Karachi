using Karachi.GeoOsm;
using UnityEngine;

namespace Karachi.WorldStreaming
{
    /// <summary>
    /// Exact analytical Gerstner wave height &amp; surface normal sampler shared by boat buoyancy and water shader math.
    /// Keep wave amplitudes/frequencies in sync with KarachiCoastalWater.shader.
    /// </summary>
    public static class OceanWaveSampler
    {
        public static float SampleWaveHeight(float x, float z, float timeSec, float weatherChop = 1.0f)
        {
            float baseLevel = KarachiCoastalData.WaterSurfaceY;
            float w1 = Mathf.Sin(x * 0.085f + z * 0.045f + timeSec * 1.15f) * 0.14f;
            float w2 = Mathf.Sin(x * -0.055f + z * 0.115f + timeSec * 1.48f) * 0.09f;
            float w3 = Mathf.Sin(x * 0.18f - z * 0.14f + timeSec * 2.10f) * 0.045f;
            return baseLevel + (w1 + w2 + w3) * weatherChop;
        }

        public static Vector3 SampleWaveNormal(float x, float z, float timeSec, float weatherChop = 1.0f)
        {
            const float eps = 0.35f;
            float hL = SampleWaveHeight(x - eps, z, timeSec, weatherChop);
            float hR = SampleWaveHeight(x + eps, z, timeSec, weatherChop);
            float hD = SampleWaveHeight(x, z - eps, timeSec, weatherChop);
            float hU = SampleWaveHeight(x, z + eps, timeSec, weatherChop);
            return new Vector3(hL - hR, 2f * eps, hD - hU).normalized;
        }
    }
}
