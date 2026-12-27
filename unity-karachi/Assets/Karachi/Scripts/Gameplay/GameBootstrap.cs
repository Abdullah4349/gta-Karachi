using System;
using Karachi.AI;
using Karachi.Audio;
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
        public KarachiAudioManager audioManager;
        public KarachiNavMeshStreamer navMeshStreamer;
        public Camera mainCamera;
        public GameObject titleScreenRoot;

        public static GameBootstrap Instance { get; private set; }
        public GameMode CurrentMode => GameStateService.CurrentMode;
        public SaveData CurrentSave { get; private set; }

        public event Action<GameMode, GameMode> GameModeChanged;

        private bool _hornWasHeld;

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Debug.LogError("[GameBootstrap] More than one GameBootstrap exists in the loaded scene.", this);
                enabled = false;
                return;
            }

            Instance = this;
            if (trafficManager == null) trafficManager = GetComponent<TrafficManager>();
            if (pedestrianManager == null) pedestrianManager = GetComponent<PedestrianManager>();
            if (audioManager == null) audioManager = GetComponent<KarachiAudioManager>();
            if (navMeshStreamer == null) navMeshStreamer = GetComponent<KarachiNavMeshStreamer>();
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

if (Application.isEditor || Debug.isDebugBuild)
            {
                if (GetComponent<KarachiDevelopmentConsole>() == null)
                    gameObject.AddComponent<KarachiDevelopmentConsole>();
            }

            if (skyController != null)
            {
                skyController.autoCycle = CurrentSave.autoCycle;
                skyController.SetTimePreset(CurrentSave.timePreset);
                skyController.SetWeather(CurrentSave.weather);
            }

            if (policeDirector != null && playerController != null)
                policeDirector.playerTransform = playerController.transform;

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

            if (trafficManager != null)
                trafficManager.Configure(worldStreamer, playerController != null ? playerController.transform : null, skyController);
            if (pedestrianManager != null)
                pedestrianManager.Configure(playerController != null ? playerController.transform : null, skyController);
            if (navMeshStreamer != null)
            {
                CityLifeProfileSO lifeProfile = pedestrianManager != null
                    ? pedestrianManager.profile
                    : null;
                navMeshStreamer.Configure(
                    playerController != null ? playerController.transform : null,
                    worldStreamer,
                    lifeProfile != null ? lifeProfile.desktopNavMeshVolume : new Vector3(280f, 70f, 280f),
                    lifeProfile != null ? lifeProfile.mobileNavMeshVolume : new Vector3(160f, 45f, 160f),
                    lifeProfile != null ? lifeProfile.navMeshRefreshDelaySeconds : 1.5f);
            }
            if (CurrentSave != null)
            {
                AudioListener.volume = CurrentSave.muted ? 0f : CurrentSave.masterVolume;
                if (audioManager != null)
                {
                    audioManager.SetMuted(CurrentSave.muted);
                    audioManager.SetRadioStation(CurrentSave.radioStation);
                }
            }

            // If the optional title UI is generated and assigned, wait for player input.
            // Keep the previous immediate free-roam behavior when the title UI is absent.
            if (titleScreenRoot != null)
                GameStateService.ReturnToTitle();
            else
                GameStateService.BeginPlay();
        }

        private void Update()
        {
            if (audioManager == null || playerController == null)
                return;
            if (!GameStateService.IsGameplayActive)
            {
                audioManager.UpdateEngineTelemetry(default, false);
                _hornWasHeld = false;
                return;
            }

            bool inCar = playerController.CurrentVehicle != null;
            bool inBoat = playerController.CurrentBoat != null;
            if (inCar)
                audioManager.UpdateEngineTelemetry(playerController.CurrentVehicle.Telemetry, true);
            else
                audioManager.UpdateEngineTelemetry(default, inBoat);

            bool hornHeld = false;
            if (playerController.CurrentVehicle != null &&
                playerController.CurrentVehicle.inputAdapter != null)
                hornHeld = playerController.CurrentVehicle.inputAdapter.Horn;
            else if (playerController.CurrentBoat != null &&
                playerController.CurrentBoat.inputAdapter != null)
                hornHeld = playerController.CurrentBoat.inputAdapter.Horn;

            if (hornHeld && !_hornWasHeld)
                audioManager.PlayHorn();
            _hornWasHeld = hornHeld;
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
                if (!Application.isMobilePlatform)
                {
                    Cursor.lockState = CursorLockMode.None;
                    Cursor.visible = true;
                }
                Instance = null;
            }
        }

        private void RelayGameModeChanged(GameMode previous, GameMode next)
        {
            if (!Application.isMobilePlatform)
            {
                if (next == GameMode.Paused || next == GameMode.Title || next == GameMode.Loading)
                {
                    Cursor.lockState = CursorLockMode.None;
                    Cursor.visible = true;
                }
                else if (next == GameMode.Playing)
                {
                    Cursor.lockState = CursorLockMode.Locked;
                    Cursor.visible = false;
                }
            }

            GameModeChanged?.Invoke(previous, next);
        }

        public void BeginPlay() => GameStateService.BeginPlay();

        public void SetPaused(bool paused)
        {
            if (paused) GameStateService.Pause();
            else GameStateService.Resume();
        }

        public void SetGraphicsQuality(GraphicsQuality quality)
        {
            if (!Enum.IsDefined(typeof(GraphicsQuality), quality))
            {
                Debug.LogWarning("[GameBootstrap] Ignored an invalid graphics quality value.", this);
                return;
            }

            if (CurrentSave == null)
                CurrentSave = SaveSystem.Load();

            CurrentSave.graphicsQuality = quality;
            CurrentSave.graphicsSettings = GraphicsScalabilitySettings.FromPreset(quality);
            ScalabilityManager.ApplyToUnity(
                CurrentSave.graphicsQuality,
                CurrentSave.graphicsSettings,
                mainCamera);
            SaveProgress();
        }

        public void SetMuted(bool muted)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.muted = muted;
            if (audioManager != null) audioManager.SetMuted(muted);
            AudioListener.volume = muted ? 0f : CurrentSave.masterVolume;
            SaveProgress();
        }

        public void SetMasterVolume(float volume)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.masterVolume = Mathf.Clamp01(volume);
            AudioListener.volume = CurrentSave.muted ? 0f : CurrentSave.masterVolume;
            SaveProgress();
        }

        public void SetRadioStation(RadioStationId station)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.radioStation = station;
            if (audioManager != null) audioManager.SetRadioStation(station);
            SaveProgress();
        }

        public void SetTimePreset(TimePreset preset)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.timePreset = preset;
            if (skyController != null) skyController.SetTimePreset(preset);
            SaveProgress();
        }

        public void SetWeather(WeatherMode weather)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.weather = weather;
            if (skyController != null) skyController.SetWeather(weather);
            SaveProgress();
        }

        public void SetAutoCycle(bool enabled)
        {
            if (CurrentSave == null) CurrentSave = SaveSystem.Load();
            CurrentSave.autoCycle = enabled;
            if (skyController != null) skyController.autoCycle = enabled;
            SaveProgress();
        }

        public void SaveProgress()
        {
            if (CurrentSave != null) SaveSystem.Save(CurrentSave);
        }
    }
}
