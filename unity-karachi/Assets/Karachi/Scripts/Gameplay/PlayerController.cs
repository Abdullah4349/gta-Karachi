using Karachi.Core;
using Karachi.GeoOsm;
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
        private KarachiPlayerTraversal _traversal;
        private KarachiPlayerVitality _vitality;
        private float _verticalVel;
        private Vector3 _horizontalVelocity;
        private bool _virtualActive;
        private bool _virtualInteractPressed;
        private bool _virtualJumpPressed;
        private VirtualInputState _virtualInput;

        private void Awake()
        {
            _cc = GetComponent<CharacterController>();
            _traversal = GetComponent<KarachiPlayerTraversal>();
            _vitality = GetComponent<KarachiPlayerVitality>();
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
            Transform source = CurrentVehicle != null
                ? CurrentVehicle.transform
                : CurrentBoat != null ? CurrentBoat.transform : null;
            if (source == null)
            {
                CurrentVehicle = null;
                CurrentBoat = null;
                KarachiInputService.SetContext(KarachiInputContext.OnFoot);
                transform.SetParent(null);
                gameObject.SetActive(true);
                if (_cc != null) _cc.enabled = true;
                return;
            }

            bool exitingBoat = CurrentBoat != null;
            if (!TryFindSafeExitPosition(source, exitingBoat, out Vector3 exitPosition))
            {
                Debug.LogWarning(exitingBoat
                    ? "[PlayerController] No safe dry shoreline exit was found. Move the boat closer to land before disembarking."
                    : "[PlayerController] No clear exit position was found. Move the vehicle away from nearby obstacles before exiting.", this);
                return;
            }

            if (CurrentVehicle != null) CurrentVehicle.isPlayerDriven = false;
            if (CurrentBoat != null) CurrentBoat.isPlayerDriven = false;
            CurrentVehicle = null;
            CurrentBoat = null;
            KarachiInputService.SetContext(KarachiInputContext.OnFoot);

            transform.SetParent(null);
            transform.position = exitPosition;
            gameObject.SetActive(true);
            if (_cc != null) _cc.enabled = true;
            _horizontalVelocity = Vector3.zero;
            _verticalVel = 0f;
        }

        private bool TryFindSafeExitPosition(Transform source, bool exitingBoat, out Vector3 result)
        {
            result = transform.position;
            if (_cc == null) _cc = GetComponent<CharacterController>();
            if (_cc == null || source == null) return false;

            Bounds vehicleBounds = new Bounds(source.position, new Vector3(2f, 1.5f, 4f));
            Collider[] sourceColliders = source.GetComponentsInChildren<Collider>(true);
            bool hasBounds = false;
            for (int i = 0; i < sourceColliders.Length; i++)
            {
                Collider candidate = sourceColliders[i];
                if (candidate == null || candidate.isTrigger || !candidate.enabled) continue;
                if (!hasBounds)
                {
                    vehicleBounds = candidate.bounds;
                    hasBounds = true;
                }
                else
                {
                    vehicleBounds.Encapsulate(candidate.bounds);
                }
            }

            Vector3 forward = source.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude < 0.001f) forward = Vector3.forward;
            forward.Normalize();
            Vector3 right = source.right;
            right.y = 0f;
            if (right.sqrMagnitude < 0.001f) right = Vector3.right;
            right.Normalize();

            float rightExtent = Mathf.Abs(right.x) * vehicleBounds.extents.x +
                Mathf.Abs(right.z) * vehicleBounds.extents.z;
            float forwardExtent = Mathf.Abs(forward.x) * vehicleBounds.extents.x +
                Mathf.Abs(forward.z) * vehicleBounds.extents.z;
            float clearMargin = _cc.radius + 0.35f;
            int groundMask = LayerMask.GetMask("Ground", "Default");
            if (groundMask == 0) return false;

            if (!exitingBoat)
            {
                Vector3[] candidates =
                {
                    source.position + right * (rightExtent + clearMargin),
                    source.position - right * (rightExtent + clearMargin),
                    source.position + forward * (forwardExtent + clearMargin),
                    source.position - forward * (forwardExtent + clearMargin),
                    source.position + (right + forward).normalized * (Mathf.Max(rightExtent, forwardExtent) + clearMargin),
                    source.position + (-right + forward).normalized * (Mathf.Max(rightExtent, forwardExtent) + clearMargin),
                    source.position + (right - forward).normalized * (Mathf.Max(rightExtent, forwardExtent) + clearMargin),
                    source.position + (-right - forward).normalized * (Mathf.Max(rightExtent, forwardExtent) + clearMargin)
                };

                for (int i = 0; i < candidates.Length; i++)
                    if (TryGroundedExitCandidate(candidates[i], source, false, groundMask, out result))
                        return true;

                return false;
            }

            // Boats can only be exited onto dry ground. Search outward from the hull
            // rather than placing the character in water where no swimming system exists.
            float[] radii = { 3f, 5f, 7f, 10f, 14f, 18f, 24f, 30f };
            for (int r = 0; r < radii.Length; r++)
            {
                for (int direction = 0; direction < 16; direction++)
                {
                    float angle = direction * 22.5f * Mathf.Deg2Rad;
                    Vector3 offset = new Vector3(Mathf.Cos(angle), 0f, Mathf.Sin(angle)) * radii[r];
                    if (TryGroundedExitCandidate(source.position + offset, source, true, groundMask, out result))
                        return true;
                }
            }

            return false;
        }

        private bool TryGroundedExitCandidate(
            Vector3 horizontalCandidate,
            Transform source,
            bool requireDryLand,
            int groundMask,
            out Vector3 result)
        {
            result = horizontalCandidate;
            if (requireDryLand && KarachiCoastalData.IsPointInCoastalWater(
                horizontalCandidate.x, horizontalCandidate.z, 0.25f))
                return false;

            Vector3 rayOrigin = new Vector3(
                horizontalCandidate.x,
                Mathf.Max(source.position.y + 6f, horizontalCandidate.y + 6f),
                horizontalCandidate.z);
            if (!Physics.Raycast(rayOrigin, Vector3.down, out RaycastHit groundHit, 24f,
                groundMask, QueryTriggerInteraction.Ignore))
                return false;
            if (Vector3.Angle(groundHit.normal, Vector3.up) > _cc.slopeLimit)
                return false;

            float capsuleBottomOffset = _cc.center.y - _cc.height * 0.5f;
            result = new Vector3(
                horizontalCandidate.x,
                groundHit.point.y - capsuleBottomOffset + 0.025f,
                horizontalCandidate.z);

            float radius = Mathf.Max(0.1f, _cc.radius * 0.92f);
            float halfSegment = Mathf.Max(0f, _cc.height * 0.5f - radius);
            Vector3 capsuleCenter = result + _cc.center;
            Vector3 capsuleBottom = capsuleCenter - Vector3.up * halfSegment;
            Vector3 capsuleTop = capsuleCenter + Vector3.up * halfSegment;
            int blockerMask = LayerMask.GetMask("Buildings", "Vehicles", "Traffic", "Police", "Props", "NPC");
            if (blockerMask == 0)
                blockerMask = Physics.DefaultRaycastLayers & ~(1 << LayerMask.NameToLayer("Ground"));

            Collider[] overlaps = Physics.OverlapCapsule(
                capsuleBottom, capsuleTop, radius, blockerMask, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < overlaps.Length; i++)
            {
                Collider hit = overlaps[i];
                if (hit == null || hit.transform == source || hit.transform.IsChildOf(source))
                    continue;
                return false;
            }

            return true;
        }

        public void ApplyExternalImpulse(Vector3 impulse)
        {
            _horizontalVelocity += new Vector3(impulse.x, 0f, impulse.z);
            _verticalVel = Mathf.Max(_verticalVel, impulse.y);
        }

        public void ApplyDamage(float amount)
        {
            if (_vitality != null)
            {
                _vitality.ApplyDamage(amount);
                health = _vitality.Health;
                armor = _vitality.Armour;
                return;
            }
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
            if (jumpPressed && grounded && _traversal != null && _traversal.TryVault(wishDir))
                return;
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
