using System.Collections.Generic;
using Karachi.Gameplay;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Read-only validation of the installed advanced player and camera wiring.</summary>
    public static class KarachiPlayerStageAudit
    {
        [MenuItem("Tools/Karachi/Stage 3–7/Audit Advanced Player Systems")]
        public static void RunAudit()
        {
            var errors = new List<string>();
            var warnings = new List<string>();
            PlayerController player = Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogError("[Karachi Player Audit] No PlayerController exists in the open scene.");
                return;
            }

            Require(player.GetComponent<CharacterController>() != null, "PlayerController requires a CharacterController.", errors);
            Require(player.movementProfile != null, "PlayerController has no PlayerMovementProfileSO assigned.", errors);
            Require(player.GetComponent<KarachiPlayerTraversal>() != null, "KarachiPlayerTraversal is missing.", errors);
            Require(player.GetComponent<KarachiPlayerVitality>() != null, "KarachiPlayerVitality is missing.", errors);
            Require(player.GetComponent<KarachiPlayerRagdoll>() != null, "KarachiPlayerRagdoll is missing.", errors);

            KarachiPlayerProfileBinder binder = player.GetComponent<KarachiPlayerProfileBinder>();
            Require(binder != null, "KarachiPlayerProfileBinder is missing.", errors);
            if (binder != null)
            {
                Require(binder.advancedProfile != null, "Advanced profile ScriptableObject is not assigned.", errors);
                Require(binder.movementProfile != null, "Movement profile is not assigned to the profile binder.", errors);
            }

            Transform avatar = player.transform.Find("KarachiPlayerAvatar");
            if (avatar == null)
            {
                errors.Add("Generated KarachiPlayerAvatar child is missing.");
            }
            else
            {
                Animator animator = avatar.GetComponent<Animator>();
                Require(animator != null && animator.runtimeAnimatorController != null,
                    "Avatar Animator or generated Animator Controller is missing.", errors);
                Require(animator != null && animator.avatar != null && animator.avatar.isValid,
                    "Generated Generic Avatar is missing or invalid.", errors);
                Require(avatar.GetComponent<KarachiPlayerAnimatorDriver>() != null,
                    "KarachiPlayerAnimatorDriver is missing.", errors);
                KarachiPlayerPoseAssist pose = avatar.GetComponent<KarachiPlayerPoseAssist>();
                Require(pose != null, "KarachiPlayerPoseAssist is missing.", errors);
                if (pose != null)
                {
                    Require(pose.leftFoot != null && pose.rightFoot != null && pose.head != null,
                        "Pose assist requires left/right leg pivots and a head transform.", errors);
                    if (pose.lookTarget == null) warnings.Add("Head-look target is not assigned.");
                }
            }

            KarachiCameraRig cameraRig = Object.FindAnyObjectByType<KarachiCameraRig>();
            if (cameraRig == null) warnings.Add("No KarachiCameraRig was found in the scene.");
            else
            {
                KarachiCameraCollisionRig collision = cameraRig.GetComponent<KarachiCameraCollisionRig>();
                Require(collision != null, "KarachiCameraCollisionRig is missing from the camera.", errors);
            }

            string report = "[Karachi Player Audit] " + errors.Count + " error(s), " + warnings.Count + " warning(s).";
            if (errors.Count == 0) Debug.Log(report);
            else Debug.LogError(report);
            for (int i = 0; i < errors.Count; i++) Debug.LogError("[Karachi Player Audit] " + errors[i]);
            for (int i = 0; i < warnings.Count; i++) Debug.LogWarning("[Karachi Player Audit] " + warnings[i]);
        }

        private static void Require(bool condition, string message, List<string> errors)
        {
            if (!condition) errors.Add(message);
        }
    }
}
