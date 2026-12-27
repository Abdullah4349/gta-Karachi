using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Procedural ground-foot placement and restrained head-look for the generated transform-rig avatar.</summary>
    [DisallowMultipleComponent]
    public sealed class KarachiPlayerPoseAssist : MonoBehaviour
    {
        public Transform leftFoot;
        public Transform rightFoot;
        public Transform head;
        public Transform lookTarget;
        [Min(0.05f)] public float footRayHeight = 0.55f;
        [Min(0.05f)] public float footRayLength = 1.1f;
        [Range(0f, 1f)] public float footBlend = 0.72f;
        [Range(0f, 85f)] public float maximumFootTilt = 35f;
        [Range(0f, 90f)] public float headYawLimit = 55f;
        [Range(0f, 60f)] public float headPitchLimit = 25f;
        [Min(0.1f)] public float poseResponse = 12f;

        private Quaternion _leftBase;
        private Quaternion _rightBase;
        private Quaternion _headBase;
        private bool _captured;

        private void Awake() => CaptureBasePose();

        public void CaptureBasePose()
        {
            if (leftFoot != null) _leftBase = leftFoot.localRotation;
            if (rightFoot != null) _rightBase = rightFoot.localRotation;
            if (head != null) _headBase = head.localRotation;
            _captured = true;
        }

        private void LateUpdate()
        {
            if (!_captured) CaptureBasePose();
            float blend = 1f - Mathf.Exp(-poseResponse * Time.deltaTime);
            SolveFoot(leftFoot, blend);
            SolveFoot(rightFoot, blend);
            SolveHead(blend);
        }

        private void SolveFoot(Transform foot, float blend)
        {
            if (foot == null) return;
            Vector3 origin = foot.position + Vector3.up * footRayHeight;
            Quaternion animatedRotation = foot.localRotation;
            Quaternion desired = animatedRotation;
            if (Physics.Raycast(origin, Vector3.down, out RaycastHit hit, footRayHeight + footRayLength,
                Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore))
            {
                Vector3 normal = Vector3.RotateTowards(Vector3.up, hit.normal,
                    maximumFootTilt * Mathf.Deg2Rad, 0f);
                Quaternion worldCorrection = Quaternion.FromToRotation(transform.up, normal);
                desired = Quaternion.Inverse(transform.rotation) * worldCorrection * transform.rotation * animatedRotation;
            }
            foot.localRotation = Quaternion.Slerp(foot.localRotation, desired, blend * footBlend);
        }

        private void SolveHead(float blend)
        {
            if (head == null || lookTarget == null) return;
            Vector3 localDirection = transform.InverseTransformDirection(lookTarget.position - head.position);
            if (localDirection.sqrMagnitude < 0.001f) return;
            float yaw = Mathf.Clamp(Mathf.Atan2(localDirection.x, localDirection.z) * Mathf.Rad2Deg,
                -headYawLimit, headYawLimit);
            float pitch = Mathf.Clamp(-Mathf.Atan2(localDirection.y,
                new Vector2(localDirection.x, localDirection.z).magnitude) * Mathf.Rad2Deg,
                -headPitchLimit, headPitchLimit);
            Quaternion desired = _headBase * Quaternion.Euler(pitch, yaw, 0f);
            head.localRotation = Quaternion.Slerp(head.localRotation, desired, blend);
        }
    }
}
