using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Traversal assistance for CharacterController players: grounded steps, vaults and steep-slope recovery.</summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(CharacterController))]
    public sealed class KarachiPlayerTraversal : MonoBehaviour
    {
        [Header("Vault")]
        [Min(0.1f)] public float vaultReach = 1.15f;
        [Min(0.1f)] public float vaultHeight = 1.05f;
        [Min(0.1f)] public float vaultDuration = 0.32f;
        [Min(0f)] public float vaultCooldown = 0.65f;
        [Header("Slope")]
        [Min(0f)] public float slideAcceleration = 14f;
        [Min(0f)] public float maximumSlideSpeed = 5.5f;
        [Min(0.1f)] public float groundProbeDistance = 0.55f;
        [Header("Step")]
        [Min(0f)] public float stepOffset = 0.38f;
        [Min(0f)] public float skinWidth = 0.055f;

        private CharacterController _controller;
        private float _vaultTimer;
        private float _vaultProgress;
        private Vector3 _vaultStart;
        private Vector3 _vaultEnd;
        private float _vaultArcHeight;
        private bool _vaulting;
        private Vector3 _slideVelocity;

        public bool IsVaulting => _vaulting;
        public Vector3 SlopeSlideVelocity => _slideVelocity;

        private void Awake()
        {
            _controller = GetComponent<CharacterController>();
            ApplyControllerSettings();
        }

        private void OnValidate()
        {
            if (_controller == null) _controller = GetComponent<CharacterController>();
            ApplyControllerSettings();
        }

        private void ApplyControllerSettings()
        {
            if (_controller == null) return;
            _controller.stepOffset = Mathf.Clamp(stepOffset, 0f, Mathf.Max(0f, _controller.height * 0.45f));
            _controller.skinWidth = Mathf.Clamp(skinWidth, 0.01f, 0.15f);
        }

        private void Update()
        {
            if (_vaultTimer > 0f) _vaultTimer -= Time.deltaTime;
            if (_vaulting) UpdateVault();
            else UpdateSlopeSlide();
        }

        public bool TryVault(Vector3 direction)
        {
            if (_controller == null || !_controller.enabled || _vaulting || _vaultTimer > 0f) return false;
            direction.y = 0f;
            if (direction.sqrMagnitude < 0.01f) direction = transform.forward;
            direction.Normalize();

            Vector3 origin = transform.position + Vector3.up * Mathf.Max(0.2f, _controller.height * 0.38f);
            if (!Physics.Raycast(origin, direction, out RaycastHit obstacle, vaultReach,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore)) return false;

            float obstacleHeight = obstacle.point.y - transform.position.y;
            if (obstacleHeight < 0.18f || obstacleHeight > vaultHeight) return false;

            Vector3 landingProbe = transform.position + direction * (vaultReach + _controller.radius + 0.12f)
                + Vector3.up * (vaultHeight + 0.25f);
            if (!Physics.Raycast(landingProbe, Vector3.down, out RaycastHit landing, vaultHeight + 1.2f,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore)) return false;
            if (Vector3.Angle(landing.normal, Vector3.up) > _controller.slopeLimit) return false;

            float bottomOffset = _controller.center.y - _controller.height * 0.5f;
            Vector3 candidate = landing.point + Vector3.up * (0.03f - bottomOffset);
            Vector3 capsuleBottom = candidate + _controller.center - Vector3.up * (_controller.height * 0.5f - _controller.radius);
            Vector3 capsuleTop = candidate + _controller.center + Vector3.up * (_controller.height * 0.5f - _controller.radius);
            if (Physics.CheckCapsule(capsuleBottom, capsuleTop, _controller.radius * 0.9f,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore)) return false;

            _vaultStart = transform.position;
            _vaultEnd = candidate;
            _vaultArcHeight = Mathf.Clamp(obstacleHeight + 0.2f, 0.35f, vaultHeight + 0.15f);
            _vaultProgress = 0f;
            _vaulting = true;
            _vaultTimer = vaultCooldown;
            _controller.enabled = false;
            return true;
        }

        private void UpdateVault()
        {
            _vaultProgress = Mathf.Min(1f, _vaultProgress + Time.deltaTime / Mathf.Max(0.1f, vaultDuration));
            float t = _vaultProgress;
            Vector3 position = Vector3.Lerp(_vaultStart, _vaultEnd, t);
            position.y += Mathf.Sin(t * Mathf.PI) * _vaultArcHeight;
            transform.position = position;
            if (_vaultProgress < 1f) return;
            _vaulting = false;
            if (_controller != null) _controller.enabled = true;
        }

        private void UpdateSlopeSlide()
        {
            if (_controller == null || !_controller.enabled)
            {
                _slideVelocity = Vector3.zero;
                return;
            }

            Vector3 origin = transform.position + Vector3.up * 0.18f;
            if (!Physics.Raycast(origin, Vector3.down, out RaycastHit ground, groundProbeDistance + 0.18f,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore))
            {
                _slideVelocity = Vector3.zero;
                return;
            }

            float angle = Vector3.Angle(ground.normal, Vector3.up);
            if (angle <= _controller.slopeLimit + 0.5f)
            {
                _slideVelocity = Vector3.MoveTowards(_slideVelocity, Vector3.zero, slideAcceleration * Time.deltaTime);
                return;
            }

            Vector3 downhill = Vector3.ProjectOnPlane(Vector3.down, ground.normal).normalized;
            _slideVelocity = Vector3.MoveTowards(_slideVelocity, downhill * maximumSlideSpeed,
                slideAcceleration * Time.deltaTime);
            _controller.Move(_slideVelocity * Time.deltaTime);
        }
    }
}
