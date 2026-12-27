using System;
using System.Collections;
using System.Text;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;
using UnityEngine.Networking;

namespace Karachi.Audio
{
    public sealed class KarachiAudioManager : MonoBehaviour
    {
        public AudioSource engineSource;
        public AudioSource sfxSource;
        public AudioSource radioSource;
        public AudioSource cityAmbienceSource;
        public AudioClip cityAmbienceClip;
        public AudioClip hornClip;
        public AudioClip pistolClip;
        public AudioClip pickupClip;
        public AudioClip[] radioStationClips;

        public bool muted;
        public RadioStationId currentStation = RadioStationId.Synthwave;

        private void Awake()
        {
            engineSource = EnsureSource(engineSource, "EngineAudio", true);
            sfxSource = EnsureSource(sfxSource, "SfxAudio", false);
            radioSource = EnsureSource(radioSource, "RadioAudio", true);
            cityAmbienceSource = EnsureSource(cityAmbienceSource, "CityAmbienceAudio", true);

            if (engineSource.clip == null)
                engineSource.clip = KarachiProceduralAudioLibrary.EngineLoop();
            if (hornClip == null)
                hornClip = KarachiProceduralAudioLibrary.Horn();
            if (cityAmbienceClip == null)
                cityAmbienceClip = KarachiProceduralAudioLibrary.CityAmbience();
            if (radioStationClips == null || radioStationClips.Length < 4)
            {
                radioStationClips = new AudioClip[4];
                for (int i = 0; i < radioStationClips.Length; i++)
                    radioStationClips[i] = KarachiProceduralAudioLibrary.RadioLoop(i);
            }
            else
            {
                for (int i = 0; i < radioStationClips.Length && i < 4; i++)
                    if (radioStationClips[i] == null)
                        radioStationClips[i] = KarachiProceduralAudioLibrary.RadioLoop(i);
            }

            engineSource.loop = true;
            engineSource.spatialBlend = 0f;
            sfxSource.spatialBlend = 0f;
            radioSource.spatialBlend = 0f;
            radioSource.volume = 0.24f;
            cityAmbienceSource.spatialBlend = 0f;
            cityAmbienceSource.clip = cityAmbienceClip;
            cityAmbienceSource.volume = 0.14f;
        }

        private void Start()
        {
            if (!muted && cityAmbienceSource != null && cityAmbienceSource.clip != null)
                cityAmbienceSource.Play();
        }

        private AudioSource EnsureSource(AudioSource source, string childName, bool loop)
        {
            if (source == null)
            {
                Transform child = transform.Find(childName);
                GameObject target = child != null ? child.gameObject : new GameObject(childName);
                if (child == null) target.transform.SetParent(transform, false);
                source = target.GetComponent<AudioSource>();
                if (source == null) source = target.AddComponent<AudioSource>();
            }

            source.playOnAwake = false;
            source.loop = loop;
            source.dopplerLevel = 0f;
            source.spatialBlend = 0f;
            return source;
        }

        public void SetMuted(bool isMuted)
        {
            muted = isMuted;
            AudioListener.volume = muted ? 0f : 1f;
            if (cityAmbienceSource != null)
            {
                if (muted && cityAmbienceSource.isPlaying) cityAmbienceSource.Pause();
                else if (!muted && cityAmbienceSource.clip != null && !cityAmbienceSource.isPlaying)
                    cityAmbienceSource.Play();
            }
            if (radioSource != null)
            {
                if (muted && radioSource.isPlaying) radioSource.Pause();
                else if (!muted && radioSource.clip != null && !radioSource.isPlaying &&
                    currentStation != RadioStationId.Off) radioSource.Play();
            }
        }

        public void UpdateEngineTelemetry(VehicleTelemetry telemetry, bool inVehicle)
        {
            if (engineSource == null) return;
            if (!inVehicle || muted)
            {
                if (engineSource.isPlaying) engineSource.Pause();
                return;
            }
            if (engineSource.clip == null)
                engineSource.clip = KarachiProceduralAudioLibrary.EngineLoop();
            if (!engineSource.isPlaying) engineSource.Play();
            float ratio = Mathf.Clamp01(telemetry.rpm / Mathf.Max(1000f, telemetry.redlineRpm));
            engineSource.pitch = Mathf.Lerp(0.75f, 2.25f, ratio);
            engineSource.volume = Mathf.Lerp(0.18f, 0.62f, ratio);
        }

        public void PlayHorn()
        {
            if (!muted && sfxSource != null && hornClip != null) sfxSource.PlayOneShot(hornClip, 0.7f);
        }

        public void PlayPistol()
        {
            if (!muted && sfxSource != null && pistolClip != null) sfxSource.PlayOneShot(pistolClip, 0.85f);
        }

        public void PlayPickup()
        {
            if (!muted && sfxSource != null && pickupClip != null) sfxSource.PlayOneShot(pickupClip, 0.75f);
        }

        public void SetRadioStation(RadioStationId station)
        {
            currentStation = station;
            if (radioSource == null) return;
            if (station == RadioStationId.Off)
            {
                radioSource.Stop();
                return;
            }
            int idx = (int)station - 1;
            if (radioStationClips != null && idx >= 0 && idx < radioStationClips.Length && radioStationClips[idx] != null)
            {
                radioSource.clip = radioStationClips[idx];
                radioSource.loop = true;
                radioSource.volume = 0.24f;
                if (!muted) radioSource.Play();
            }
        }
    }

    /// <summary>Original synthesized sound beds used when no recorded project audio clips are assigned.</summary>
    internal static class KarachiProceduralAudioLibrary
    {
        private const int SampleRate = 22050;
        private static AudioClip _engine;
        private static AudioClip _horn;
        private static AudioClip _ambience;

        public static AudioClip EngineLoop()
        {
            if (_engine != null) return _engine;
            const float duration = 2f;
            int count = Mathf.RoundToInt(SampleRate * duration);
            var samples = new float[count];
            for (int i = 0; i < count; i++)
            {
                float time = (float)i / SampleRate;
                float fundamental = 52f + 2.5f * Mathf.Sin(time * Mathf.PI * 2f * 0.7f);
                float phase = time * Mathf.PI * 2f * fundamental;
                float modulation = 0.82f + 0.18f * Mathf.Sin(time * Mathf.PI * 2f * 1.1f);
                samples[i] = modulation * (
                    0.34f * Mathf.Sin(phase) +
                    0.20f * Mathf.Sin(phase * 2.01f) +
                    0.12f * Mathf.Sin(phase * 3.02f) +
                    0.055f * Mathf.Sin(phase * 4.04f));
            }
            _engine = AudioClip.Create("Karachi_Original_EngineLoop", count, 1, SampleRate, false);
            _engine.SetData(samples, 0);
            return _engine;
        }

        public static AudioClip Horn()
        {
            if (_horn != null) return _horn;
            const float duration = 0.72f;
            int count = Mathf.RoundToInt(SampleRate * duration);
            var samples = new float[count];
            for (int i = 0; i < count; i++)
            {
                float time = (float)i / SampleRate;
                float attack = Mathf.Clamp01(time / 0.025f);
                float release = Mathf.Clamp01((duration - time) / 0.16f);
                float envelope = Mathf.Min(attack, release);
                float tone = 0.55f * Mathf.Sin(2f * Mathf.PI * 392f * time) +
                    0.42f * Mathf.Sin(2f * Mathf.PI * 493.88f * time) +
                    0.08f * Mathf.Sin(2f * Mathf.PI * 784f * time);
                samples[i] = tone * envelope * 0.62f;
            }
            _horn = AudioClip.Create("Karachi_Original_DualToneHorn", count, 1, SampleRate, false);
            _horn.SetData(samples, 0);
            return _horn;
        }

        public static AudioClip RadioLoop(int style)
        {
            const float duration = 8f;
            int frames = Mathf.RoundToInt(SampleRate * duration);
            var samples = new float[frames * 2];
            float[] baseNotes = style switch
            {
                0 => new[] { 55f, 65.41f, 73.42f, 82.41f },
                1 => new[] { 110f, 123.47f, 146.83f, 164.81f },
                2 => new[] { 82.41f, 98f, 110f, 123.47f },
                _ => new[] { 65.41f, 73.42f, 87.31f, 98f }
            };
            float[] leadNotes = style switch
            {
                0 => new[] { 220f, 261.63f, 329.63f, 392f, 329.63f, 293.66f, 261.63f, 196f },
                1 => new[] { 164.81f, 196f, 220f, 246.94f, 220f, 196f, 164.81f, 146.83f },
                2 => new[] { 164.81f, 196f, 246.94f, 293.66f, 246.94f, 220f, 196f, 164.81f },
                _ => new[] { 130.81f, 164.81f, 196f, 261.63f, 196f, 164.81f, 146.83f, 130.81f }
            };

            for (int i = 0; i < frames; i++)
            {
                float time = (float)i / SampleRate;
                int step = Mathf.FloorToInt(time / 0.5f) % leadNotes.Length;
                float noteTime = time % 0.5f;
                float pluckEnvelope = Mathf.Exp(-noteTime * (style == 3 ? 4.5f : 3.1f));
                float baseFrequency = baseNotes[(Mathf.FloorToInt(time / 2f) + style) % baseNotes.Length];
                float lead = Mathf.Sin(2f * Mathf.PI * leadNotes[step] * time) * pluckEnvelope;
                float bass = Mathf.Sin(2f * Mathf.PI * baseFrequency * time) * 0.34f;
                float pad = Mathf.Sin(2f * Mathf.PI * baseFrequency * 2f * time + 0.6f) * 0.16f;
                float beat = Mathf.Sin(2f * Mathf.PI * (time % 1f < 0.5f ? 1f : 0.5f) * time) * 0.025f;
                float fade = Mathf.Min(Mathf.Clamp01(time / 0.12f), Mathf.Clamp01((duration - time) / 0.12f));
                float sample = (lead * 0.17f + bass * 0.16f + pad * 0.10f + beat) * fade;
                float pan = Mathf.Sin(time * Mathf.PI * 0.25f) * 0.08f;
                samples[i * 2] = sample * (1f - pan);
                samples[i * 2 + 1] = sample * (1f + pan);
            }

            var clip = AudioClip.Create("Karachi_Original_RadioLoop_" + style, frames, 2, SampleRate, false);
            clip.SetData(samples, 0);
            return clip;
        }

        public static AudioClip CityAmbience()
        {
            if (_ambience != null) return _ambience;
            const float duration = 8f;
            int frames = Mathf.RoundToInt(SampleRate * duration);
            var samples = new float[frames * 2];
            uint noiseState = 0xA341316Cu;

            for (int i = 0; i < frames; i++)
            {
                float time = (float)i / SampleRate;
                noiseState ^= noiseState << 13;
                noiseState ^= noiseState >> 17;
                noiseState ^= noiseState << 5;
                float noise = ((noiseState & 0x00FFFFFFu) / 8388607.5f) - 1f;
                float trafficBed =
                    0.30f * Mathf.Sin(2f * Mathf.PI * 58f * time) +
                    0.19f * Mathf.Sin(2f * Mathf.PI * 73f * time + 0.4f) +
                    0.12f * Mathf.Sin(2f * Mathf.PI * 96f * time + 1.1f) +
                    0.07f * Mathf.Sin(2f * Mathf.PI * 144f * time + 2.0f);
                float distantMovement = 0.55f + 0.45f * Mathf.Sin(2f * Mathf.PI * 0.125f * time);
                float fade = Mathf.Min(Mathf.Clamp01(time / 0.15f), Mathf.Clamp01((duration - time) / 0.15f));
                float sample = (trafficBed * distantMovement + noise * 0.035f) * fade * 0.18f;
                samples[i * 2] = sample;
                samples[i * 2 + 1] = sample * 0.96f;
            }

            _ambience = AudioClip.Create("Karachi_Original_CityAmbience", frames, 2, SampleRate, false);
            _ambience.SetData(samples, 0);
            return _ambience;
        }
    }

    /// <summary>
    /// Optional server-side proxy client calling existing Node server /api/audio/tts &amp; /api/audio/music endpoints.
    /// Keeps API keys strictly on the server; disabled gracefully if offline.
    /// </summary>
    public sealed class KarachiAudioProxyClient : MonoBehaviour
    {
        public string apiBaseUrl = "http://localhost:3000";

        public IEnumerator RequestSpeechClip(string text, string voiceRole, Action<AudioClip> onReady)
        {
            string url = $"{apiBaseUrl.TrimEnd('/')}/api/audio/tts";
            string json = JsonUtility.ToJson(new TtsPayload { text = text, role = voiceRole });
            using var req = new UnityWebRequest(url, "POST");
            req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(json));
            req.downloadHandler = new DownloadHandlerAudioClip(url, AudioType.MPEG);
            req.SetRequestHeader("Content-Type", "application/json");
            yield return req.SendWebRequest();

            if (req.result == UnityWebRequest.Result.Success)
            {
                onReady?.Invoke(DownloadHandlerAudioClip.GetContent(req));
            }
            else
            {
                Debug.LogWarning($"[KarachiAudioProxyClient] TTS unavailable: {req.error}");
                onReady?.Invoke(null);
            }
        }

        [Serializable]
        private struct TtsPayload
        {
            public string text;
            public string role;
        }
    }
}
