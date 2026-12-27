using Karachi.AI;
using Karachi.Core;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>
    /// Ported from weaponSystem.ts: unarmed/pistol toggle, 12-round magazine, 72 reserve ammo,
    /// 1.05s reload, raycast hit detection, hitmarker, and muzzle flash/tracer VFX hooks.
    /// </summary>
    public sealed class WeaponSystem : MonoBehaviour
    {
        public WeaponId weaponId = WeaponId.Unarmed;
        public int magSize = 12;
        public int ammoInMag = 12;
        public int reserveAmmo = 72;
        public float reloadDuration = 1.05f;
        public float fireInterval = 0.24f;
        public float pistolDamage = 34f;
        public float pistolRange = 85f;
        public LayerMask hitMask;

        public Transform muzzleTransform;
        public Light muzzleLight;
        public LineRenderer tracerLine;

        [Header("Input")]
        public Camera aimCamera;

        public bool IsReloading { get; private set; }
        public float HitMarker { get; private set; }
        public string TargetName { get; private set; }
        public float TargetHpPct { get; private set; }

        private float _fireCooldown;
        private float _reloadTimer;
        private float _flashTimer;
        private float _tracerTimer;
        private float _targetHudTimer;

        public bool StartReload()
        {
            if (!GameStateService.IsGameplayActive || weaponId != WeaponId.Pistol || IsReloading || ammoInMag >= magSize || reserveAmmo <= 0) return false;
            IsReloading = true;
            _reloadTimer = reloadDuration;
            return true;
        }

        public bool TryFire(Ray aimRay)
        {
            if (!GameStateService.IsGameplayActive || weaponId != WeaponId.Pistol || IsReloading || _fireCooldown > 0f) return false;
            if (ammoInMag <= 0) { StartReload(); return false; }

            ammoInMag--;
            _fireCooldown = fireInterval;
            Vector3 start = muzzleTransform != null ? muzzleTransform.position : aimRay.origin;
            Vector3 end = aimRay.origin + aimRay.direction * pistolRange;

            if (Physics.Raycast(aimRay, out var hit, pistolRange, hitMask, QueryTriggerInteraction.Ignore))
            {
                end = hit.point;
                var ped = hit.collider.GetComponentInParent<PedestrianAgent>();
                if (ped != null)
                {
                    ped.ApplyDamage(pistolDamage, start);
                    HitMarker = 1f;
                    TargetName = ped.personality.ToString();
                    TargetHpPct = Mathf.Round((ped.hp / Mathf.Max(1f, ped.maxHp)) * 100f);
                    _targetHudTimer = 3.0f;
                }
            }

            TriggerVfx(start, end);
            return true;
        }

        private void TriggerVfx(Vector3 start, Vector3 end)
        {
            _flashTimer = 0.065f;
            _tracerTimer = 0.085f;
            if (muzzleLight != null) muzzleLight.intensity = 6f;
            if (tracerLine != null)
            {
                tracerLine.enabled = true;
                tracerLine.SetPosition(0, start);
                tracerLine.SetPosition(1, end);
            }
        }

        private void Update()
        {
            if (!GameStateService.IsGameplayActive) return;

            if (KarachiInputService.ReloadPressedThisFrame)
                StartReload();

            if (KarachiInputService.FirePressedThisFrame && aimCamera != null)
            {
                Vector2 aimPosition = KarachiInputService.PointerPosition;
                if (aimPosition == Vector2.zero)
                    aimPosition = new Vector2(Screen.width * 0.5f, Screen.height * 0.5f);

                TryFire(aimCamera.ScreenPointToRay(aimPosition));
            }

            if (_fireCooldown > 0f) _fireCooldown -= Time.deltaTime;
            if (HitMarker > 0f) HitMarker = Mathf.Max(0f, HitMarker - Time.deltaTime * 4.5f);

            if (_targetHudTimer > 0f)
            {
                _targetHudTimer -= Time.deltaTime;
                if (_targetHudTimer <= 0f) TargetName = null;
            }
            if (_flashTimer > 0f)
            {
                _flashTimer -= Time.deltaTime;
                if (_flashTimer <= 0f && muzzleLight != null) muzzleLight.intensity = 0f;
            }
            if (_tracerTimer > 0f)
            {
                _tracerTimer -= Time.deltaTime;
                if (_tracerTimer <= 0f && tracerLine != null) tracerLine.enabled = false;
            }
            if (IsReloading)
            {
                _reloadTimer -= Time.deltaTime;
                if (_reloadTimer <= 0f)
                {
                    int take = Mathf.Min(magSize - ammoInMag, reserveAmmo);
                    ammoInMag += take;
                    reserveAmmo -= take;
                    IsReloading = false;
                }
            }
        }
    }
}
