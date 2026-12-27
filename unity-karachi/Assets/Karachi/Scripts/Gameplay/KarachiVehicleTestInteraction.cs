using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Temporary interaction bridge for the first driveable vehicle test.
    /// Press E near the vehicle to enter; press E again to exit.
    /// The component stays on the vehicle so it remains active while the player object is disabled.
    /// </summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(KarachiVehicleController))]
    public sealed class KarachiVehicleTestInteraction : MonoBehaviour
    {
        [Min(1f)]
        public float interactionDistance = 4.8f;

        public bool showPrompt = true;

        [Header("Scene References")]
        [SerializeField] private PlayerController _player;
        [SerializeField] private KarachiCameraRig _cameraRig;

        private KarachiVehicleController _vehicle;

        private void Awake()
        {
            _vehicle = GetComponent<KarachiVehicleController>();
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || _vehicle == null)
                return;

            ResolveSceneReferences();
            if (_player == null)
                return;

            bool playerIsDrivingThisVehicle = _player.CurrentVehicle == _vehicle;

            if (playerIsDrivingThisVehicle)
            {
                bool interactPressed = KarachiInputService.InteractPressedThisFrame ||
                    _player.ConsumeVirtualInteractPressed();
                if (interactPressed)
                {
                    _player.ExitVehicle();

                    ResolveSceneReferences();
                    if (_cameraRig != null)
                    {
                        _cameraRig.SetTarget(_player.transform);
                    }
                }

                return;
            }

            if (!_player.gameObject.activeInHierarchy)
            {
                return;
            }

            float distance = Vector3.Distance(_player.transform.position, transform.position);
            if (distance > interactionDistance)
                return;

            bool interactPressed = KarachiInputService.InteractPressedThisFrame ||
                _player.ConsumeVirtualInteractPressed();
            if (!interactPressed)
                return;

            _player.EnterVehicle(_vehicle);

            if (_cameraRig != null)
            {
                _cameraRig.SetTarget(transform);
            }
        }

        private void ResolveSceneReferences()
        {
            if (_player != null && _cameraRig != null)
                return;

            GameBootstrap bootstrap = GameBootstrap.Instance;
            if (bootstrap == null)
                return;

            if (_player == null)
                _player = bootstrap.playerController;

            if (_cameraRig == null && bootstrap.mainCamera != null)
                _cameraRig = bootstrap.mainCamera.GetComponent<KarachiCameraRig>();
        }

        private void OnGUI()
        {
            if (!GameStateService.IsGameplayActive || !showPrompt || _player == null)
            {
                return;
            }

            string message;

            if (_player.CurrentVehicle == _vehicle)
            {
                message = KarachiInputService.GetBindingDisplayString("Interact") + "   Exit vehicle";
            }
            else
            {
                if (!_player.gameObject.activeInHierarchy ||
                    Vector3.Distance(_player.transform.position, transform.position) > interactionDistance)
                {
                    return;
                }

                string vehicleName = _vehicle != null && _vehicle.profile != null
                    ? _vehicle.profile.displayName
                    : "Mehran";

                message = KarachiInputService.GetBindingDisplayString("Interact") + "   Enter " + vehicleName;
            }

            const float width = 240f;
            const float height = 34f;
            var rect = new Rect((Screen.width - width) * 0.5f, Screen.height - 86f, width, height);
            GUI.Box(rect, message);
        }

        private void OnDrawGizmosSelected()
        {
            Gizmos.color = new Color(1f, 0.45f, 0.05f, 0.8f);
            Gizmos.DrawWireSphere(transform.position, interactionDistance);
        }
    }

    /// <summary>Enter/exit bridge for the free-roam boat. Lives on the boat so it remains active while the player is seated.</summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(BoatBuoyancyController))]
    public sealed class KarachiBoatTestInteraction : MonoBehaviour
    {
        [Min(1f)] public float interactionDistance = 5.5f;
        public bool showPrompt = true;

        [SerializeField] private PlayerController _player;
        [SerializeField] private KarachiCameraRig _cameraRig;
        private BoatBuoyancyController _boat;

        private void Awake()
        {
            _boat = GetComponent<BoatBuoyancyController>();
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || _boat == null) return;
            ResolveSceneReferences();
            if (_player == null) return;

            bool isPassenger = _player.CurrentBoat == _boat;
            if (!isPassenger && !_player.gameObject.activeInHierarchy) return;
            if (!isPassenger &&
                Vector3.Distance(_player.transform.position, transform.position) > interactionDistance)
                return;

            bool interactPressed = KarachiInputService.InteractPressedThisFrame ||
                _player.ConsumeVirtualInteractPressed();
            if (!interactPressed) return;

            if (isPassenger)
            {
                _player.ExitVehicle();
                ResolveSceneReferences();
                if (_cameraRig != null) _cameraRig.SetTarget(_player.transform);
            }
            else
            {
                _player.EnterBoat(_boat);
                if (_cameraRig != null) _cameraRig.SetTarget(transform);
            }
        }

        private void ResolveSceneReferences()
        {
            if (_player != null && _cameraRig != null) return;
            GameBootstrap bootstrap = GameBootstrap.Instance;
            if (bootstrap == null) return;
            if (_player == null) _player = bootstrap.playerController;
            if (_cameraRig == null && bootstrap.mainCamera != null)
                _cameraRig = bootstrap.mainCamera.GetComponent<KarachiCameraRig>();
        }

        private void OnGUI()
        {
            if (!GameStateService.IsGameplayActive || !showPrompt || _player == null) return;
            bool isPassenger = _player.CurrentBoat == _boat;
            if (!isPassenger &&
                (!_player.gameObject.activeInHierarchy ||
                 Vector3.Distance(_player.transform.position, transform.position) > interactionDistance))
                return;

            string action = isPassenger ? "Exit boat" : "Enter boat";
            string key = KarachiInputService.GetBindingDisplayString("Interact");
            const float width = 220f;
            const float height = 34f;
            GUI.Box(new Rect((Screen.width - width) * 0.5f, Screen.height - 86f, width, height),
                key + "   " + action);
        }

        private void OnDrawGizmosSelected()
        {
            Gizmos.color = new Color(0.1f, 0.7f, 1f, 0.8f);
            Gizmos.DrawWireSphere(transform.position, interactionDistance);
        }
    }

}
