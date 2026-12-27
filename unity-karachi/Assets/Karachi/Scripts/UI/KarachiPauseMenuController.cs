using Karachi.Audio;
using Karachi.Core;
using Karachi.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>Pause/settings controller for the generated in-game pause panel.</summary>
    public sealed class KarachiPauseMenuController : MonoBehaviour
    {
        public GameObject pauseRoot;
        public Button resumeButton;
        public Button controlsButton;
        public Dropdown graphicsDropdown;
        public Dropdown timeDropdown;
        public Dropdown weatherDropdown;
        public Dropdown radioDropdown;
        public Toggle muteToggle;
        public Toggle autoCycleToggle;
        public Text statusText;
        public KarachiControlRebindingPanel controlsPanel;

        private GameBootstrap _bootstrap;
        private bool _refreshing;

        private bool _listenersWired;

        private void Awake()
        {
            WireListeners();
        }

        public void Initialize()
        {
            WireListeners();
            if (pauseRoot != null)
                pauseRoot.SetActive(false);
            if (controlsPanel == null)
                controlsPanel = GetComponent<KarachiControlRebindingPanel>();
            RefreshFromSave();
        }

        private void WireListeners()
        {
            if (_listenersWired) return;
            if (resumeButton == null && controlsButton == null && graphicsDropdown == null &&
                timeDropdown == null && weatherDropdown == null && radioDropdown == null &&
                muteToggle == null && autoCycleToggle == null)
                return;

            if (resumeButton != null) resumeButton.onClick.AddListener(Resume);
            if (controlsButton != null) controlsButton.onClick.AddListener(OpenControls);
            if (graphicsDropdown != null) graphicsDropdown.onValueChanged.AddListener(SetGraphics);
            if (timeDropdown != null) timeDropdown.onValueChanged.AddListener(SetTime);
            if (weatherDropdown != null) weatherDropdown.onValueChanged.AddListener(SetWeather);
            if (radioDropdown != null) radioDropdown.onValueChanged.AddListener(SetRadio);
            if (muteToggle != null) muteToggle.onValueChanged.AddListener(SetMuted);
            if (autoCycleToggle != null) autoCycleToggle.onValueChanged.AddListener(SetAutoCycle);
            _listenersWired = true;
        }

        private void Start()
        {
            _bootstrap = GameBootstrap.Instance;
            if (_bootstrap != null)
            {
                _bootstrap.GameModeChanged += HandleGameModeChanged;
                HandleGameModeChanged(_bootstrap.CurrentMode, _bootstrap.CurrentMode);
            }
        }

        private void OnDestroy()
        {
            if (_bootstrap != null)
                _bootstrap.GameModeChanged -= HandleGameModeChanged;
        }

        public void TogglePause()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_bootstrap == null) return;

            if (_bootstrap.CurrentMode == GameMode.Playing)
                _bootstrap.SetPaused(true);
            else if (_bootstrap.CurrentMode == GameMode.Paused)
                _bootstrap.SetPaused(false);
        }

        public void Resume()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_bootstrap != null)
                _bootstrap.SetPaused(false);
        }

        public void OpenControls()
        {
            if (controlsPanel == null)
                controlsPanel = GetComponent<KarachiControlRebindingPanel>();
            if (controlsPanel != null)
                controlsPanel.OpenPanel();
            else
                SetStatus("Controls panel has not been generated. Run the Stage 1 controls UI setup menu.");
        }

        private void HandleGameModeChanged(GameMode previous, GameMode next)
        {
            if (pauseRoot != null)
                pauseRoot.SetActive(next == GameMode.Paused);
            if (next == GameMode.Paused)
                RefreshFromSave();
        }

        private void RefreshFromSave()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_bootstrap == null || _bootstrap.CurrentSave == null) return;

            _refreshing = true;
            SaveData save = _bootstrap.CurrentSave;
            if (graphicsDropdown != null)
                graphicsDropdown.SetValueWithoutNotify(Mathf.Clamp((int)save.graphicsQuality, 0, 3));
            if (timeDropdown != null)
                timeDropdown.SetValueWithoutNotify(Mathf.Clamp((int)save.timePreset, 0, 3));
            if (weatherDropdown != null)
                weatherDropdown.SetValueWithoutNotify(Mathf.Clamp((int)save.weather, 0, 2));
            if (radioDropdown != null)
                radioDropdown.SetValueWithoutNotify(Mathf.Clamp((int)save.radioStation, 0, 4));
            if (muteToggle != null)
                muteToggle.SetIsOnWithoutNotify(save.muted);
            if (autoCycleToggle != null)
                autoCycleToggle.SetIsOnWithoutNotify(save.autoCycle);
            _refreshing = false;
        }

        private void SetGraphics(int value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetGraphicsQuality((GraphicsQuality)Mathf.Clamp(value, 0, 3));
            SetStatus("Graphics quality updated.");
        }

        private void SetTime(int value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetTimePreset((TimePreset)Mathf.Clamp(value, 0, 3));
            SetStatus("Time preset updated.");
        }

        private void SetWeather(int value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetWeather((WeatherMode)Mathf.Clamp(value, 0, 2));
            SetStatus("Weather updated.");
        }

        private void SetRadio(int value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetRadioStation((RadioStationId)Mathf.Clamp(value, 0, 4));
            SetStatus("Radio station updated.");
        }

        private void SetMuted(bool value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetMuted(value);
            SetStatus(value ? "Audio muted." : "Audio enabled.");
        }

        private void SetAutoCycle(bool value)
        {
            if (_refreshing || _bootstrap == null) return;
            _bootstrap.SetAutoCycle(value);
            SetStatus(value ? "Automatic time cycle enabled." : "Automatic time cycle disabled.");
        }

        private void SetStatus(string message)
        {
            if (statusText != null)
                statusText.text = message ?? string.Empty;
        }
    }
}