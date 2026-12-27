using UnityEngine;
using UnityEngine.AI;

namespace Karachi.AI
{
    /// <summary>
    /// Lightweight deterministic limb cycle for the original low-poly pedestrian models.
    /// Root translation/steering remains owned by NavMeshAgent.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class PedestrianProceduralAnimation : MonoBehaviour
    {
        public Transform leftArm;
        public Transform rightArm;
        public Transform leftLeg;
        public Transform rightLeg;
        public Transform torso;
        [Min(1f)] public float strideDegrees = 34f;
        [Min(0.1f)] public float idleSwayDegrees = 2.2f;
        [Min(0.1f)] public float strideFrequency = 5.2f;
        [Min(0f)] public float torsoBob = 0.025f;

        private NavMeshAgent _agent;
        private float _phase;
        private Vector3 _torsoBasePosition;

        private void Awake()
        {
            _agent = GetComponent<NavMeshAgent>();
            if (torso != null) _torsoBasePosition = torso.localPosition;
        }

        private void Update()
        {
            float speed = _agent != null && _agent.enabled && _agent.isOnNavMesh
                ? _agent.velocity.magnitude
                : 0f;
            bool walking = speed > 0.12f;
            _phase += Time.deltaTime * (walking ? strideFrequency * Mathf.Clamp(speed, 0.5f, 2.5f) : 1.25f);

            float swing = walking
                ? Mathf.Sin(_phase) * strideDegrees * Mathf.Clamp01(speed / 1.5f)
                : Mathf.Sin(_phase) * idleSwayDegrees;
            SetLimb(leftArm, swing * 0.82f);
            SetLimb(rightArm, -swing * 0.82f);
            SetLimb(leftLeg, -swing);
            SetLimb(rightLeg, swing);

            if (torso != null)
            {
                float bob = walking ? Mathf.Abs(Mathf.Sin(_phase * 2f)) * torsoBob : 0f;
                torso.localPosition = _torsoBasePosition + Vector3.up * bob;
            }
        }

        private static void SetLimb(Transform limb, float angle)
        {
            if (limb == null) return;
            limb.localRotation = Quaternion.Euler(angle, 0f, 0f);
        }
    }
}