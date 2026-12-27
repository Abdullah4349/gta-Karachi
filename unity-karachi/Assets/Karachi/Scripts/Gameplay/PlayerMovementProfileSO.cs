using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Authoritative tunable movement profile for the third-person player.
    /// Distances are Unity world units; speeds are units per second.
    /// </summary>
    [CreateAssetMenu(
        fileName = "KarachiPlayerMovementProfile",
        menuName = "Karachi/Player Movement Profile")]
    public sealed class PlayerMovementProfileSO : ScriptableObject
    {
        [Header("Locomotion")]
        [Min(0.1f)] public float walkSpeed = 4.6f;
        [Min(0.1f)] public float sprintSpeed = 7.4f;
        [Min(0.1f)] public float groundAcceleration = 22f;
        [Min(0.1f)] public float groundDeceleration = 28f;
        [Range(0f, 1f)] public float airControl = 0.28f;
        [Min(1f)] public float rotationDegreesPerSecond = 540f;

        [Header("Jump and Gravity")]
        [Min(0.1f)] public float jumpHeight = 1.35f;
        [Min(-50f)] public float gravity = -19.6f;
        [Min(0f)] public float groundedStickForce = 2f;

        [Header("Stamina")]
        [Min(0f)] public float sprintDrainPerSecond = 22f;
        [Min(0f)] public float recoveryPerSecond = 16f;
        [Range(0f, 100f)] public float minimumSprintStamina = 5f;

        private void OnValidate()
        {
            walkSpeed = Mathf.Max(0.1f, walkSpeed);
            sprintSpeed = Mathf.Max(walkSpeed, sprintSpeed);
            groundAcceleration = Mathf.Max(0.1f, groundAcceleration);
            groundDeceleration = Mathf.Max(0.1f, groundDeceleration);
            rotationDegreesPerSecond = Mathf.Max(1f, rotationDegreesPerSecond);
            jumpHeight = Mathf.Max(0.1f, jumpHeight);
            gravity = Mathf.Min(-0.1f, gravity);
            groundedStickForce = Mathf.Max(0f, groundedStickForce);
            sprintDrainPerSecond = Mathf.Max(0f, sprintDrainPerSecond);
            recoveryPerSecond = Mathf.Max(0f, recoveryPerSecond);
        }
    }
}