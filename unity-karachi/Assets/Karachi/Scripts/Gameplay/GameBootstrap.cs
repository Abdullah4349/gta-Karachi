using System;
using Karachi.AI;
using Karachi.Core;
using Karachi.WorldStreaming;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Scene-level composition root. Loads persistent state, applies settings, wires
    /// the player/world systems and starts the free-roam session.
    /// </summary>
    [NoAutoStaticsCleanup]
    public sealed class GameBootstrap : MonoBehaviour
    {
        public CityDatabaseSO cityDatabase;
        public WorldStreamer worldStreamer;
        public KarachiSkyController skyController;
        public PoliceDirector policeDirector;
        public LifeStateManager lifeStateManager;
        public PlayerController playerController;
        public TrafficManager trafficManager;
        public PedestrianManager pedestrianManager;
        public Camera mainCamera;

        public static GameBootstrap Instance { get; private set; }
        public GameMode CurrentMode => GameStateService.CurrentMode;
        public SaveData CurrentSave { get; private set; }

        public event Action<GameMode, GameMode> GameModeChanged;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Debug.LogError("[GameBootstrap] More than one GameBootstrap exists in the loaded scene.", this);
                enabled = false;
                return;
            }

            Instance = this;
            GameStateService.StateChanged += RelayGameModeChanged;
            GameStateService.BeginLoading();
            KarachiInputService.Initialize();

            if (playerController == null && worldStreamer != null && worldStreamer.playerTransform != null)
                playerController = worldStreamer.playerTransform.GetComponent<PlayerController>();

            CurrentSave = SaveSystem.Load();
            ScalabilityManager.ApplyToUnity(
                CurrentSave.graphicsQuality,
                CurrentSave.graphicsSettings,
                mainCamera);

#if UNITY_EDITOR || DEVELOPMENT_BUILD
            if (GetComponent<KarachiDevelopmentConsole>() == null)
                gameObject.AddComponent<KarachiDevelopmentConsole>();
#endif

            if (skyController != null)
            {
                skyController.autoCycle = CurrentSave.autoCycle;
                skyController.SetTimePreset(CurrentSave.timePreset);
                skyController.SetWeather(CurrentSave.weather);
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

            // Karachi_Main is the free-roam entry scene. It enters Playing only
            // after its serialized scene references have been wired.
            GameStateService.BeginPlay();
        }

        private void OnApplicationPause(bool paused)
        {
            if (!paused) return;
            SaveProgress();
            KarachiInputService.SaveBindingOverrides();
        }

        private void OnApplicationQuit()
        {
            SaveProgress();
            KarachiInputService.SaveBindingOverrides();
        }

        private void OnDestroy()
        {
            GameStateService.StateChanged -= RelayGameModeChanged;
            if (Instance == this)
            {
                SaveProgress();
                KarachiInputService.Shutdown();
                Instance = null;
            }
        }

        private void RelayGameModeChanged(GameMode previous, GameMode next)
        {
            GameModeChanged?.Invoke(previous, next);
        }

        public void BeginPlay() => GameStateService.BeginPlay();

        public void SetPaused(bool paused)
        {
            if (paused) GameStateService.Pause();
            else GameStateService.Resume();
        }

        public void SaveProgress()
        {
            if (CurrentSave != null) SaveSystem.Save(CurrentSave);
        }
    }
}
