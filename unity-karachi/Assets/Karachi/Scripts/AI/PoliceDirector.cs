using System;
using System.Collections.Generic;
using Karachi.Core;
using Karachi.GeoOsm;
using Karachi.Gameplay;
using UnityEngine;
using Unity.Scripting.LifecycleManagement;

namespace Karachi.AI
{
    public struct PoliceTierConfig
    {
        public int stars;
        public string agencyLabel;
        public int maxCruisers;
        public float cruiserMaxSpeedMs;
        public float sightRange;
        public float footRange;
        public float searchRadius;
        public float dispatchDelaySec;
        public bool allowPit;
        public string footTactics; // warn, sidearm, tactical
        public float evadeSeconds;
    }

    public struct PoliceStationNode
    {
        public string id;
        public string name;
        public Vector3 unityPosition;
    }

    public struct PoliceRadioCall
    {
        public string id;
        public string speaker;
        public string urdu;
        public string english;
        public string tone;
    }

    public enum PoliceTacticalMode { Intercept, PitLeft, PitRight, Flank, Search, BoxLead, Roadblock }

    public struct TacticalTargetResult
    {
        public Vector3 targetPos;
        public PoliceTacticalMode mode;
        public float speedScale;
        public bool shouldBrake;
    }

    /// <summary>
    /// GTA-inspired tactical Police AI &amp; Wanted system ported from policeAi.ts.
    /// Uses real Unity Physics.Raycast line-of-sight building occlusion, LKP perimeter sweeps,
    /// vehicle APB/incognito swap, and PIT/box/flank/dismount choreography.
    /// </summary>
    [NoAutoStaticsCleanup]
    public sealed class PoliceDirector : MonoBehaviour
    {
        [Header("References")]
        public Transform playerTransform;
        public PlayerController playerController;
        public LayerMask lineOfSightBlockers;

        [Header("Runtime State")]
        [Range(0, 5)] public int wantedStars;
        public bool suspectSpotted;
        public bool suspectUnknown;
        public bool isDispatching;
        public string activeApbLabel;
        public Vector3 lastKnownPlayerPos;
        public float evadeProgress; // 0..1

        public static readonly PoliceStationNode[] Stations =
        {
            new PoliceStationNode { id = "thana_preedy", name = "Preedy Police Station (Saddar)", unityPosition = GeoProjection.Wgs84ToUnity(24.8602, 67.0268) },
            new PoliceStationNode { id = "thana_clifton", name = "Clifton Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.8240, 67.0345) },
            new PoliceStationNode { id = "thana_tipu", name = "Shahrah-e-Faisal Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.8635, 67.0685) },
            new PoliceStationNode { id = "thana_gulshan", name = "Aziz Bhatti / Gulshan Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.9135, 67.0940) },
            new PoliceStationNode { id = "thana_nazimabad", name = "North Nazimabad / Hyderi Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.9345, 67.0430) },
            new PoliceStationNode { id = "thana_lyari", name = "Baghdadi / Lyari Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.8725, 67.0010) },
            new PoliceStationNode { id = "thana_korangi", name = "Korangi Industrial Thana", unityPosition = GeoProjection.Wgs84ToUnity(24.8355, 67.1180) }
        };

        public static readonly Dictionary<string, PoliceRadioCall> RadioCalls = new Dictionary<string, PoliceRadioCall>
        {
            ["dispatch_spotted"] = new PoliceRadioCall { id = "dispatch_spotted", speaker = "15 Madadgar Control", urdu = "تمام یونٹس متوجہ ہوں، مشتبہ ملزم کی نشاندہی ہو گئی!", english = "All units, visual confirmed on suspect! Mobilize interceptors.", tone = "warn" },
            ["pit_spin"] = new PoliceRadioCall { id = "pit_spin", speaker = "Eagle Squad Interceptor", urdu = "پی آئی ٹی پینتھرا شروع کر رہے ہیں، سائیڈ پر دباؤ ڈالو!", english = "Executing tactical PIT push on suspect rear quarter!", tone = "gold" },
            ["box_front"] = new PoliceRadioCall { id = "box_front", speaker = "Highway Patrol Lead", urdu = "آگے سے راستہ کاٹ رہے ہیں، گاڑی بکس کرو!", english = "Overtaking to box suspect from the front! Intersecting lane.", tone = "gold" },
            ["officers_dismount"] = new PoliceRadioCall { id = "officers_dismount", speaker = "Sindh Police Officer", urdu = "سندھ پولیس! گاڑی سے باہر نکلو اور ہاتھ اوپر کرو!", english = "Sindh Police! Step out of the vehicle with hands up!", tone = "warn" },
            ["roadblock_active"] = new PoliceRadioCall { id = "roadblock_active", speaker = "Tactical Unit 4", urdu = "شاہراہ پر روڈ بلاک اور ناکہ بندی قائم کر دی گئی ہے!", english = "Roadblock and tire spikestrip deployed on the avenue!", tone = "warn" },
            ["lost_visual"] = new PoliceRadioCall { id = "lost_visual", speaker = "15 Radio Dispatch", urdu = "مشتبہ شخص عمارتوں کے پیچھے چھپ گیا ہے، گھیراؤ جاری رکھیں۔", english = "Suspect broke line of sight. Holding perimeter sweep.", tone = "info" }
        };

        private float _dispatchTimer;
        private float _evadeTimer;

        private void Awake()
        {
            ResolvePlayerReferences();
        }

        private void ResolvePlayerReferences()
        {
            if (playerController == null && GameBootstrap.Instance != null)
                playerController = GameBootstrap.Instance.playerController;
            if (playerTransform == null && playerController != null)
                playerTransform = playerController.transform;
        }
        private readonly List<PoliceCruiserAI> _activeCruisers = new List<PoliceCruiserAI>();

        public event Action<int> OnWantedChanged;
        public event Action<PoliceRadioCall> OnRadioCall;

        public static PoliceTierConfig GetTierConfig(int stars) => Mathf.Clamp(stars, 0, 5) switch
        {
            1 => new PoliceTierConfig { stars = 1, agencyLabel = "Sindh Police Beat Patrol", maxCruisers = 2, cruiserMaxSpeedMs = 24.5f, sightRange = 76f, footRange = 52f, searchRadius = 62f, dispatchDelaySec = 1.8f, allowPit = false, footTactics = "warn", evadeSeconds = 13f },
            2 => new PoliceTierConfig { stars = 2, agencyLabel = "Madadgar 15 Mobile Units", maxCruisers = 3, cruiserMaxSpeedMs = 28.5f, sightRange = 90f, footRange = 64f, searchRadius = 76f, dispatchDelaySec = 1.2f, allowPit = true, footTactics = "sidearm", evadeSeconds = 17f },
            3 => new PoliceTierConfig { stars = 3, agencyLabel = "Highway Interceptors & Eagle Squad", maxCruisers = 4, cruiserMaxSpeedMs = 33.0f, sightRange = 104f, footRange = 74f, searchRadius = 92f, dispatchDelaySec = 0.85f, allowPit = true, footTactics = "sidearm", evadeSeconds = 21f },
            4 => new PoliceTierConfig { stars = 4, agencyLabel = "Tactical Unit & Arterial Roadblocks", maxCruisers = 5, cruiserMaxSpeedMs = 36.5f, sightRange = 116f, footRange = 84f, searchRadius = 108f, dispatchDelaySec = 0.6f, allowPit = true, footTactics = "tactical", evadeSeconds = 25f },
            5 => new PoliceTierConfig { stars = 5, agencyLabel = "Citywide Lockdown & Special Response", maxCruisers = 6, cruiserMaxSpeedMs = 39.5f, sightRange = 128f, footRange = 94f, searchRadius = 124f, dispatchDelaySec = 0.4f, allowPit = true, footTactics = "tactical", evadeSeconds = 29f },
            _ => new PoliceTierConfig { stars = 0, agencyLabel = "Clear" }
        };

        public static PoliceStationNode GetNearestStation(Vector3 worldPos)
        {
            int best = 0;
            float bestD2 = float.MaxValue;
            for (int i = 0; i < Stations.Length; i++)
            {
                float d2 = (Stations[i].unityPosition - worldPos).sqrMagnitude;
                if (d2 < bestD2) { bestD2 = d2; best = i; }
            }
            return Stations[best];
        }

        public void RegisterCruiser(PoliceCruiserAI cruiser)
        {
            if (cruiser != null && !_activeCruisers.Contains(cruiser)) _activeCruisers.Add(cruiser);
        }

        public void UnregisterCruiser(PoliceCruiserAI cruiser) => _activeCruisers.Remove(cruiser);

        public void ReportCrime(int addedStars, Vector3 crimePos, string vehicleApb = null)
        {
            int next = Mathf.Clamp(Mathf.Max(wantedStars, addedStars), 0, 5);
            if (next != wantedStars)
            {
                wantedStars = next;
                var tier = GetTierConfig(wantedStars);
                _dispatchTimer = tier.dispatchDelaySec;
                isDispatching = true;
                OnWantedChanged?.Invoke(wantedStars);
            }
            lastKnownPlayerPos = crimePos;
            suspectSpotted = true;
            suspectUnknown = false;
            _evadeTimer = 0f;
            evadeProgress = 0f;
            if (!string.IsNullOrEmpty(vehicleApb)) activeApbLabel = vehicleApb;
            EmitRadio("dispatch_spotted");
        }

        public void NotifyPlayerSwappedVehicle(bool inSightOfPolice, string newApb)
        {
            if (!inSightOfPolice && wantedStars > 0)
            {
                suspectUnknown = true;
                activeApbLabel = null;
            }
            else if (inSightOfPolice)
            {
                activeApbLabel = newApb;
                suspectUnknown = false;
            }
        }

        public void ClearWanted()
        {
            if (wantedStars == 0) return;
            wantedStars = 0;
            suspectSpotted = false;
            suspectUnknown = false;
            isDispatching = false;
            activeApbLabel = null;
            _evadeTimer = 0f;
            evadeProgress = 0f;
            OnWantedChanged?.Invoke(0);
        }

        public void EmitRadio(string callId)
        {
            if (RadioCalls.TryGetValue(callId, out var call))
            {
                OnRadioCall?.Invoke(call);
            }
        }

        public bool HasLineOfSight(Vector3 observerEye, Vector3 targetEye)
        {
            Vector3 dir = targetEye - observerEye;
            float dist = dir.magnitude;
            if (dist < 0.5f) return true;
            return !Physics.Raycast(observerEye, dir / dist, dist, lineOfSightBlockers, QueryTriggerInteraction.Ignore);
        }

        public bool CanObserverSpotPlayer(Vector3 obsPos, Vector3 obsForward, float baseRange, float coneCosThreshold, bool makingCommotion)
        {
            if (playerTransform == null) return false;
            Vector3 toPlayer = playerTransform.position - obsPos;
            toPlayer.y = 0f;
            float dist = toPlayer.magnitude;
            float rangeMult = suspectUnknown ? (makingCommotion ? 0.68f : 0.44f) : 1.0f;
            if (dist > baseRange * rangeMult) return false;

            float closeRadius = suspectUnknown ? 8.5f : 14.0f;
            if (dist > closeRadius)
            {
                float dot = Vector3.Dot(toPlayer.normalized, obsForward.normalized);
                float needed = suspectUnknown ? Mathf.Max(coneCosThreshold, 0.58f) : coneCosThreshold;
                if (dot < needed) return false;
            }
            return HasLineOfSight(obsPos + Vector3.up * 1.5f, playerTransform.position + Vector3.up * 1.4f);
        }

        public static TacticalTargetResult ComputePursuitTarget(
            int unitIndex, Vector3 copPos, Vector3 playerPos, Vector3 playerForward, float playerSpeed,
            bool inVehicle, Vector3 lastKnownPos, float searchRadius, bool spotted, bool allowPit, float elapsed)
        {
            if (!spotted)
            {
                const int sectorCount = 6;
                float baseAngle = ((unitIndex % sectorCount) / (float)sectorCount) * Mathf.PI * 2f;
                float sweepAngle = baseAngle + elapsed * (unitIndex % 2 == 0 ? 0.28f : -0.24f);
                float sweepDist = Mathf.Max(18f, searchRadius * (0.38f + 0.36f * Mathf.Sin(elapsed * 0.45f + unitIndex * 1.7f)));
                return new TacticalTargetResult
                {
                    targetPos = lastKnownPos + new Vector3(Mathf.Sin(sweepAngle) * sweepDist, 0f, Mathf.Cos(sweepAngle) * sweepDist),
                    mode = PoliceTacticalMode.Search,
                    speedScale = 0.62f
                };
            }

            float dist = Vector3.Distance(playerPos, copPos);
            Vector3 fwd = new Vector3(playerForward.x, 0f, playerForward.z).normalized;
            if (fwd.sqrMagnitude < 0.01f) fwd = Vector3.forward;
            Vector3 left = new Vector3(-fwd.z, 0f, fwd.x);

            // At elevated pursuit levels, the first three units can establish a moving
            // roadblock ahead of a fast vehicle. Remaining units retain flank/search roles.
            if (allowPit && inVehicle && Mathf.Abs(playerSpeed) > 10f &&
                dist > 36f && dist < 96f && unitIndex < 3)
            {
                float lateral = (unitIndex - 1) * 2.25f;
                return new TacticalTargetResult
                {
                    targetPos = playerPos + fwd * 28f + left * lateral,
                    mode = PoliceTacticalMode.Roadblock,
                    speedScale = 1.12f
                };
            }

            if (unitIndex == 0 && inVehicle && Mathf.Abs(playerSpeed) > 4.0f && dist < 38f)
            {
                bool isAhead = Vector3.Dot(copPos - playerPos, fwd) > 3.0f;
                if (isAhead)
                {
                    return new TacticalTargetResult { targetPos = playerPos + fwd * 9f, mode = PoliceTacticalMode.BoxLead, speedScale = 0.88f, shouldBrake = true };
                }
                return new TacticalTargetResult { targetPos = playerPos + fwd * 18f, mode = PoliceTacticalMode.BoxLead, speedScale = 1.08f };
            }

            if (allowPit && inVehicle && Mathf.Abs(playerSpeed) > 8.5f && dist < 28f && (unitIndex % 3 == 1 || unitIndex % 3 == 2))
            {
                float side = (unitIndex % 3 == 1) ? 1f : -1f;
                return new TacticalTargetResult
                {
                    targetPos = playerPos - fwd * 1.8f + left * (1.75f * side),
                    mode = side > 0f ? PoliceTacticalMode.PitLeft : PoliceTacticalMode.PitRight,
                    speedScale = 1.05f
                };
            }

            if (unitIndex >= 2 && dist > 18f)
            {
                float flankSide = (unitIndex % 2 == 0) ? 1f : -1f;
                float lead = Mathf.Min(26f, Mathf.Abs(playerSpeed) * 0.95f + 8f);
                return new TacticalTargetResult { targetPos = playerPos + fwd * lead + left * (11f * flankSide), mode = PoliceTacticalMode.Flank, speedScale = 1.0f };
            }

            float leadTime = Mathf.Min(0.95f, dist / 42f);
            return new TacticalTargetResult { targetPos = playerPos + fwd * (playerSpeed * leadTime), mode = PoliceTacticalMode.Intercept, speedScale = 1.0f };
        }

        public static bool ShouldOfficersDismount(float distToPlayer, float playerSpeed, bool inVehicle, float copSpeed, bool copDisabled)
        {
            if (copDisabled) return true;
            if (!inVehicle && distToPlayer < 24f) return true;
            if (inVehicle && distToPlayer < 19f && Mathf.Abs(playerSpeed) < 4.2f && Mathf.Abs(copSpeed) < 6.0f) return true;
            return false;
        }

        private void Update()
        {
            if (playerController == null || playerTransform == null)
                ResolvePlayerReferences();
            if (wantedStars <= 0 || playerTransform == null) return;
            var tier = GetTierConfig(wantedStars);

            if (isDispatching)
            {
                _dispatchTimer -= Time.deltaTime;
                if (_dispatchTimer <= 0f) isDispatching = false;
            }

            bool anySpotted = false;
            for (int i = 0; i < _activeCruisers.Count; i++)
            {
                var c = _activeCruisers[i];
                if (c == null) continue;
                bool see = CanObserverSpotPlayer(c.transform.position, c.transform.forward, tier.sightRange, 0.25f, false);
                if (see)
                {
                    anySpotted = true;
                    lastKnownPlayerPos = playerTransform.position;
                    suspectUnknown = false;
                }
            }

            if (anySpotted)
            {
                suspectSpotted = true;
                _evadeTimer = 0f;
                evadeProgress = 0f;
            }
            else if (!isDispatching)
            {
                if (suspectSpotted)
                {
                    suspectSpotted = false;
                    EmitRadio("lost_visual");
                }
                _evadeTimer += Time.deltaTime;
                evadeProgress = Mathf.Clamp01(_evadeTimer / Mathf.Max(5f, tier.evadeSeconds));
                if (_evadeTimer >= tier.evadeSeconds) ClearWanted();
            }
        }
    }
}
