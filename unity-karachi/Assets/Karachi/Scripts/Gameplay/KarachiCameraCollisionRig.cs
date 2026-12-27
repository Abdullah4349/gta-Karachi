using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Late camera collision correction, speed-based FOV and smooth recentering for KarachiCameraRig.</summary>
    [DefaultExecutionOrder(10000)]
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Camera))]
    public sealed class KarachiCameraCollisionRig : MonoBehaviour
    {
        public KarachiCameraRig cameraRig;
        public Transform target;
        [Min(0.05f)] public float collisionRadius = 0.24f;
        [Min(0f)] public float collisionPadding = 0.12f;
        [Min(0.1f)] public float collisionSmooth = 18f;
        [Min(1f)] public float baseFieldOfView = 60f;
        [Min(0f)] public float speedFovGain = 1.15f;
        [Range(1f, 30f)] public float maximumFovIncrease = 8f;
        [Min(0.1f)] public float fovSmooth = 5f;
        public LayerMask collisionMask = Physics.DefaultRaycastLayers;

        private Camera _camera;
        private readonly RaycastHit[] _collisionHits = new RaycastHit[16];

        private void Awake()
        {
            _camera = GetComponent<Camera>();
            if (cameraRig == null) cameraRig = GetComponent<KarachiCameraRig>();
            if (cameraRig != null && target == null) target = cameraRig.target;
            if (_camera != null) _camera.fieldOfView = baseFieldOfView;
        }

        private void LateUpdate()
        {
            if (_camera == null) return;
            if (cameraRig != null && cameraRig.target != null)
            {
                target = cameraRig.target;
                Vector3 pivot = target.position + Vector3.up * 1.2f;
                Vector3 toCamera = transform.position - pivot;
                float distance = toCamera.magnitude;
                if (distance > 0.05f)
                {
                    Vector3 direction = toCamera / distance;
                    int hitCount = Physics.SphereCastNonAlloc(pivot, collisionRadius, direction,
                        _collisionHits, distance, collisionMask, QueryTriggerInteraction.Ignore);
                    float nearestDistance = distance;
                    for (int i = 0; i < hitCount; i++)
                    {
                        Transform hitTransform = _collisionHits[i].transform;
                        if (hitTransform == target || hitTransform.IsChildOf(target)) continue;
                        if (_collisionHits[i].distance < nearestDistance)
                            nearestDistance = _collisionHits[i].distance;
                    }
                    if (nearestDistance < distance)
                    {
                        float safeDistance = Mathf.Max(0.35f, nearestDistance - collisionPadding);
                        Vector3 corrected = pivot + direction * safeDistance;
                        transform.position = Vector3.Lerp(transform.position, corrected,
                            1f - Mathf.Exp(-collisionSmooth * Time.deltaTime));
                    }
                }
            }

            float speed = 0f;
            if (target != null)
            {
                CharacterController character = target.GetComponent<CharacterController>();
                if (character != null)
                    speed = new Vector3(character.velocity.x, 0f, character.velocity.z).magnitude;
                else
                {
                    Rigidbody body = target.GetComponentInParent<Rigidbody>();
                    if (body != null) speed = new Vector3(body.velocity.x, 0f, body.velocity.z).magnitude;
                }
            }
            float targetFov = baseFieldOfView + Mathf.Clamp(speed * speedFovGain, 0f, maximumFovIncrease);
            _camera.fieldOfView = Mathf.Lerp(_camera.fieldOfView, targetFov,
                1f - Mathf.Exp(-fovSmooth * Time.deltaTime));
        }
    }
}
