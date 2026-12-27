using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Applies ScriptableObject tuning to all optional advanced player systems before their first frame.</summary>
    [DefaultExecutionOrder(-10000)]
    [DisallowMultipleComponent]
    public sealed class KarachiPlayerProfileBinder : MonoBehaviour
    {
        public KarachiPlayerAdvancedProfileSO advancedProfile;
        public PlayerMovementProfileSO movementProfile;

        private void Awake()
        {
            if (movementProfile != null)
            {
                PlayerController player = GetComponent<PlayerController>();
                if (player != null) player.movementProfile = movementProfile;
            }
            if (advancedProfile == null) return;

            KarachiPlayerTraversal traversal = GetComponent<KarachiPlayerTraversal>();
            if (traversal != null)
            {
                traversal.vaultReach = advancedProfile.vaultReach;
                traversal.vaultHeight = advancedProfile.vaultHeight;
                traversal.vaultDuration = advancedProfile.vaultDuration;
                traversal.vaultCooldown = advancedProfile.vaultCooldown;
                traversal.slideAcceleration = advancedProfile.slideAcceleration;
                traversal.maximumSlideSpeed = advancedProfile.maximumSlideSpeed;
                traversal.stepOffset = advancedProfile.stepOffset;
            }

            KarachiPlayerVitality vitality = GetComponent<KarachiPlayerVitality>();
            if (vitality != null)
            {
                vitality.maximumHealth = advancedProfile.maximumHealth;
                vitality.maximumArmour = advancedProfile.maximumArmour;
                vitality.armourAbsorption = advancedProfile.armourAbsorption;
                vitality.safeFallHeight = advancedProfile.safeFallHeight;
                vitality.fallDamagePerMetre = advancedProfile.fallDamagePerMetre;
                vitality.knockoutRecoverySeconds = advancedProfile.knockoutRecoverySeconds;
            }

            KarachiPlayerPoseAssist pose = GetComponentInChildren<KarachiPlayerPoseAssist>(true);
            if (pose != null)
            {
                pose.footBlend = advancedProfile.footBlend;
                pose.maximumFootTilt = advancedProfile.maximumFootTilt;
                pose.headYawLimit = advancedProfile.headYawLimit;
                pose.headPitchLimit = advancedProfile.headPitchLimit;
                pose.poseResponse = advancedProfile.poseResponse;
            }

            KarachiCameraCollisionRig cameraCollision = Camera.main != null
                ? Camera.main.GetComponent<KarachiCameraCollisionRig>()
                : Object.FindAnyObjectByType<KarachiCameraCollisionRig>();
            if (cameraCollision != null)
            {
                cameraCollision.collisionRadius = advancedProfile.cameraCollisionRadius;
                cameraCollision.collisionPadding = advancedProfile.cameraCollisionPadding;
                cameraCollision.collisionSmooth = advancedProfile.cameraCollisionSmooth;
                cameraCollision.baseFieldOfView = advancedProfile.baseFieldOfView;
                cameraCollision.speedFovGain = advancedProfile.speedFovGain;
                cameraCollision.maximumFovIncrease = advancedProfile.maximumFovIncrease;
            }
        }
    }
}
