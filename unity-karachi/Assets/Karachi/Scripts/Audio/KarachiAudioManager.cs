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
        public AudioClip hornClip;
        public AudioClip pistolClip;
        public AudioClip pickupClip;
        public AudioClip[] radioStationClips;

        public bool muted;
        public RadioStationId currentStation = RadioStationId.Synthwave;

        public void SetMuted(bool isMuted)
        {
            muted = isMuted;
            AudioListener.volume = muted ? 0f : 1f;
        }

        public void UpdateEngineTelemetry(VehicleTelemetry telemetry, bool inVehicle)
        {
            if (engineSource == null) return;
            if (!inVehicle || muted)
            {
                if (engineSource.isPlaying) engineSource.Pause();
                return;
            }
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
                radioSource.Play();
            }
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
