using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Procedural walk/idle cycle for the original player avatar mesh.</summary>
    [DisallowMultipleComponent]
    public sealed class KarachiPlayerAvatarAnimation : MonoBehaviour
    {
        public CharacterController characterController;
        public Transform leftArm;
        public Transform rightArm;
        public Transform leftLeg;
        public Transform rightLeg;
        public Transform torso;
        [Min(1f)] public float strideDegrees = 32f;
        [Min(0.1f)] public float strideFrequency = 5.5f;
        [Min(0.1f)] public float idleSwayDegrees = 1.8f;
        [Min(0f)] public float torsoBob = 0.022f;

        private float _phase;
        private Vector3 _torsoBasePosition;

        private void Awake()
        {
            if (characterController == null)
                characterController = GetComponentInParent<CharacterController>();
            if (torso != null)
                _torsoBasePosition = torso.localPosition;
        }

        private void Update()
        {
            float speed = characterController != null
                ? new Vector3(characterController.velocity.x, 0f, characterController.velocity.z).magnitude
                : 0f;
            bool walking = speed > 0.12f;
            _phase += Time.deltaTime * (walking
                ? strideFrequency * Mathf.Clamp(speed, 0.5f, 2.5f)
                : 1.1f);

            float swing = walking
                ? Mathf.Sin(_phase) * strideDegrees * Mathf.Clamp01(speed / 1.6f)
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
            if (limb != null)
                limb.localRotation = Quaternion.Euler(angle, 0f, 0f);
        }
    }
}