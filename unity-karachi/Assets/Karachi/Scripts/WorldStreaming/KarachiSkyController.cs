using System;
using Karachi.Core;
using UnityEngine;

namespace Karachi.WorldStreaming
{
    /// <summary>
    /// Controls dynamic Karachi day/night cycle, sun/moon orientation, exponential fog, and weather haze/rain state.
    /// </summary>
    public sealed class KarachiSkyController : MonoBehaviour
    {
        [Header("Scene References")]
        public Light sunLight;
        public Light moonLight;
        public ParticleSystem rainParticles;
        public WindZone ambientWind;

        [Header("Cycle State")]
        [Range(0f, 24f)] public float timeOfDay = 17.4f; // Golden hour default
        public bool autoCycle = true;
        public float cycleHoursPerRealMinute = 1.0f;
        public WeatherMode weather = WeatherMode.Clear;

        public bool IsNight => timeOfDay < 6.0f || timeOfDay >= 19.2f;
        public bool IsRaining => weather == WeatherMode.Rain;
        public float RainWetness { get; private set; }
        public float WeatherWaveChop => weather switch
        {
            WeatherMode.Rain => 1.55f,
            WeatherMode.Haze => 1.12f,
            _ => 1.0f
        };
        public event Action<TimePreset> OnTimePresetApplied;

        private void Update()
        {
            if (autoCycle)
            {
                timeOfDay = (timeOfDay + (cycleHoursPerRealMinute / 60f) * Time.deltaTime) % 24f;
            }

            float targetWetness = weather == WeatherMode.Rain ? 1.0f : 0.0f;
            RainWetness = Mathf.MoveTowards(RainWetness, targetWetness, Time.deltaTime * 0.25f);
            Shader.SetGlobalFloat("_KarachiRainWetness", RainWetness);
            Shader.SetGlobalFloat("_KarachiTimeOfDay", timeOfDay);

            float windTarget = weather switch
            {
                WeatherMode.Rain => 0.82f,
                WeatherMode.Haze => 0.28f,
                _ => 0.16f
            };
            if (ambientWind != null)
            {
                ambientWind.windMain = Mathf.MoveTowards(ambientWind.windMain, windTarget, Time.deltaTime * 0.18f);
                ambientWind.windTurbulence = weather == WeatherMode.Rain ? 0.42f : 0.12f;
                ambientWind.windPulseMagnitude = weather == WeatherMode.Rain ? 0.32f : 0.08f;
            }
            Shader.SetGlobalFloat("_KarachiWeatherWind", windTarget);

            ApplyLighting();
        }

        public void SetTimePreset(TimePreset preset)
        {
            timeOfDay = preset switch
            {
                TimePreset.Morning => 7.6f,
                TimePreset.Noon => 12.8f,
                TimePreset.Golden => 17.4f,
                TimePreset.Night => 22.0f,
                _ => 17.4f
            };
            ApplyLighting();
            OnTimePresetApplied?.Invoke(preset);
        }

        public void SetWeather(WeatherMode mode)
        {
            weather = mode;
            if (rainParticles != null)
            {
                if (mode == WeatherMode.Rain && !rainParticles.isPlaying) rainParticles.Play();
                else if (mode != WeatherMode.Rain && rainParticles.isPlaying) rainParticles.Stop();
            }
            ApplyLighting();
        }

        public void ApplyLighting()
        {
            float sunAngle = ((timeOfDay - 6f) / 12f) * 180f;
            float elevationRad = Mathf.Deg2Rad * sunAngle;
            float sunElev = Mathf.Sin(elevationRad);
            bool day = sunElev > -0.05f;

            if (sunLight != null)
            {
                sunLight.transform.rotation = Quaternion.Euler(Mathf.Clamp(sunAngle, -35f, 215f), -35f, 0f);
                float goldenFactor = 1f - Mathf.Clamp01(Mathf.Abs(sunElev) * 3.0f);
                Color noonCol = new Color(1.0f, 0.96f, 0.89f);
                Color goldenCol = new Color(1.0f, 0.62f, 0.34f);
                Color rainTint = new Color(0.72f, 0.78f, 0.86f);
                Color c = Color.Lerp(noonCol, goldenCol, goldenFactor);
                if (weather == WeatherMode.Rain) c = Color.Lerp(c, rainTint, 0.6f);
                sunLight.color = c;
                float intensity = day ? Mathf.Lerp(0.45f, 1.55f, Mathf.Clamp01(sunElev)) : 0f;
                if (weather == WeatherMode.Rain) intensity *= 0.58f;
                if (weather == WeatherMode.Haze) intensity *= 0.82f;
                sunLight.intensity = intensity;
            }

            if (moonLight != null)
            {
                moonLight.intensity = day ? 0f : 0.32f;
                moonLight.color = new Color(0.55f, 0.68f, 0.95f);
            }

            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            Color fogColor = day
                ? (sunElev < 0.25f ? new Color(0.87f, 0.66f, 0.50f) : new Color(0.78f, 0.85f, 0.92f))
                : new Color(0.05f, 0.08f, 0.14f);
            if (weather == WeatherMode.Haze) fogColor = Color.Lerp(fogColor, new Color(0.84f, 0.76f, 0.62f), 0.55f);
            if (weather == WeatherMode.Rain) fogColor = Color.Lerp(fogColor, new Color(0.32f, 0.38f, 0.45f), 0.55f);
            RenderSettings.fogColor = fogColor;
            float baseFogDensity = weather switch
            {
                WeatherMode.Rain => 0.0028f,
                WeatherMode.Haze => 0.0022f,
                _ => 0.00095f
            };
            // Humid coastal haze is strongest near dawn and evening.
            float coastalHaze = 1f + (1f - Mathf.Clamp01(Mathf.Abs(sunElev) * 2.2f)) * 0.16f;
            RenderSettings.fogDensity = baseFogDensity * coastalHaze;
        }
    }
}
