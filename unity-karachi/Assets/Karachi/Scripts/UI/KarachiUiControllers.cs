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

        public void SetThrottle(bool held) { state.throttle = held; Push(); }
        public void SetBrake(bool held) { state.brake = held; Push(); }
        public void SetSteerLeft(bool held) { state.steerLeft = held; Push(); }
        public void SetSteerRight(bool held) { state.steerRight = held; Push(); }
        public void SetHandbrake(bool held) { state.handbrake = held; Push(); }
        public void SetBoost(bool held) { state.boost = held; Push(); }
        public void SetHorn(bool held) { state.horn = held; Push(); }
        public void SetJump(bool held) { state.jump = held; Push(); }
        public void SetInteract(bool held) { state.interact = held; Push(); }
        public void SetJoystick(Vector2 axis) { state.moveX = axis.x; state.moveY = axis.y; Push(); }

        private void Push()
        {
            if (player == null) return;
            player.SetVirtualInput(state, Application.isMobilePlatform);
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
