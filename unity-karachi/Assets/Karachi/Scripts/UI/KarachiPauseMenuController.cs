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
        public Button graphicsButton;
        public Text graphicsValue;
        public Button timeButton;
        public Text timeValue;
        public Button weatherButton;
        public Text weatherValue;
        public Button radioButton;
        public Text radioValue;
        public Toggle muteToggle;
        public Toggle autoCycleToggle;
        public Text statusText;
        public KarachiControlRebindingPanel controlsPanel;

        private GameBootstrap _bootstrap;
        private bool _listenersWired;
        private bool _refreshing;
        private int _graphicsIndex;
        private int _timeIndex;
        private int _weatherIndex;
        private int _radioIndex;

        private static readonly string[] GraphicsNames = { "Low", "Medium", "High", "Ultra" };
        private static readonly string[] TimeNames = { "Morning", "Noon", "Golden Hour", "Night" };
        private static readonly string[] WeatherNames = { "Clear", "Haze", "Rain" };
        private static readonly string[] RadioNames = { "Off", "Synthwave", "Qawwali", "Retro FM", "Lo-fi" };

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
            if (resumeButton == null && controlsButton == null && graphicsButton == null &&
                timeButton == null && weatherButton == null && radioButton == null &&
                muteToggle == null && autoCycleToggle == null)
                return;

            if (resumeButton != null) resumeButton.onClick.AddListener(Resume);
            if (controlsButton != null) controlsButton.onClick.AddListener(OpenControls);
            if (graphicsButton != null) graphicsButton.onClick.AddListener(CycleGraphics);
            if (timeButton != null) timeButton.onClick.AddListener(CycleTime);
            if (weatherButton != null) weatherButton.onClick.AddListener(CycleWeather);
            if (radioButton != null) radioButton.onClick.AddListener(CycleRadio);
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
            _graphicsIndex = Mathf.Clamp((int)save.graphicsQuality, 0, GraphicsNames.Length - 1);
            _timeIndex = Mathf.Clamp((int)save.timePreset, 0, TimeNames.Length - 1);
            _weatherIndex = Mathf.Clamp((int)save.weather, 0, WeatherNames.Length - 1);
            _radioIndex = Mathf.Clamp((int)save.radioStation, 0, RadioNames.Length - 1);
            if (muteToggle != null) muteToggle.SetIsOnWithoutNotify(save.muted);
            if (autoCycleToggle != null) autoCycleToggle.SetIsOnWithoutNotify(save.autoCycle);
            RefreshSettingLabels();
            _refreshing = false;
        }

        private void CycleGraphics()
        {
            if (_refreshing || _bootstrap == null) return;
            _graphicsIndex = (_graphicsIndex + 1) % GraphicsNames.Length;
            _bootstrap.SetGraphicsQuality((GraphicsQuality)_graphicsIndex);
            RefreshSettingLabels();
            SetStatus("Graphics quality: " + GraphicsNames[_graphicsIndex]);
        }

        private void CycleTime()
        {
            if (_refreshing || _bootstrap == null) return;
            _timeIndex = (_timeIndex + 1) % TimeNames.Length;
            _bootstrap.SetTimePreset((TimePreset)_timeIndex);
            RefreshSettingLabels();
            SetStatus("Time: " + TimeNames[_timeIndex]);
        }

        private void CycleWeather()
        {
            if (_refreshing || _bootstrap == null) return;
            _weatherIndex = (_weatherIndex + 1) % WeatherNames.Length;
            _bootstrap.SetWeather((WeatherMode)_weatherIndex);
            RefreshSettingLabels();
            SetStatus("Weather: " + WeatherNames[_weatherIndex]);
        }

        private void CycleRadio()
        {
            if (_refreshing || _bootstrap == null) return;
            _radioIndex = (_radioIndex + 1) % RadioNames.Length;
            _bootstrap.SetRadioStation((RadioStationId)_radioIndex);
            RefreshSettingLabels();
            SetStatus("Radio: " + RadioNames[_radioIndex]);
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

        private void RefreshSettingLabels()
        {
            if (graphicsValue != null) graphicsValue.text = GraphicsNames[_graphicsIndex];
            if (timeValue != null) timeValue.text = TimeNames[_timeIndex];
            if (weatherValue != null) weatherValue.text = WeatherNames[_weatherIndex];
            if (radioValue != null) radioValue.text = RadioNames[_radioIndex];
        }

        private void SetStatus(string message)
        {
            if (statusText != null)
                statusText.text = message ?? string.Empty;
        }
    }
}