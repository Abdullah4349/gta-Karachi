using UnityEngine;

namespace Karachi.AI
{
    /// <summary>Rotates low-poly traffic wheel visuals from the ambient agent's road speed.</summary>
    [DisallowMultipleComponent]
    public sealed class TrafficWheelAnimator : MonoBehaviour
    {
        public Transform[] wheels;
        [Min(0.05f)] public float wheelRadius = 0.34f;
        private Quaternion[] _baseRotations;

        private void Awake()
        {
            CacheBaseRotations();
        }

        private void CacheBaseRotations()
        {
            if (wheels == null) { _baseRotations = null; return; }
            _baseRotations = new Quaternion[wheels.Length];
            for (int i = 0; i < wheels.Length; i++)
                _baseRotations[i] = wheels[i] != null ? wheels[i].localRotation : Quaternion.identity;
        }

        public void Advance(float speedMetersPerSecond, float deltaTime)
        {
            if (wheels == null || wheelRadius <= 0.001f) return;
            if (_baseRotations == null || _baseRotations.Length != wheels.Length)
                CacheBaseRotations();
            if (_baseRotations == null) return;
            float degrees = speedMetersPerSecond / wheelRadius * Mathf.Rad2Deg * deltaTime;
            Quaternion spin = Quaternion.AngleAxis(degrees, Vector3.right);
            for (int i = 0; i < wheels.Length; i++)
                if (wheels[i] != null)
                    wheels[i].localRotation = _baseRotations[i] * spin;
        }
    }
}