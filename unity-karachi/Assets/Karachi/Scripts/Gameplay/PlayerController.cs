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
        public PlayerMovementProfileSO movementProfile;
        [HideInInspector] public float walkSpeed = 4.6f;
        [HideInInspector] public float sprintSpeed = 7.4f;
        [HideInInspector] public float jumpHeight = 1.35f;
        [HideInInspector] public float gravity = -19.6f;
        public float health = 100f;
        public float armor = 0f;
        public float stamina = 100f;

        public bool InVehicle => CurrentVehicle != null || CurrentBoat != null;
        public KarachiVehicleController CurrentVehicle { get; private set; }
        public BoatBuoyancyController CurrentBoat { get; private set; }

        private CharacterController _cc;
        private float _verticalVel;
        private Vector3 _horizontalVelocity;
        private bool _virtualActive;
        private bool _virtualInteractPressed;
        private bool _virtualJumpPressed;
        private VirtualInputState _virtualInput;

        private void Awake()
        {
            _cc = GetComponent<CharacterController>();
        }

        public void SetVirtualInput(VirtualInputState state, bool active)
        {
            if (active && GameStateService.IsGameplayActive)
            {
                if (state.interact && !_virtualInput.interact)
                    _virtualInteractPressed = true;
                if (state.jump && !_virtualInput.jump)
                    _virtualJumpPressed = true;
            }

            _virtualInput = state;
            _virtualActive = active;
        }

        public bool ConsumeVirtualInteractPressed()
        {
            bool pressed = _virtualInteractPressed;
            _virtualInteractPressed = false;
            return pressed;
        }

        private bool ConsumeVirtualJumpPressed()
        {
            bool pressed = _virtualJumpPressed;
            _virtualJumpPressed = false;
            return pressed;
        }

        public bool ConsumeInteractPressed()
        {
            bool keyboardOrGamepad = KarachiInputService.ConsumeInteractPressedThisFrame();
            bool touch = ConsumeVirtualInteractPressed();
            return keyboardOrGamepad || touch;
        }

        public void EnterVehicle(KarachiVehicleController v)
        {
            if (v == null) return;
            CurrentVehicle = v;
            CurrentBoat = null;
            KarachiInputService.SetContext(KarachiInputContext.Driving);
            v.isPlayerDriven = true;
            _horizontalVelocity = Vector3.zero;
            _verticalVel = 0f;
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
            _horizontalVelocity = Vector3.zero;
            _verticalVel = 0f;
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
            _horizontalVelocity = Vector3.zero;
            _verticalVel = 0f;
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
            bool jumpPressed = _virtualActive
                ? ConsumeVirtualJumpPressed()
                : KarachiInputService.JumpPressedThisFrame;

            Vector3 camFwd = cameraTransform != null ? cameraTransform.forward : Vector3.forward;
            camFwd.y = 0f;
            if (camFwd.sqrMagnitude < 0.001f) camFwd = Vector3.forward;
            camFwd.Normalize();
            Vector3 camRight = new Vector3(camFwd.z, 0f, -camFwd.x);
            Vector3 wishDir = camFwd * moveZ + camRight * moveX;
            if (wishDir.sqrMagnitude > 1f) wishDir.Normalize();

            float configuredWalkSpeed = movementProfile != null ? movementProfile.walkSpeed : walkSpeed;
            float configuredSprintSpeed = movementProfile != null ? movementProfile.sprintSpeed : sprintSpeed;
            float configuredJumpHeight = movementProfile != null ? movementProfile.jumpHeight : jumpHeight;
            float configuredGravity = movementProfile != null ? movementProfile.gravity : gravity;
            float acceleration = movementProfile != null ? movementProfile.groundAcceleration : 22f;
            float deceleration = movementProfile != null ? movementProfile.groundDeceleration : 28f;
            float airControl = movementProfile != null ? movementProfile.airControl : 0.28f;
            float rotationSpeed = movementProfile != null ? movementProfile.rotationDegreesPerSecond : 540f;
            float staminaDrain = movementProfile != null ? movementProfile.sprintDrainPerSecond : 22f;
            float staminaRecovery = movementProfile != null ? movementProfile.recoveryPerSecond : 16f;
            float minimumStamina = movementProfile != null ? movementProfile.minimumSprintStamina : 5f;
            float groundedStickForce = movementProfile != null ? movementProfile.groundedStickForce : 2f;

            bool canSprint = sprint && wishDir.sqrMagnitude > 0.1f && stamina > minimumStamina;
            float targetSpeed = canSprint ? configuredSprintSpeed : configuredWalkSpeed;
            Vector3 targetHorizontalVelocity = wishDir * targetSpeed;
            bool grounded = _cc.isGrounded;
            float controlScale = grounded ? 1f : airControl;
            float response = wishDir.sqrMagnitude > 0.02f ? acceleration : deceleration;
            _horizontalVelocity = Vector3.MoveTowards(
                _horizontalVelocity,
                targetHorizontalVelocity,
                response * controlScale * Time.deltaTime);

            stamina = Mathf.Clamp(
                stamina + (canSprint ? -staminaDrain : staminaRecovery) * Time.deltaTime,
                0f, 100f);

            if (wishDir.sqrMagnitude > 0.02f)
            {
                Quaternion targetRot = Quaternion.LookRotation(wishDir, Vector3.up);
                transform.rotation = Quaternion.RotateTowards(
                    transform.rotation, targetRot, rotationSpeed * Time.deltaTime);
            }

            if (grounded)
            {
                _verticalVel = jumpPressed
                    ? Mathf.Sqrt(configuredJumpHeight * -2f * configuredGravity)
                    : -groundedStickForce;
            }
            else
            {
                _verticalVel += configuredGravity * Time.deltaTime;
            }

            Vector3 velocity = _horizontalVelocity + Vector3.up * _verticalVel;
            _cc.Move(velocity * Time.deltaTime);
        }
    }
}
