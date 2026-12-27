using Karachi.Core;
using Karachi.Vehicles;
using UnityEngine;

namespace Karachi.Gameplay
{
    /// <summary>Handles keyboard and mobile touch boarding/exiting for the generated harbour boat.</summary>
    [DisallowMultipleComponent]
    [RequireComponent(typeof(BoatBuoyancyController))]
    public sealed class KarachiBoatTestInteraction : MonoBehaviour
    {
        public float interactionDistance = 4.2f;
        public Transform interactionPoint;

        private BoatBuoyancyController _boat;
        private PlayerController _player;

        private void Awake()
        {
            _boat = GetComponent<BoatBuoyancyController>();
            _player = Object.FindAnyObjectByType<PlayerController>();
        }

        private void Update()
        {
            if (_boat == null) _boat = GetComponent<BoatBuoyancyController>();
            if (_player == null) _player = Object.FindAnyObjectByType<PlayerController>();
            if (_boat == null || _player == null) return;

            bool playerIsAboard = _player.CurrentBoat == _boat;
            if (playerIsAboard)
            {
                bool exitPressed = KarachiInputService.InteractPressedThisFrame ||
                    _player.ConsumeVirtualInteractPressed();
                if (exitPressed)
                    _player.ExitVehicle();
                return;
            }

            if (!_player.gameObject.activeInHierarchy)
                return;

            Vector3 point = interactionPoint != null ? interactionPoint.position : transform.position;
            if (Vector3.Distance(_player.transform.position, point) > interactionDistance)
                return;

            bool enterPressed = KarachiInputService.InteractPressedThisFrame ||
                _player.ConsumeVirtualInteractPressed();
            if (enterPressed)
                _player.EnterBoat(_boat);
        }

        private void OnDrawGizmosSelected()
        {
            Gizmos.color = new Color(0.1f, 0.75f, 1f, 0.8f);
            Vector3 point = interactionPoint != null ? interactionPoint.position : transform.position;
            Gizmos.DrawWireSphere(point, interactionDistance);
        }
    }
}