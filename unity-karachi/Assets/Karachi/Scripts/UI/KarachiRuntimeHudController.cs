using Karachi.Core;
using Karachi.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>Free-roam HUD and mobile pause-button bridge.</summary>
    public sealed class KarachiRuntimeHudController : MonoBehaviour
    {
        public GameObject hudRoot;
        public Text moneyText;
        public Text environmentText;
        public Text modeText;
        public Text speedText;
        public Button pauseButton;

        private GameBootstrap _bootstrap;
        private PlayerController _player;
        private float _refreshTimer;
        private Button _wiredPauseButton;

        public void Initialize()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_player == null && _bootstrap != null) _player = _bootstrap.playerController;
            if (_wiredPauseButton != pauseButton)
            {
                if (_wiredPauseButton != null)
                    _wiredPauseButton.onClick.RemoveListener(TogglePause);
                _wiredPauseButton = pauseButton;
                if (_wiredPauseButton != null)
                    _wiredPauseButton.onClick.AddListener(TogglePause);
            }
            if (_bootstrap != null)
                HandleGameModeChanged(_bootstrap.CurrentMode, _bootstrap.CurrentMode);
        }

        private void Start()
        {
            Initialize();
            if (_bootstrap != null)
                _bootstrap.GameModeChanged += HandleGameModeChanged;
        }

        private void OnDestroy()
        {
            if (_bootstrap != null)
                _bootstrap.GameModeChanged -= HandleGameModeChanged;
            if (_wiredPauseButton != null)
                _wiredPauseButton.onClick.RemoveListener(TogglePause);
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

        private void HandleGameModeChanged(GameMode previous, GameMode next)
        {
            if (hudRoot != null)
                hudRoot.SetActive(next == GameMode.Playing);
            if (pauseButton != null)
                pauseButton.gameObject.SetActive(Application.isMobilePlatform && next == GameMode.Playing);
        }

        private void Update()
        {
            if (_bootstrap == null || _player == null || !GameStateService.IsGameplayActive)
                return;

            _refreshTimer -= Time.unscaledDeltaTime;
            if (_refreshTimer > 0f) return;
            _refreshTimer = 0.2f;

            SaveData save = _bootstrap.CurrentSave;
            if (moneyText != null && save != null)
                moneyText.text = "CASH  PKR " + save.money.ToString("N0");

            if (environmentText != null && save != null)
                environmentText.text = "KARACHI  |  " + save.timePreset.ToString().ToUpperInvariant() +
                    "  |  " + save.weather.ToString().ToUpperInvariant();

            if (speedText != null)
                speedText.text = GetCurrentSpeedKph().ToString("000") + " KM/H";

            if (modeText != null)
            {
                string mode = _player.CurrentBoat != null ? "BOAT" :
                    _player.CurrentVehicle != null ? "DRIVING" : "ON FOOT";
                modeText.text = mode + "  |  FREE ROAM";
            }
        }

        private float GetCurrentSpeedKph()
        {
            Rigidbody body = null;
            if (_player.CurrentVehicle != null)
                body = _player.CurrentVehicle.GetComponent<Rigidbody>();
            else if (_player.CurrentBoat != null)
                body = _player.CurrentBoat.GetComponent<Rigidbody>();

            if (body != null)
                return body.linearVelocity.magnitude * 3.6f;

            CharacterController character = _player.GetComponent<CharacterController>();
            return character != null ? character.velocity.magnitude * 3.6f : 0f;
        }
    }
}