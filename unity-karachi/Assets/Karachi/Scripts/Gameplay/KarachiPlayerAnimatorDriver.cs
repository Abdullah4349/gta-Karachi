using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Feeds movement, grounded, jump/fall/land, start/stop and turn parameters into the generated blend-tree controller.</summary>
    [DisallowMultipleComponent]
    public sealed class KarachiPlayerAnimatorDriver : MonoBehaviour
    {
        public Animator animator;
        public CharacterController characterController;
        public Transform movementRoot;
        [Min(0.1f)] public float turnThreshold = 65f;
        [Min(0.1f)] public float startStopThreshold = 0.25f;

        private static readonly int SpeedHash = Animator.StringToHash("Speed");
        private static readonly int GroundedHash = Animator.StringToHash("Grounded");
        private static readonly int VerticalSpeedHash = Animator.StringToHash("VerticalSpeed");
        private static readonly int TurnHash = Animator.StringToHash("TurnAmount");
        private static readonly int StartHash = Animator.StringToHash("Start");
        private static readonly int StopHash = Animator.StringToHash("Stop");
        private static readonly int JumpHash = Animator.StringToHash("Jump");
        private static readonly int FallHash = Animator.StringToHash("Fall");
        private static readonly int LandHash = Animator.StringToHash("Land");

        private bool _wasGrounded = true;
        private bool _wasMoving;
        private float _lastYaw;

        private void Awake()
        {
            if (animator == null) animator = GetComponent<Animator>();
            if (characterController == null) characterController = GetComponentInParent<CharacterController>();
            if (movementRoot == null) movementRoot = transform.parent;
            _lastYaw = movementRoot != null ? movementRoot.eulerAngles.y : transform.eulerAngles.y;
        }

        private void Update()
        {
            if (animator == null || characterController == null) return;
            Vector3 velocity = characterController.velocity;
            float speed = new Vector3(velocity.x, 0f, velocity.z).magnitude;
            bool grounded = characterController.isGrounded;
            bool moving = speed > startStopThreshold;
            animator.SetFloat(SpeedHash, speed, 0.12f, Time.deltaTime);
            animator.SetBool(GroundedHash, grounded);
            animator.SetFloat(VerticalSpeedHash, velocity.y);
            if (moving && !_wasMoving) animator.SetTrigger(StartHash);
            if (!moving && _wasMoving) animator.SetTrigger(StopHash);
            if (grounded && !_wasGrounded) animator.SetTrigger(LandHash);
            if (!grounded && _wasGrounded && velocity.y > 0.1f) animator.SetTrigger(JumpHash);
            if (!grounded && velocity.y < -0.1f) animator.SetTrigger(FallHash);

            float yaw = movementRoot != null ? movementRoot.eulerAngles.y : transform.eulerAngles.y;
            float deltaYaw = Mathf.DeltaAngle(_lastYaw, yaw) / Mathf.Max(Time.deltaTime, 0.0001f);
            animator.SetFloat(TurnHash, Mathf.Clamp(deltaYaw / turnThreshold, -1f, 1f), 0.1f, Time.deltaTime);
            _lastYaw = yaw;
            _wasGrounded = grounded;
            _wasMoving = moving;
        }
    }
}
