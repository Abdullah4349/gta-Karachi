using Karachi.Core;
using Karachi.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>Lightweight free-roam HUD for money, environment, movement mode and speed.</summary>
    public sealed class KarachiRuntimeHudController : MonoBehaviour
    {
        public GameObject hudRoot;
        public Text moneyText;
        public Text environmentText;
        public Text modeText;
        public Text speedText;
        public Button pauseButton;

        private bool _pauseButtonWired;
        private GameBootstrap _bootstrap;
        private PlayerController _player;
        private float _refreshTimer;

        public void Initialize()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_player == null && _bootstrap != null) _player = _bootstrap.playerController;
            if (!_pauseButtonWired && pauseButton != null)
            {
                pauseButton.onClick.AddListener(PauseGame);
                _pauseButtonWired = true;
            }
        }

        private void PauseGame()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_bootstrap != null && _bootstrap.CurrentMode == GameMode.Playing)
                _bootstrap.SetPaused(true);
        }

        private void Start()
        {
            Initialize();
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

        private void HandleGameModeChanged(GameMode previous, GameMode next)
        {
            if (hudRoot != null)
                hudRoot.SetActive(next == GameMode.Playing);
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

            float speed = GetCurrentSpeedKph();
            if (speedText != null)
                speedText.text = speed.ToString("000") + " KM/H";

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