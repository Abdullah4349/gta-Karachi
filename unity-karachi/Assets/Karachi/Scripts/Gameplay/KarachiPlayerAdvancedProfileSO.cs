using UnityEngine;

namespace Karachi.Gameplay
{
    [CreateAssetMenu(fileName = "KarachiPlayerAdvancedProfile", menuName = "Karachi/Player Advanced Profile")]
    public sealed class KarachiPlayerAdvancedProfileSO : ScriptableObject
    {
        [Header("Traversal")]
        [Min(0.1f)] public float vaultReach = 1.15f;
        [Min(0.1f)] public float vaultHeight = 1.05f;
        [Min(0.1f)] public float vaultDuration = 0.32f;
        [Min(0f)] public float vaultCooldown = 0.65f;
        [Min(0f)] public float slideAcceleration = 14f;
        [Min(0f)] public float maximumSlideSpeed = 5.5f;
        [Min(0f)] public float stepOffset = 0.38f;
        [Header("Pose")]
        [Range(0f, 1f)] public float footBlend = 0.72f;
        [Range(0f, 85f)] public float maximumFootTilt = 35f;
        [Range(0f, 90f)] public float headYawLimit = 55f;
        [Range(0f, 60f)] public float headPitchLimit = 25f;
        [Min(0.1f)] public float poseResponse = 12f;
        [Header("Vitality")]
        [Min(1f)] public float maximumHealth = 100f;
        [Min(0f)] public float maximumArmour = 100f;
        [Range(0f, 1f)] public float armourAbsorption = 0.65f;
        [Min(0f)] public float safeFallHeight = 3.2f;
        [Min(0f)] public float fallDamagePerMetre = 12f;
        [Min(1f)] public float knockoutRecoverySeconds = 2.4f;
        [Header("Camera")]
        [Min(0.05f)] public float cameraCollisionRadius = 0.24f;
        [Min(0f)] public float cameraCollisionPadding = 0.12f;
        [Min(0.1f)] public float cameraCollisionSmooth = 18f;
        [Min(1f)] public float baseFieldOfView = 60f;
        [Min(0f)] public float speedFovGain = 1.15f;
        [Range(1f, 30f)] public float maximumFovIncrease = 8f;

        private void OnValidate()
        {
            vaultReach = Mathf.Max(0.1f, vaultReach);
            vaultHeight = Mathf.Max(0.1f, vaultHeight);
            vaultDuration = Mathf.Max(0.1f, vaultDuration);
            maximumHealth = Mathf.Max(1f, maximumHealth);
            maximumArmour = Mathf.Max(0f, maximumArmour);
            safeFallHeight = Mathf.Max(0f, safeFallHeight);
            fallDamagePerMetre = Mathf.Max(0f, fallDamagePerMetre);
            knockoutRecoverySeconds = Mathf.Max(1f, knockoutRecoverySeconds);
        }
    }
}
