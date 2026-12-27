using Karachi.Core;
using Karachi.Gameplay;
using UnityEngine;
using UnityEngine.UI;

namespace Karachi.UI
{
    /// <summary>Title-screen flow for starting free roam, opening controls and exiting the application.</summary>
    public sealed class KarachiTitleScreenController : MonoBehaviour
    {
        public GameObject titleRoot;
        public Button startButton;
        public Button controlsButton;
        public Button quitButton;
        public Text statusText;
        public KarachiControlRebindingPanel controlsPanel;

        private GameBootstrap _bootstrap;
        private bool _listenersWired;

        public void Initialize()
        {
            WireListeners();
            if (_bootstrap == null)
                _bootstrap = GameBootstrap.Instance;
            if (controlsPanel == null)
                controlsPanel = GetComponent<KarachiControlRebindingPanel>();
        }

        private void Awake()
        {
            WireListeners();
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

        private void WireListeners()
        {
            if (_listenersWired) return;
            if (startButton == null && controlsButton == null && quitButton == null)
                return;

            if (startButton != null) startButton.onClick.AddListener(StartFreeRoam);
            if (controlsButton != null) controlsButton.onClick.AddListener(OpenControls);
            if (quitButton != null) quitButton.onClick.AddListener(Quit);
            _listenersWired = true;
        }

        private void HandleGameModeChanged(GameMode previous, GameMode next)
        {
            if (titleRoot != null)
                titleRoot.SetActive(next == GameMode.Title);
        }

        public void StartFreeRoam()
        {
            if (_bootstrap == null) _bootstrap = GameBootstrap.Instance;
            if (_bootstrap != null)
                _bootstrap.BeginPlay();
        }

        public void OpenControls()
        {
            if (controlsPanel == null)
                controlsPanel = GetComponent<KarachiControlRebindingPanel>();

            if (controlsPanel != null)
            {
                controlsPanel.OpenPanel();
                SetStatus("Change keyboard and gamepad bindings, then close the controls panel to return.");
            }
            else
            {
                SetStatus("Controls: WASD move, mouse look, E interact, Shift sprint, Space jump. Generate the controls rebinding UI for custom bindings.");
            }
        }

        public void Quit()
        {
            if (_bootstrap != null)
                _bootstrap.SaveProgress();
#if UNITY_EDITOR
            Debug.Log("[Karachi Title] Quit requested. Application.Quit is ignored in the Unity Editor.");
#else
            Application.Quit();
#endif
        }

        private void SetStatus(string message)
        {
            if (statusText != null)
                statusText.text = message ?? string.Empty;
        }
    }
}