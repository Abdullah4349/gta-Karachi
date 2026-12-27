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
        private CharacterController _controller;
        private KarachiPlayerVitality _vitality;
        private bool _built;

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
            AddBoxBody(avatarRoot.Find("Torso"), new Vector3(0.48f, 0.64f, 0.28f));
            AddSphereBody(avatarRoot.Find("Head"), 0.16f);
            AddLimbBody(avatarRoot.Find("LeftArm"), 0.072f, 0.48f);
            AddLimbBody(avatarRoot.Find("RightArm"), 0.072f, 0.48f);
            AddLimbBody(avatarRoot.Find("LeftLeg"), 0.09f, 0.69f);
            AddLimbBody(avatarRoot.Find("RightLeg"), 0.09f, 0.69f);
            _built = true;
            SetRagdoll(false);
        }

        private void AddBoxBody(Transform part, Vector3 size)
        {
            if (part == null) return;
            BoxCollider collider = part.GetComponent<BoxCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<BoxCollider>();
            collider.size = size;
            collider.enabled = false;
            AddRigidbody(part);
        }

        private void AddSphereBody(Transform part, float radius)
        {
            if (part == null) return;
            SphereCollider collider = part.GetComponent<SphereCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<SphereCollider>();
            collider.radius = radius;
            collider.enabled = false;
            AddRigidbody(part);
        }

        private void AddLimbBody(Transform part, float radius, float length)
        {
            if (part == null) return;
            CapsuleCollider collider = part.GetComponent<CapsuleCollider>();
            if (collider == null) collider = part.gameObject.AddComponent<CapsuleCollider>();
            collider.radius = radius;
            collider.height = length;
            collider.direction = 1;
            collider.center = Vector3.down * length * 0.5f;
            collider.enabled = false;
            AddRigidbody(part);
        }

        private void AddRigidbody(Transform part)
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
        }

        private void HandleKnockoutChanged(bool knockedOut) => SetRagdoll(knockedOut);

        private void SetRagdoll(bool enabled)
        {
            if (!_built && avatarRoot != null) BuildBodies();
            if (_animator != null) _animator.enabled = !enabled;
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
