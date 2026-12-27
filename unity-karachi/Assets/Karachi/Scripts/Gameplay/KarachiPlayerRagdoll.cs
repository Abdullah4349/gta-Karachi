using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Lightweight generated-avatar ragdoll. Physics bodies are built only for the project's transform-rig avatar.</summary>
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
            if (avatarRoot == null)
            {
                Transform candidate = transform.Find("KarachiPlayerAvatar");
                if (candidate != null) avatarRoot = candidate;
            }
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
            AddBody(avatarRoot.Find("Torso"), new BoxCollider { size = new Vector3(0.48f, 0.64f, 0.28f) });
            AddBody(avatarRoot.Find("Head"), new SphereCollider { radius = 0.16f });
            AddLimb(avatarRoot.Find("LeftArm"), 0.072f, 0.48f);
            AddLimb(avatarRoot.Find("RightArm"), 0.072f, 0.48f);
            AddLimb(avatarRoot.Find("LeftLeg"), 0.09f, 0.69f);
            AddLimb(avatarRoot.Find("RightLeg"), 0.09f, 0.69f);
            _built = true;
            SetRagdoll(false);
        }

        private void AddLimb(Transform part, float radius, float length)
        {
            if (part == null) return;
            var capsule = new CapsuleCollider { radius = radius, height = length, direction = 1, center = Vector3.down * length * 0.5f };
            AddBody(part, capsule);
        }

        private void AddBody(Transform part, Collider collider)
        {
            if (part == null) return;
            collider.enabled = false;
            collider.isTrigger = false;
            collider.hideFlags = HideFlags.DontSave;
            part.gameObject.AddComponent(collider.GetType());
            Collider attached = part.GetComponent<Collider>();
            if (attached != null)
            {
                CopyCollider(collider, attached);
                _colliders.Add(attached);
            }
            Destroy(collider);
            Rigidbody body = part.GetComponent<Rigidbody>();
            if (body == null) body = part.gameObject.AddComponent<Rigidbody>();
            body.mass = part.name.Contains("Leg") ? 3f : part.name.Contains("Arm") ? 1.5f : 5f;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.Continuous;
            body.isKinematic = true;
            _bodies.Add(body);
        }

        private static void CopyCollider(Collider source, Collider destination)
        {
            if (source is CapsuleCollider sc && destination is CapsuleCollider dc)
            {
                dc.radius = sc.radius; dc.height = sc.height; dc.direction = sc.direction; dc.center = sc.center;
            }
            else if (source is SphereCollider ss && destination is SphereCollider ds)
            {
                ds.radius = ss.radius; ds.center = ss.center;
            }
            else if (source is BoxCollider sb && destination is BoxCollider db)
            {
                db.size = sb.size; db.center = sb.center;
            }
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
            else if (_controller != null && !enabled && !_vitality.IsKnockedOut) _controller.enabled = true;
        }
    }
}
