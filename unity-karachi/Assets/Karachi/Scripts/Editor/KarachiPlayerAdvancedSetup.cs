using Karachi.Gameplay;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Installs the Stage 3–7 player systems and generates the transform-rig blend-tree controller.</summary>
    public static class KarachiPlayerAdvancedSetup
    {
        private const string ProfilePath = "Assets/Karachi/Profiles/KarachiPlayerAdvancedProfile.asset";
        private const string ControllerPath = "Assets/Karachi/Animations/KarachiPlayer.controller";
        private const string AnimationFolder = "Assets/Karachi/Animations";

        [MenuItem("Tools/Karachi/Stage 3–7/Install Advanced Player Systems")]
        public static void Install()
        {
            if (EditorApplication.isPlaying)
            {
                Debug.LogError("[Karachi Player] Stop Play Mode before installing player systems.");
                return;
            }
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return;

            EnsureFolder("Assets/Karachi/Profiles");
            EnsureFolder(AnimationFolder);
            KarachiPlayerAdvancedProfileSO profile = AssetDatabase.LoadAssetAtPath<KarachiPlayerAdvancedProfileSO>(ProfilePath);
            if (profile == null)
            {
                profile = ScriptableObject.CreateInstance<KarachiPlayerAdvancedProfileSO>();
                AssetDatabase.CreateAsset(profile, ProfilePath);
            }

            PlayerController player = Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogError("[Karachi Player] No PlayerController exists in the open scene. Open Karachi_Main and run this tool again.");
                return;
            }

            KarachiPlayerTraversal traversal = GetOrAdd<KarachiPlayerTraversal>(player.gameObject);
            KarachiPlayerVitality vitality = GetOrAdd<KarachiPlayerVitality>(player.gameObject);
            GetOrAdd<KarachiPlayerRagdoll>(player.gameObject);
            KarachiPlayerProfileBinder binder = GetOrAdd<KarachiPlayerProfileBinder>(player.gameObject);
            binder.advancedProfile = profile;
            binder.movementProfile = player.movementProfile;
            if (binder.movementProfile == null)
            {
                string[] movementProfiles = AssetDatabase.FindAssets("t:PlayerMovementProfileSO");
                if (movementProfiles.Length > 0)
                    binder.movementProfile = AssetDatabase.LoadAssetAtPath<PlayerMovementProfileSO>(
                        AssetDatabase.GUIDToAssetPath(movementProfiles[0]));
            }
            if (binder.movementProfile != null)
                player.movementProfile = binder.movementProfile;

            Camera mainCamera = Camera.main;
            if (mainCamera == null)
            {
                KarachiCameraRig rig = Object.FindAnyObjectByType<KarachiCameraRig>();
                if (rig != null) mainCamera = rig.GetComponent<Camera>();
            }
            if (mainCamera == null && player.cameraTransform != null)
                mainCamera = player.cameraTransform.GetComponent<Camera>();
            if (mainCamera != null)
            {
                KarachiCameraCollisionRig cameraCollision = GetOrAdd<KarachiCameraCollisionRig>(mainCamera.gameObject);
                cameraCollision.cameraRig = mainCamera.GetComponent<KarachiCameraRig>();
                cameraCollision.target = cameraCollision.cameraRig != null
                    ? cameraCollision.cameraRig.target : player.transform;
            }

            Transform avatar = player.transform.Find("KarachiPlayerAvatar");
            if (avatar != null)
            {
                KarachiPlayerPoseAssist pose = GetOrAdd<KarachiPlayerPoseAssist>(avatar.gameObject);
                pose.leftFoot = avatar.Find("LeftLeg");
                pose.rightFoot = avatar.Find("RightLeg");
                pose.head = avatar.Find("Head");
                Transform lookTarget = player.transform.Find("KarachiHeadLookTarget");
                if (lookTarget == null)
                {
                    GameObject lookObject = new GameObject("KarachiHeadLookTarget");
                    lookObject.transform.SetParent(player.transform, false);
                    lookObject.transform.localPosition = new Vector3(0f, 1.55f, 6f);
                    lookTarget = lookObject.transform;
                }
                pose.lookTarget = lookTarget;
                Animator animator = GetOrAdd<Animator>(avatar.gameObject);
                const string avatarAssetPath = AnimationFolder + "/KarachiPlayer_GenericAvatar.asset";
                if (AssetDatabase.LoadAssetAtPath<Avatar>(avatarAssetPath) != null)
                    AssetDatabase.DeleteAsset(avatarAssetPath);
                Avatar genericAvatar = AvatarBuilder.BuildGenericAvatar(avatar.gameObject, string.Empty);
                if (genericAvatar != null)
                {
                    genericAvatar.name = "KarachiPlayer_GenericAvatar";
                    AssetDatabase.CreateAsset(genericAvatar, avatarAssetPath);
                    animator.avatar = genericAvatar;
                }
                AnimatorController controller = GenerateAnimatorController();
                animator.runtimeAnimatorController = controller;
                animator.applyRootMotion = false;
                KarachiPlayerAnimatorDriver driver = GetOrAdd<KarachiPlayerAnimatorDriver>(avatar.gameObject);
                driver.animator = animator;
                driver.characterController = player.GetComponent<CharacterController>();
                driver.movementRoot = player.transform;
                KarachiPlayerRagdoll ragdoll = player.GetComponent<KarachiPlayerRagdoll>();
                if (ragdoll != null) ragdoll.avatarRoot = avatar;
            }
            else
            {
                Debug.LogWarning("[Karachi Player] Advanced movement and camera systems were installed, but no KarachiPlayerAvatar child exists. Run Stage 3 > Generate and Attach Player Avatar, then rerun this installer.");
            }

            EditorUtility.SetDirty(profile);
            EditorUtility.SetDirty(player);
            EditorSceneManager.MarkSceneDirty(player.gameObject.scene);
            EditorSceneManager.SaveScene(player.gameObject.scene);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Selection.activeGameObject = player.gameObject;
            Debug.Log("[Karachi Player] Advanced traversal, vitality, ragdoll, pose, camera collision and animator systems installed. Unity Play Mode validation is still required.");
        }

        private static AnimatorController GenerateAnimatorController()
        {
            AnimatorController existing = AssetDatabase.LoadAssetAtPath<AnimatorController>(ControllerPath);
            if (existing != null) AssetDatabase.DeleteAsset(ControllerPath);

            AnimatorController controller = AnimatorController.CreateAnimatorControllerAtPath(ControllerPath);
            controller.AddParameter("Speed", AnimatorControllerParameterType.Float);
            controller.AddParameter("Grounded", AnimatorControllerParameterType.Bool);
            controller.AddParameter("VerticalSpeed", AnimatorControllerParameterType.Float);
            controller.AddParameter("TurnAmount", AnimatorControllerParameterType.Float);
            controller.AddParameter("Start", AnimatorControllerParameterType.Trigger);
            controller.AddParameter("Stop", AnimatorControllerParameterType.Trigger);
            controller.AddParameter("Jump", AnimatorControllerParameterType.Trigger);
            controller.AddParameter("GetUp", AnimatorControllerParameterType.Trigger);

            AnimationClip idle = CreateClip("Idle", 0f, 0f, true);
            AnimationClip walk = CreateClip("Walk", 24f, 0.02f, true);
            AnimationClip jog = CreateClip("Jog", 31f, 0.035f, true);
            AnimationClip sprint = CreateClip("Sprint", 38f, 0.045f, true);
            AnimationClip turn = CreateClip("Turn", 20f, 0.01f, false);
            AnimationClip start = CreateClip("Start", 30f, 0.025f, false);
            AnimationClip stop = CreateClip("Stop", 12f, 0.01f, false);
            AnimationClip jump = CreateClip("Jump", 18f, 0.04f, false);
            AnimationClip fall = CreateClip("Fall", 5f, 0f, true);
            AnimationClip land = CreateClip("Land", 8f, 0.015f, false);
            AnimationClip getUp = CreateClip("GetUp", 6f, 0.01f, false);

            BlendTree locomotion = new BlendTree
            {
                name = "Locomotion Blend Tree",
                blendType = BlendTreeType.Simple1D,
                blendParameter = "Speed",
                useAutomaticThresholds = false
            };
            locomotion.AddChild(idle, 0f);
            locomotion.AddChild(walk, 4.6f);
            locomotion.AddChild(jog, 5.8f);
            locomotion.AddChild(sprint, 7.4f);
            AssetDatabase.AddObjectToAsset(locomotion, controller);

            AnimatorStateMachine machine = controller.layers[0].stateMachine;
            AnimatorState locomotionState = machine.AddState("Locomotion");
            locomotionState.motion = locomotion;
            machine.defaultState = locomotionState;

            AnimatorState turnState = machine.AddState("Turn");
            turnState.motion = turn;
            AnimatorState startState = machine.AddState("Start");
            startState.motion = start;
            AnimatorState stopState = machine.AddState("Stop");
            stopState.motion = stop;
            AnimatorState jumpState = machine.AddState("Jump");
            jumpState.motion = jump;
            AnimatorState fallState = machine.AddState("Fall");
            fallState.motion = fall;
            AnimatorState landState = machine.AddState("Land");
            landState.motion = land;
            AnimatorState getUpState = machine.AddState("Get Up");
            getUpState.motion = getUp;

            AddTriggerTransition(machine, jumpState, "Jump", 0.06f);
            AnimatorStateTransition anyStateFall = machine.AddAnyStateTransition(fallState);
            anyStateFall.hasExitTime = false;
            anyStateFall.duration = 0.08f;
            anyStateFall.AddCondition(AnimatorConditionMode.IfNot, 0f, "Grounded");
            anyStateFall.AddCondition(AnimatorConditionMode.Less, -0.1f, "VerticalSpeed");

            AnimatorStateTransition jumpToFall = jumpState.AddTransition(fallState);
            jumpToFall.hasExitTime = false;
            jumpToFall.AddCondition(AnimatorConditionMode.Less, -0.1f, "VerticalSpeed");
            AnimatorStateTransition fallToLand = fallState.AddTransition(landState);
            fallToLand.hasExitTime = false;
            fallToLand.AddCondition(AnimatorConditionMode.If, 0f, "Grounded");
            AddExitTransition(landState, locomotionState, 0.82f);

            AddTriggerTransition(machine, startState, "Start", 0.08f);
            AddTriggerTransition(machine, stopState, "Stop", 0.08f);
            AddExitTransition(startState, locomotionState, 0.88f);
            AddExitTransition(stopState, locomotionState, 0.88f);

            AnimatorStateTransition turnRight = machine.AddAnyStateTransition(turnState);
            turnRight.hasExitTime = false;
            turnRight.duration = 0.08f;
            turnRight.AddCondition(AnimatorConditionMode.Greater, 0.72f, "TurnAmount");
            AnimatorStateTransition turnLeft = machine.AddAnyStateTransition(turnState);
            turnLeft.hasExitTime = false;
            turnLeft.duration = 0.08f;
            turnLeft.AddCondition(AnimatorConditionMode.Less, -0.72f, "TurnAmount");
            AddExitTransition(turnState, locomotionState, 0.9f);
            AddTriggerTransition(machine, getUpState, "GetUp", 0.1f);
            AddExitTransition(getUpState, locomotionState, 0.95f);

            EditorUtility.SetDirty(controller);
            return controller;
        }

        private static AnimationClip CreateClip(string name, float swing, float bob, bool loop)
        {
            string clipPath = AnimationFolder + "/Player_" + name + ".anim";
            if (AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath) != null)
                AssetDatabase.DeleteAsset(clipPath);
            AnimationClip clip = new AnimationClip { name = "Player_" + name, frameRate = 30f };
            const float duration = 1f;
            AnimationCurve arm = new AnimationCurve(
                new Keyframe(0f, -swing), new Keyframe(0.25f, 0f),
                new Keyframe(0.5f, swing), new Keyframe(0.75f, 0f), new Keyframe(1f, -swing));
            AnimationCurve leg = new AnimationCurve(
                new Keyframe(0f, swing), new Keyframe(0.25f, 0f),
                new Keyframe(0.5f, -swing), new Keyframe(0.75f, 0f), new Keyframe(1f, swing));
            AnimationCurve torso = new AnimationCurve(
                new Keyframe(0f, 1.18f), new Keyframe(0.25f, 1.18f + bob),
                new Keyframe(0.5f, 1.18f), new Keyframe(0.75f, 1.18f + bob), new Keyframe(1f, 1.18f));
            clip.SetCurve("LeftArm", typeof(Transform), "localEulerAnglesRaw.x", arm);
            clip.SetCurve("RightArm", typeof(Transform), "localEulerAnglesRaw.x", new AnimationCurve(
                new Keyframe(0f, swing), new Keyframe(0.25f, 0f), new Keyframe(0.5f, -swing),
                new Keyframe(0.75f, 0f), new Keyframe(1f, swing)));
            clip.SetCurve("LeftLeg", typeof(Transform), "localEulerAnglesRaw.x", leg);
            clip.SetCurve("RightLeg", typeof(Transform), "localEulerAnglesRaw.x", arm);
            clip.SetCurve("Torso", typeof(Transform), "localPosition.y", torso);
            if (name == "Turn")
                clip.SetCurve("Head", typeof(Transform), "localEulerAnglesRaw.y",
                    AnimationCurve.EaseInOut(0f, -24f, duration, 24f));
            if (name == "Jump")
            {
                clip.SetCurve("LeftLeg", typeof(Transform), "localEulerAnglesRaw.x",
                    AnimationCurve.EaseInOut(0f, -8f, duration, 28f));
                clip.SetCurve("RightLeg", typeof(Transform), "localEulerAnglesRaw.x",
                    AnimationCurve.EaseInOut(0f, 8f, duration, -28f));
            }
            if (name == "Land")
                clip.SetCurve("Torso", typeof(Transform), "localPosition.y",
                    AnimationCurve.EaseInOut(0f, 1.18f, duration, 1.08f));
            if (name == "GetUp")
            {
                clip.SetCurve("Torso", typeof(Transform), "localPosition.y",
                    AnimationCurve.EaseInOut(0f, 1.02f, duration, 1.18f));
                clip.SetCurve("LeftArm", typeof(Transform), "localEulerAnglesRaw.x",
                    AnimationCurve.EaseInOut(0f, -45f, duration, 0f));
                clip.SetCurve("RightArm", typeof(Transform), "localEulerAnglesRaw.x",
                    AnimationCurve.EaseInOut(0f, -45f, duration, 0f));
            }
            if (loop)
            {
                var settings = AnimationUtility.GetAnimationClipSettings(clip);
                settings.loopTime = true;
                AnimationUtility.SetAnimationClipSettings(clip, settings);
            }
            AssetDatabase.CreateAsset(clip, clipPath);
            return clip;
        }

        private static void AddTriggerTransition(AnimatorStateMachine machine, AnimatorState target,
            string trigger, float duration)
        {
            AnimatorStateTransition transition = machine.AddAnyStateTransition(target);
            transition.hasExitTime = false;
            transition.duration = duration;
            transition.AddCondition(AnimatorConditionMode.If, 0f, trigger);
        }

        private static void AddExitTransition(AnimatorState from, AnimatorState to, float exitTime)
        {
            AnimatorStateTransition transition = from.AddTransition(to);
            transition.hasExitTime = true;
            transition.exitTime = exitTime;
            transition.duration = 0.08f;
        }

        private static T GetOrAdd<T>(GameObject target) where T : Component
        {
            T component = target.GetComponent<T>();
            return component != null ? component : Undo.AddComponent<T>(target);
        }

        private static void EnsureFolder(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            string parent = System.IO.Path.GetDirectoryName(path).Replace("\\", "/");
            string name = System.IO.Path.GetFileName(path);
            if (!AssetDatabase.IsValidFolder(parent)) EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, name);
        }
    }
}
