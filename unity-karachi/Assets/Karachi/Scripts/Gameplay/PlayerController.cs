using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Third-person on-foot controller using Unity CharacterController with walk, sprint, stamina, jump, and vehicle enter/exit.
    /// </summary>
    [RequireComponent(typeof(CharacterController))]
    public sealed class PlayerController : MonoBehaviour
    {
        public Transform cameraTransform;
        public float walkSpeed = 4.6f;
        public float sprintSpeed = 7.4f;
        public float jumpHeight = 1.35f;
        public float gravity = -19.6f;
        public float health = 100f;
        public float armor = 0f;
        public float stamina = 100f;

        public bool InVehicle => CurrentVehicle != null || CurrentBoat != null;
        public KarachiVehicleController CurrentVehicle { get; private set; }
        public BoatBuoyancyController CurrentBoat { get; private set; }

        private CharacterController _cc;
        private float _verticalVel;
        private bool _virtualActive;
        private bool _virtualInteractPressed;
        private VirtualInputState _virtualInput;

        private void Awake()
        {
            _cc = GetComponent<CharacterController>();
        }

        public void SetVirtualInput(VirtualInputState state, bool active)
        {
            if (active && GameStateService.IsGameplayActive && state.interact && !_virtualInput.interact)
                _virtualInteractPressed = true;

            _virtualInput = state;
            _virtualActive = active;
        }

        public bool ConsumeVirtualInteractPressed()
        {
            bool pressed = _virtualInteractPressed;
            _virtualInteractPressed = false;
            return pressed;
        }

        public void EnterVehicle(KarachiVehicleController v)
        {
            if (v == null) return;
            CurrentVehicle = v;
            CurrentBoat = null;
            KarachiInputService.SetContext(KarachiInputContext.Driving);
            v.isPlayerDriven = true;
            _cc.enabled = false;
            transform.SetParent(v.transform);
            transform.localPosition = new Vector3(0f, 0.7f, 0f);
            gameObject.SetActive(false);
        }

        public void EnterBoat(BoatBuoyancyController boat)
        {
            if (boat == null) return;
            CurrentBoat = boat;
            CurrentVehicle = null;
            KarachiInputService.SetContext(KarachiInputContext.Boat);
            boat.isPlayerDriven = true;
            _cc.enabled = false;
            transform.SetParent(boat.transform);
            transform.localPosition = new Vector3(0f, 0.72f, 0f);
            gameObject.SetActive(false);
        }

        public void ExitVehicle()
        {
            Transform src = CurrentVehicle != null ? CurrentVehicle.transform : (CurrentBoat != null ? CurrentBoat.transform : null);
            if (CurrentVehicle != null) CurrentVehicle.isPlayerDriven = false;
            if (CurrentBoat != null) CurrentBoat.isPlayerDriven = false;
            CurrentVehicle = null;
            CurrentBoat = null;
            KarachiInputService.SetContext(KarachiInputContext.OnFoot);

            transform.SetParent(null);
            if (src != null) transform.position = src.position - src.right * 2.1f + Vector3.up * 0.5f;
            gameObject.SetActive(true);
            _cc.enabled = true;
        }

        public void ApplyDamage(float amount)
        {
            if (armor > 0f)
            {
                float absorbed = Mathf.Min(armor, amount * 0.65f);
                armor -= absorbed;
                amount -= absorbed;
            }
            health = Mathf.Max(0f, health - amount);
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive || InVehicle || !_cc.enabled) return;

            Vector2 keyboardAndGamepadMove = KarachiInputService.Move;
            float moveX = _virtualActive ? _virtualInput.moveX : keyboardAndGamepadMove.x;
            float moveZ = _virtualActive ? _virtualInput.moveY : keyboardAndGamepadMove.y;
            bool sprint = _virtualActive ? _virtualInput.sprint : KarachiInputService.SprintHeld;
            bool jump = _virtualActive ? _virtualInput.jump : KarachiInputService.JumpPressedThisFrame;

            Vector3 camFwd = cameraTransform != null ? cameraTransform.forward : Vector3.forward;
            camFwd.y = 0f;
            camFwd.Normalize();
            Vector3 camRight = new Vector3(camFwd.z, 0f, -camFwd.x);
            Vector3 wishDir = (camFwd * moveZ + camRight * moveX);
            if (wishDir.sqrMagnitude > 1f) wishDir.Normalize();

            bool canSprint = sprint && wishDir.sqrMagnitude > 0.1f && stamina > 5f;
            float speed = canSprint ? sprintSpeed : walkSpeed;
            stamina = Mathf.Clamp(stamina + (canSprint ? -22f : 16f) * Time.deltaTime, 0f, 100f);

            if (wishDir.sqrMagnitude > 0.02f)
            {
                Quaternion targetRot = Quaternion.LookRotation(wishDir, Vector3.up);
                transform.rotation = Quaternion.RotateTowards(transform.rotation, targetRot, 540f * Time.deltaTime);
            }

            if (_cc.isGrounded)
            {
                _verticalVel = jump ? Mathf.Sqrt(jumpHeight * -2f * gravity) : -2f;
            }
            else
            {
                _verticalVel += gravity * Time.deltaTime;
            }

            Vector3 vel = wishDir * speed + Vector3.up * _verticalVel;
            _cc.Move(vel * Time.deltaTime);
        }
    }
}
