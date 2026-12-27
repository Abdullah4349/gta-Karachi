using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Lightweight generated-avatar ragdoll built for the project's transform-rig avatar.</summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(KarachiPlayerVitality))]
    public sealed class KarachiPlayerRagdoll : MonoBehaviour
    {
        public Transform avatarRoot;
        private readonly List<Rigidbody> _bodies = new List<Rigidbody>();
        private readonly List<Collider> _colliders = new List<Collider>();
        private Animator _animator;
        private KarachiPlayerAvatarAnimation _proceduralAnimation;
        private KarachiPlayerAnimatorDriver _animatorDriver;
        private KarachiPlayerPoseAssist _poseAssist;
        private CharacterController _controller;
        private KarachiPlayerVitality _vitality;
        private bool _built;
        private Transform[] _parts;
        private Vector3[] _initialPositions;
        private Quaternion[] _initialRotations;

        private void Awake()
        {
            _controller = GetComponent<CharacterController>();
            _vitality = GetComponent<KarachiPlayerVitality>();
            if (avatarRoot == null) avatarRoot = transform.Find("KarachiPlayerAvatar");
            BuildBodies();
        }

        private void OnEnable()
        {
            if (_vitality == null) _vitality = GetComponent<KarachiPlayerVitality>();
            if (_vitality != null) _vitality.KnockoutChanged += HandleKnockoutChanged;
        }

        private void OnDisable()
        {
            if (_vitality != null) _vitality.KnockoutChanged -= HandleKnockoutChanged;
        }

        private void BuildBodies()
        {
            if (_built || avatarRoot == null) return;
            _animator = avatarRoot.GetComponent<Animator>();
            _proceduralAnimation = avatarRoot.GetComponent<KarachiPlayerAvatarAnimation>();
            _animatorDriver = avatarRoot.GetComponent<KarachiPlayerAnimatorDriver>();
            _poseAssist = avatarRoot.GetComponent<KarachiPlayerPoseAssist>();
            Transform torso = avatarRoot.Find("Torso");
            Rigidbody torsoBody = AddBoxBody(torso, new Vector3(0.48f, 0.64f, 0.28f));
            Connect(AddSphereBody(avatarRoot.Find("Head"), 0.16f), torsoBody);
            Connect(AddLimbBody(avatarRoot.Find("LeftArm"), 0.072f, 0.48f), torsoBody);
            Connect(AddLimbBody(avatarRoot.Find("RightArm"), 0.072f, 0.48f), torsoBody);
            Connect(AddLimbBody(avatarRoot.Find("LeftLeg"), 0.09f, 0.69f), torsoBody);
            Connect(AddLimbBody(avatarRoot.Find("RightLeg"), 0.09f, 0.69f), torsoBody);
            _parts = new[]
            {
                torso, avatarRoot.Find("Head"), avatarRoot.Find("LeftArm"),
                avatarRoot.Find("RightArm"), avatarRoot.Find("LeftLeg"), avatarRoot.Find("RightLeg")
            };
            _initialPositions = new Vector3[_parts.Length];
            _initialRotations = new Quaternion[_parts.Length];
            for (int i = 0; i < _parts.Length; i++)
            {
                if (_parts[i] == null) continue;
                _initialPositions[i] = _parts[i].localPosition;
                _initialRotations[i] = _parts[i].localRotation;
            }
            _built = true;
            SetRagdoll(false);
        }

        private Rigidbody AddBoxBody(Transform part, Vector3 size)
        {
            if (part == null) return null;
            BoxCollider collider = part.GetComponent<BoxCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<BoxCollider>();
            collider.size = size;
            collider.enabled = false;
            return AddRigidbody(part);
        }

        private Rigidbody AddSphereBody(Transform part, float radius)
        {
            if (part == null) return null;
            SphereCollider collider = part.GetComponent<SphereCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<SphereCollider>();
            collider.radius = radius;
            collider.enabled = false;
            return AddRigidbody(part);
        }

        private Rigidbody AddLimbBody(Transform part, float radius, float length)
        {
            if (part == null) return null;
            CapsuleCollider collider = part.GetComponent<CapsuleCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<CapsuleCollider>();
            collider.radius = radius;
            collider.height = length;
            collider.direction = 1;
            collider.center = Vector3.down * length * 0.5f;
            collider.enabled = false;
            return AddRigidbody(part);
        }

        private Rigidbody AddRigidbody(Transform part)
        {
            Rigidbody body = part.GetComponent<Rigidbody>();
            if (body == null) body = part.gameObject.AddComponent<Rigidbody>();
            body.mass = part.name.Contains("Leg") ? 3f : part.name.Contains("Arm") ? 1.5f : 5f;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.Continuous;
            body.isKinematic = true;
            Collider collider = part.GetComponent<Collider>();
            if (collider != null) _colliders.Add(collider);
            _bodies.Add(body);
            return body;
        }

        private static void Connect(Rigidbody limb, Rigidbody torso)
        {
            if (limb == null || torso == null) return;
            CharacterJoint joint = limb.GetComponent<CharacterJoint>();
            if (joint == null) joint = limb.gameObject.AddComponent<CharacterJoint>();
            joint.connectedBody = torso;
            joint.enableCollision = false;
            joint.enablePreprocessing = true;
            joint.swing1Limit = new SoftJointLimit { limit = 35f };
            joint.swing2Limit = new SoftJointLimit { limit = 35f };
            joint.lowTwistLimit = new SoftJointLimit { limit = -25f };
            joint.highTwistLimit = new SoftJointLimit { limit = 25f };
        }

        private void HandleKnockoutChanged(bool knockedOut)
        {
            SetRagdoll(knockedOut);
            if (!knockedOut && _animator != null && _animator.enabled)
                _animator.SetTrigger("GetUp");
        }

        private void SetRagdoll(bool enabled)
        {
            if (!_built && avatarRoot != null) BuildBodies();
            if (!enabled)
                for (int i = 0; i < _bodies.Count; i++)
                    if (_bodies[i] != null) _bodies[i].isKinematic = true;
            if (!enabled && _parts != null)
            {
                for (int i = 0; i < _parts.Length; i++)
                {
                    if (_parts[i] == null) continue;
                    _parts[i].localPosition = _initialPositions[i];
                    _parts[i].localRotation = _initialRotations[i];
                }
            }
            if (_animator != null) _animator.enabled = !enabled;
            if (_proceduralAnimation != null) _proceduralAnimation.enabled = !enabled;
            if (_animatorDriver != null) _animatorDriver.enabled = !enabled;
            if (_poseAssist != null) _poseAssist.enabled = !enabled;
            for (int i = 0; i < _colliders.Count; i++)
                if (_colliders[i] != null) _colliders[i].enabled = enabled;
            for (int i = 0; i < _bodies.Count; i++)
            {
                Rigidbody body = _bodies[i];
                if (body == null) continue;
                body.isKinematic = !enabled;
                if (enabled) body.WakeUp();
                else body.velocity = Vector3.zero;
            }
            if (_controller != null && enabled && _controller.enabled) _controller.enabled = false;
            else if (_controller != null && !enabled && _vitality != null && !_vitality.IsKnockedOut)
                _controller.enabled = true;
        }
    }
}
