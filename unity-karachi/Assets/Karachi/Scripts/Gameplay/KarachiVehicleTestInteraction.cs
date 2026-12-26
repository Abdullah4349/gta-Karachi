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

        private KarachiVehicleController _vehicle;
        private PlayerController _player;
        private KarachiCameraRig _cameraRig;

        private void Awake()
        {
            _vehicle = GetComponent<KarachiVehicleController>();
        }

        private void Update()
        {
            if (_vehicle == null)
            {
                return;
            }

            // Keep the reference after entering: PlayerController disables its own GameObject.
            if (_player == null)
            {
                _player = FindFirstObjectByType<PlayerController>();
            }

            if (_player == null)
            {
                return;
            }

            bool playerIsDrivingThisVehicle = _player.CurrentVehicle == _vehicle;

            if (playerIsDrivingThisVehicle)
            {
                if (Input.GetKeyDown(KeyCode.E))
                {
                    _player.ExitVehicle();

                    if (_cameraRig == null)
                    {
                        _cameraRig = FindFirstObjectByType<KarachiCameraRig>();
                    }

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
            if (distance > interactionDistance || !Input.GetKeyDown(KeyCode.E))
            {
                return;
            }

            if (_cameraRig == null)
            {
                _cameraRig = FindFirstObjectByType<KarachiCameraRig>();
            }

            _player.EnterVehicle(_vehicle);

            if (_cameraRig != null)
            {
                _cameraRig.SetTarget(transform);
            }
        }

        private void OnGUI()
        {
            if (!showPrompt || _player == null)
            {
                return;
            }

            string message;

            if (_player.CurrentVehicle == _vehicle)
            {
                message = "E   Exit vehicle";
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

                message = "E   Enter " + vehicleName;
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
}
