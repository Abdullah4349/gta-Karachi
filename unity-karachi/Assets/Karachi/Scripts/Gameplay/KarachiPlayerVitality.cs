using System;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Health, armour mitigation, fall damage and recoverable knockout state for the player.</summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(CharacterController))]
    public sealed class KarachiPlayerVitality : MonoBehaviour
    {
        [Min(1f)] public float maximumHealth = 100f;
        [Min(0f)] public float maximumArmour = 100f;
        [Range(0f, 1f)] public float armourAbsorption = 0.65f;
        [Min(0f)] public float safeFallHeight = 3.2f;
        [Min(0f)] public float fallDamagePerMetre = 12f;
        [Min(1f)] public float knockoutRecoverySeconds = 2.4f;

        public float Health { get; private set; } = 100f;
        public float Armour { get; private set; }
        public bool IsKnockedOut { get; private set; }
        public event Action<float, float> HealthChanged;
        public event Action<bool> KnockoutChanged;

        private CharacterController _controller;
        private float _fallStartY;
        private bool _wasGrounded;
        private float _knockoutTimer;

        private void Awake()
        {
            _controller = GetComponent<CharacterController>();
            Health = Mathf.Clamp(Health, 0f, maximumHealth);
            _wasGrounded = _controller.isGrounded;
            _fallStartY = transform.position.y;
        }

        private void Update()
        {
            if (IsKnockedOut)
            {
                _knockoutTimer -= Time.deltaTime;
                if (_knockoutTimer <= 0f) Recover();
                return;
            }
            if (_controller == null || !_controller.enabled) return;
            bool grounded = _controller.isGrounded;
            if (_wasGrounded && !grounded) _fallStartY = transform.position.y;
            if (!_wasGrounded && grounded)
            {
                float drop = _fallStartY - transform.position.y;
                if (drop > safeFallHeight)
                    ApplyDamage((drop - safeFallHeight) * fallDamagePerMetre);
            }
            _wasGrounded = grounded;
            PlayerController player = GetComponent<PlayerController>();
            if (player != null)
            {
                player.health = Health;
                player.armor = Armour;
            }
        }

        public void SetArmour(float value)
        {
            Armour = Mathf.Clamp(value, 0f, maximumArmour);
        }

        public void ApplyDamage(float amount)
        {
            if (amount <= 0f || IsKnockedOut) return;
            float absorbed = Mathf.Min(Armour, amount * armourAbsorption);
            Armour -= absorbed;
            Health = Mathf.Max(0f, Health - (amount - absorbed));
            HealthChanged?.Invoke(Health, Armour);
            if (Health <= 0f) KnockOut();
        }

        public void Heal(float amount)
        {
            if (amount <= 0f || IsKnockedOut) return;
            Health = Mathf.Min(maximumHealth, Health + amount);
            HealthChanged?.Invoke(Health, Armour);
        }

        private void KnockOut()
        {
            if (IsKnockedOut) return;
            IsKnockedOut = true;
            KnockoutChanged?.Invoke(true);
            _knockoutTimer = knockoutRecoverySeconds;
            if (_controller != null) _controller.enabled = false;
        }

        public void Recover()
        {
            if (!IsKnockedOut) return;
            Health = Mathf.Max(25f, maximumHealth * 0.25f);
            IsKnockedOut = false;
            KnockoutChanged?.Invoke(false);
            if (_controller != null)
            {
                _controller.enabled = true;
                _controller.Move(Vector3.down * 0.05f);
            }
            HealthChanged?.Invoke(Health, Armour);
        }
    }
}
