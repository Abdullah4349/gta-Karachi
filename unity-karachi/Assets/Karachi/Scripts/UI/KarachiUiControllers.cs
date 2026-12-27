using Karachi.AI;
using Karachi.Core;
using Karachi.Gameplay;
using Karachi.Vehicles;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;

namespace Karachi.UI
{
    /// <summary>
    /// Minimal uGUI HUD binder exposing wallet, speed, gear, wanted stars, district/neighborhood, and health.
    /// Assign Text/Image references inside Unity Inspector.
    /// </summary>
    public sealed class HudController : MonoBehaviour
    {
        public GameBootstrap bootstrap;
        public PoliceDirector policeDirector;
        public PlayerController player;

        [Header("uGUI References")]
        public Text moneyText;
        public Text speedText;
        public Text gearText;
        public Text districtText;
        public Text wantedText;
        public Text healthText;

        private void Update()
        {
            if (bootstrap == null) return;
            if (moneyText != null && bootstrap.CurrentSave != null)
            {
                moneyText.text = $"Rs. {bootstrap.CurrentSave.money:N0}";
            }
            if (districtText != null && bootstrap.worldStreamer != null)
            {
                var nb = bootstrap.worldStreamer.CurrentNeighborhood;
                districtText.text = string.IsNullOrEmpty(nb.name) ? "Saddar · Karachi" : $"{nb.name}";
            }
            if (policeDirector != null && wantedText != null)
            {
                wantedText.text = policeDirector.wantedStars > 0
                    ? new string('★', policeDirector.wantedStars)
                    : string.Empty;
            }
            if (player != null)
            {
                if (healthText != null) healthText.text = $"HP {Mathf.RoundToInt(player.health)}";
                if (player.CurrentVehicle != null)
                {
                    var tel = player.CurrentVehicle.Telemetry;
                    if (speedText != null) speedText.text = $"{Mathf.RoundToInt(tel.speedKmh)} KM/H";
                    if (gearText != null) gearText.text = $"G{tel.gearLabel}";
                }
                else
                {
                    if (speedText != null) speedText.text = string.Empty;
                    if (gearText != null) gearText.text = string.Empty;
                }
            }
        }
    }

    /// <summary>
    /// Mobile touch control bridge feeding VirtualInputState to both PlayerController and VehicleInputAdapter.
    /// Wire Unity EventTrigger PointerDown/PointerUp callbacks in Canvas.
    /// </summary>
    public sealed class MobileTouchControls : MonoBehaviour
    {
        public PlayerController player;
        public VirtualInputState state;
        public GameObject onFootControlsRoot;
        public GameObject vehicleControlsRoot;
        public GameObject boatControlsRoot;

        private void Update()
        {
            if (player == null) return;
            bool gameplay = Application.isMobilePlatform && GameStateService.IsGameplayActive;
            bool onFoot = gameplay && !player.InVehicle;
            bool inBoat = gameplay && player.CurrentBoat != null;
            bool inVehicle = gameplay && player.CurrentVehicle != null;

            if (onFootControlsRoot != null && onFootControlsRoot.activeSelf != onFoot)
                onFootControlsRoot.SetActive(onFoot);
            if (vehicleControlsRoot != null && vehicleControlsRoot.activeSelf != inVehicle)
                vehicleControlsRoot.SetActive(inVehicle);
            if (boatControlsRoot != null && boatControlsRoot.activeSelf != inBoat)
                boatControlsRoot.SetActive(inBoat);
        }

        public void SetThrottle(bool held) { state.throttle = held; Push(); }
        public void SetBrake(bool held) { state.brake = held; Push(); }
        public void SetSteerLeft(bool held) { state.steerLeft = held; Push(); }
        public void SetSteerRight(bool held) { state.steerRight = held; Push(); }
        public void SetHandbrake(bool held) { state.handbrake = held; Push(); }
        public void SetBoost(bool held) { state.boost = held; Push(); }
        public void SetHorn(bool held) { state.horn = held; Push(); }
        public void SetJump(bool held) { state.jump = held; Push(); }
        public void SetSprint(bool held) { state.sprint = held; Push(); }
        public void SetInteract(bool held) { state.interact = held; Push(); }
        public void SetJoystick(Vector2 axis) { state.moveX = axis.x; state.moveY = axis.y; Push(); }

        private void Push()
        {
            if (player == null) return;
            bool mobile = Application.isMobilePlatform;
            player.SetVirtualInput(state, mobile);
            if (player.CurrentVehicle != null && player.CurrentVehicle.inputAdapter != null)
            {
                player.CurrentVehicle.inputAdapter.UseVirtualTouch = Application.isMobilePlatform;
                player.CurrentVehicle.inputAdapter.VirtualInput = state;
            }
            if (player.CurrentBoat != null && player.CurrentBoat.inputAdapter != null)
            {
                player.CurrentBoat.inputAdapter.UseVirtualTouch = Application.isMobilePlatform;
                player.CurrentBoat.inputAdapter.VirtualInput = state;
            }
        }
    }




    /// <summary>Constrains touch controls to the platform safe area on notched/rounded displays.</summary>
    [RequireComponent(typeof(RectTransform))]
    public sealed class MobileSafeAreaFitter : MonoBehaviour
    {
        private Rect _lastSafeArea;
        private Vector2Int _lastResolution;

        private void OnEnable() => ApplySafeArea();

        private void Update()
        {
            if (_lastSafeArea != Screen.safeArea ||
                _lastResolution.x != Screen.width || _lastResolution.y != Screen.height)
                ApplySafeArea();
        }

        private void ApplySafeArea()
        {
            Rect safe = Screen.safeArea;
            RectTransform rect = (RectTransform)transform;
            Vector2 resolution = new Vector2(
                Mathf.Max(1, Screen.width), Mathf.Max(1, Screen.height));
            rect.anchorMin = safe.min / resolution;
            rect.anchorMax = safe.max / resolution;
            rect.offsetMin = Vector2.zero;
            rect.offsetMax = Vector2.zero;
            _lastSafeArea = safe;
            _lastResolution = new Vector2Int(Screen.width, Screen.height);
        }
    }

    public enum MobileControlAction
    {
        Jump,
        Sprint,
        Interact,
        Throttle,
        Brake,
        Handbrake,
        Boost,
        Horn
    }

    /// <summary>Pointer hold/release adapter for one mobile gameplay button.</summary>
    public sealed class MobileHoldButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public MobileTouchControls controls;
        public MobileControlAction action;
        private bool _held;

        public void OnPointerDown(PointerEventData eventData) => SetHeld(true);
        public void OnPointerUp(PointerEventData eventData) => SetHeld(false);
        public void OnPointerExit(PointerEventData eventData) => SetHeld(false);

        private void OnDisable() => SetHeld(false);

        private void SetHeld(bool held)
        {
            if (_held == held) return;
            _held = held;
            if (controls == null) return;

            switch (action)
            {
                case MobileControlAction.Jump: controls.SetJump(held); break;
                case MobileControlAction.Sprint: controls.SetSprint(held); break;
                case MobileControlAction.Interact: controls.SetInteract(held); break;
                case MobileControlAction.Throttle: controls.SetThrottle(held); break;
                case MobileControlAction.Brake: controls.SetBrake(held); break;
                case MobileControlAction.Handbrake: controls.SetHandbrake(held); break;
                case MobileControlAction.Boost: controls.SetBoost(held); break;
                case MobileControlAction.Horn: controls.SetHorn(held); break;
            }
        }
    }

    /// <summary>Screen-space virtual stick for on-foot movement and vehicle steering.</summary>
    public sealed class MobileVirtualJoystick : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        public MobileTouchControls controls;
        public RectTransform handle;
        [Range(0.2f, 1f)] public float handleTravel = 0.68f;

        public void OnPointerDown(PointerEventData eventData) => UpdateAxis(eventData);
        public void OnDrag(PointerEventData eventData) => UpdateAxis(eventData);
        public void OnPointerUp(PointerEventData eventData) => ResetAxis();

        private void OnDisable() => ResetAxis();

        private void UpdateAxis(PointerEventData eventData)
        {
            RectTransform rect = transform as RectTransform;
            if (rect == null || controls == null || eventData == null) return;
            if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(
                rect, eventData.position, eventData.pressEventCamera, out Vector2 localPoint))
                return;

            Rect bounds = rect.rect;
            float halfWidth = Mathf.Max(1f, bounds.width * 0.5f);
            float halfHeight = Mathf.Max(1f, bounds.height * 0.5f);
            Vector2 axis = new Vector2(localPoint.x / halfWidth, localPoint.y / halfHeight);
            axis = Vector2.ClampMagnitude(axis, 1f);
            controls.SetJoystick(axis);
            if (handle != null)
                handle.anchoredPosition = axis * Mathf.Min(halfWidth, halfHeight) * handleTravel;
        }

        private void ResetAxis()
        {
            if (controls != null) controls.SetJoystick(Vector2.zero);
            if (handle != null) handle.anchoredPosition = Vector2.zero;
        }
    }

    /// <summary>
    /// Attach to a transparent right-side mobile UI image. Drag deltas are consumed once
    /// by KarachiCameraRig; buttons placed above this image continue receiving their own events.
    /// </summary>
    public sealed class MobileCameraLookArea : MonoBehaviour, IPointerDownHandler, IDragHandler
    {
        [Range(0.1f, 3f)] public float sensitivity = 1f;

        public void OnPointerDown(PointerEventData eventData)
        {
            KarachiInputService.ClearMobileLookDelta();
        }

        public void OnDrag(PointerEventData eventData)
        {
            if (!Application.isMobilePlatform || eventData == null) return;
            KarachiInputService.AddMobileLookDelta(eventData.delta * sensitivity);
        }

        private void OnDisable()
        {
            KarachiInputService.ClearMobileLookDelta();
        }
    }

    public sealed class MinimapController : MonoBehaviour
    {
        public Transform playerTransform;
        public Camera minimapCamera;
        public float height = 140f;
        public bool rotateWithPlayer = true;

        private void LateUpdate()
        {
            if (playerTransform == null || minimapCamera == null) return;
            minimapCamera.transform.position = new Vector3(playerTransform.position.x, height, playerTransform.position.z);
            float yaw = rotateWithPlayer ? playerTransform.eulerAngles.y : 0f;
            minimapCamera.transform.rotation = Quaternion.Euler(90f, yaw, 0f);
        }
    }
}
