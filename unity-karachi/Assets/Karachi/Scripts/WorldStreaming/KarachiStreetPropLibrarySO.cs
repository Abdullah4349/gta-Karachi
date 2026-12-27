using UnityEngine;

namespace Karachi.WorldStreaming
{
    /// <summary>Original, project-owned modular street props used by environment dressing tools.</summary>
    [CreateAssetMenu(menuName = "Karachi/Street Prop Library", fileName = "KarachiStreetPropLibrary")]
    public sealed class KarachiStreetPropLibrarySO : ScriptableObject
    {
        [Header("Rooftop")]
        public GameObject rooftopWaterTank;
        public GameObject rooftopAirConditioner;
        public GameObject satelliteDish;

        [Header("Street Furniture")]
        public GameObject streetLight;
        public GameObject utilityPole;
        public GameObject shopAwning;
        public GameObject shopSignboard;
    }
}