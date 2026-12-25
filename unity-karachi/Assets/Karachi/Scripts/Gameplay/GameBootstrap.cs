using Karachi.AI;
using Karachi.Core;
using Karachi.WorldStreaming;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Top-level scene coordinator wiring SaveData, scalability presets, streaming, sky, AI, missions, and player.
    /// Attach one instance to a root object in your KarachiOpenWorld.unity scene.
    /// </summary>
    public sealed class GameBootstrap : MonoBehaviour
    {
        public CityDatabaseSO cityDatabase;
        public WorldStreamer worldStreamer;
        public KarachiSkyController skyController;
        public PoliceDirector policeDirector;
        public MissionManager missionManager;
        public LifeStateManager lifeStateManager;
        public PlayerController playerController;
        public TrafficManager trafficManager;
        public PedestrianManager pedestrianManager;
        public Camera mainCamera;

        public GameMode CurrentMode { get; private set; } = GameMode.Title;
        public SaveData CurrentSave { get; private set; }

        private void Awake()
        {
            CurrentSave = SaveSystem.Load();
            ScalabilityManager.ApplyToUnity(CurrentSave.graphicsQuality, CurrentSave.graphicsSettings, mainCamera);

            if (skyController != null)
            {
                skyController.autoCycle = CurrentSave.autoCycle;
                skyController.SetTimePreset(CurrentSave.timePreset);
                skyController.SetWeather(CurrentSave.weather);
            }
            if (missionManager != null)
            {
                missionManager.cityDatabase = cityDatabase;
                missionManager.Save = CurrentSave;
            }
            if (lifeStateManager != null)
            {
                lifeStateManager.cityDatabase = cityDatabase;
                lifeStateManager.player = playerController;
                lifeStateManager.police = policeDirector;
            }
        }

        private void Start()
        {
            if (worldStreamer != null && playerController != null)
            {
                worldStreamer.playerTransform = playerController.transform;
                worldStreamer.cityDatabase = cityDatabase;
                worldStreamer.ForceRefresh();
            }
        }

        public void BeginPlay()
        {
            CurrentMode = GameMode.Playing;
            Time.timeScale = 1f;
        }

        public void SetPaused(bool paused)
        {
            CurrentMode = paused ? GameMode.Paused : GameMode.Playing;
            Time.timeScale = paused ? 0f : 1f;
        }

        public void SaveProgress() => SaveSystem.Save(CurrentSave);
    }
}
