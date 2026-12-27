using System.Collections;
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
        private bool _sequenceActive;
        private Transform _doorPivot;
        private Quaternion _doorClosedRotation;

        private void Awake()
        {
            _vehicle = GetComponent<KarachiVehicleController>();
            _doorPivot = FindDoorPivot(transform);
            if (_doorPivot != null) _doorClosedRotation = _doorPivot.localRotation;
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || _vehicle == null || _sequenceActive)
                return;

            ResolveSceneReferences();
            if (_player == null)
                return;

            bool playerIsDrivingThisVehicle = _player.CurrentVehicle == _vehicle;

            if (playerIsDrivingThisVehicle)
            {
                bool exitInteractPressed = _player.ConsumeInteractPressed();
                if (exitInteractPressed)
                {
                    StartCoroutine(ExitVehicleSequence());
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

            bool interactPressed = _player.ConsumeInteractPressed();
            if (!interactPressed)
                return;

            StartCoroutine(EnterVehicleSequence());
        }


        private IEnumerator EnterVehicleSequence()
        {
            _sequenceActive = true;
            CharacterController controller = _player.GetComponent<CharacterController>();
            if (controller != null && controller.enabled) controller.enabled = false;
            Vector3 doorPosition = transform.position + transform.right * 1.05f;
            doorPosition.y = _player.transform.position.y;
            Quaternion facing = Quaternion.LookRotation(-transform.right, Vector3.up);
            float elapsed = 0f;
            Vector3 start = _player.transform.position;
            while (elapsed < 0.28f)
            {
                elapsed += Time.deltaTime;
                float t = Mathf.Clamp01(elapsed / 0.28f);
                _player.transform.position = Vector3.Lerp(start, doorPosition, t);
                _player.transform.rotation = Quaternion.Slerp(_player.transform.rotation, facing, t);
                yield return null;
            }
            yield return AnimateDoor(true, 0.22f);
            yield return new WaitForSeconds(0.12f);
            if (controller != null) controller.enabled = true;
            _player.EnterVehicle(_vehicle);
            if (_cameraRig != null) _cameraRig.SetTarget(transform);
            yield return new WaitForSeconds(0.16f);
            yield return AnimateDoor(false, 0.2f);
            _sequenceActive = false;
        }

        private IEnumerator ExitVehicleSequence()
        {
            _sequenceActive = true;
            yield return AnimateDoor(true, 0.2f);
            Rigidbody body = _vehicle != null ? _vehicle.GetComponent<Rigidbody>() : null;
            Vector3 vehicleVelocity = body != null ? body.velocity : Vector3.zero;
            _player.ExitVehicle();
            if (_player.InVehicle)
            {
                yield return AnimateDoor(false, 0.2f);
                _sequenceActive = false;
                yield break;
            }

            float speed = new Vector3(vehicleVelocity.x, 0f, vehicleVelocity.z).magnitude;
            if (speed > 6f)
            {
                Vector3 impulse = vehicleVelocity * 0.58f + transform.right * 1.2f + Vector3.up * 2.0f;
                _player.ApplyExternalImpulse(impulse);
            }
            else
            {
                CharacterController playerController = _player.GetComponent<CharacterController>();
                if (playerController != null && playerController.enabled) playerController.enabled = false;
                Vector3 safeExit = _player.transform.position;
                Vector3 stepStart = safeExit + transform.forward * 0.42f;
                _player.transform.position = stepStart;
                Quaternion exitFacing = Quaternion.LookRotation(transform.right, Vector3.up);
                float stepElapsed = 0f;
                while (stepElapsed < 0.2f)
                {
                    stepElapsed += Time.deltaTime;
                    float t = Mathf.Clamp01(stepElapsed / 0.2f);
                    _player.transform.position = Vector3.Lerp(stepStart, safeExit, t);
                    _player.transform.rotation = Quaternion.Slerp(_player.transform.rotation, exitFacing, t);
                    yield return null;
                }
                _player.transform.position = safeExit;
                if (playerController != null) playerController.enabled = true;
            }
            if (_cameraRig != null) _cameraRig.SetTarget(_player.transform);
            yield return new WaitForSeconds(0.12f);
            yield return AnimateDoor(false, 0.2f);
            _sequenceActive = false;
        }

        private IEnumerator AnimateDoor(bool open, float duration)
        {
            if (_doorPivot == null) yield break;
            Quaternion from = _doorPivot.localRotation;
            Quaternion to = open
                ? _doorClosedRotation * Quaternion.Euler(0f, -62f, 0f)
                : _doorClosedRotation;
            float elapsed = 0f;
            while (elapsed < duration)
            {
                elapsed += Time.deltaTime;
                _doorPivot.localRotation = Quaternion.Slerp(from, to, Mathf.Clamp01(elapsed / duration));
                yield return null;
            }
            _doorPivot.localRotation = to;
        }

        private static Transform FindDoorPivot(Transform root)
        {
            Transform[] children = root.GetComponentsInChildren<Transform>(true);
            for (int i = 0; i < children.Length; i++)
                if (children[i] != root && children[i].name.IndexOf("door", System.StringComparison.OrdinalIgnoreCase) >= 0)
                    return children[i];
            return null;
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

            bool interactPressed = _player.ConsumeInteractPressed();
            if (!interactPressed) return;

            if (isPassenger)
            {
                _player.ExitVehicle();
                ResolveSceneReferences();
                if (_cameraRig != null)
                    _cameraRig.SetTarget(_player.InVehicle ? transform : _player.transform);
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
