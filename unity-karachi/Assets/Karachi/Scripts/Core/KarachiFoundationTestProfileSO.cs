using UnityEngine;

namespace Karachi.Core
{
    /// <summary>
    /// Tunable dimensions for the disposable Stage 1 physics traversal fixture.
    /// This profile is test tooling data and is not referenced by the production world.
    /// </summary>
    [CreateAssetMenu(
        fileName = "KarachiFoundationTestProfile",
        menuName = "Karachi/Tests/Foundation Test Profile")]
    public sealed class KarachiFoundationTestProfileSO : ScriptableObject
    {
        [Header("Traversal Course")]
        public Vector3 courseGroundSize = new Vector3(48f, 0.4f, 28f);
        public float rampLength = 8f;
        public float rampWidth = 5f;
        public float rampThickness = 0.35f;
        [Range(3f, 35f)] public float rampAngle = 12f;

        [Header("Kerb")]
        public float kerbLength = 6f;
        public float kerbWidth = 0.35f;
        public float kerbHeight = 0.18f;

        [Header("Stairs")]
        [Range(2, 12)] public int stairCount = 5;
        public float stairWidth = 2.4f;
        public float stairStepDepth = 0.32f;
        public float stairStepHeight = 0.18f;

        [Header("Wall")]
        public float wallLength = 5f;
        public float wallThickness = 0.35f;
        public float wallHeight = 2.5f;

        [Header("Slope")]
        public float slopeLength = 7f;
        public float slopeWidth = 4f;
        public float slopeThickness = 0.35f;
        [Range(3f, 35f)] public float slopeAngle = 18f;

        [Header("World Scale Comparison")]
        [Range(0.05f, 1f)] public float currentMapScale = 0.20f;
        public float comparisonScale = 1f;
        public float referenceRoadWidth = 7f;
        public float referenceRoadLength = 30f;
        public float referenceCarLength = 4.2f;
        public float referenceCarWidth = 1.8f;

        [Header("Test Rigidbodies")]
        public float testVehicleMassKg = 1200f;
        public Vector3 testVehicleEnvelope = new Vector3(1.8f, 1f, 1.2f);
        public float dropHeight = 5f;

        private void OnValidate()
        {
            courseGroundSize.x = Mathf.Max(20f, courseGroundSize.x);
            courseGroundSize.y = Mathf.Max(0.1f, courseGroundSize.y);
            courseGroundSize.z = Mathf.Max(16f, courseGroundSize.z);
            rampLength = Mathf.Max(2f, rampLength);
            rampWidth = Mathf.Max(1f, rampWidth);
            rampThickness = Mathf.Max(0.1f, rampThickness);
            kerbLength = Mathf.Max(1f, kerbLength);
            kerbWidth = Mathf.Max(0.1f, kerbWidth);
            kerbHeight = Mathf.Max(0.05f, kerbHeight);
            stairWidth = Mathf.Max(0.5f, stairWidth);
            stairStepDepth = Mathf.Max(0.1f, stairStepDepth);
            stairStepHeight = Mathf.Max(0.05f, stairStepHeight);
            wallLength = Mathf.Max(1f, wallLength);
            wallThickness = Mathf.Max(0.1f, wallThickness);
            wallHeight = Mathf.Max(0.5f, wallHeight);
            slopeLength = Mathf.Max(2f, slopeLength);
            slopeWidth = Mathf.Max(1f, slopeWidth);
            slopeThickness = Mathf.Max(0.1f, slopeThickness);
            currentMapScale = Mathf.Clamp(currentMapScale, 0.05f, 1f);
            comparisonScale = Mathf.Max(0.05f, comparisonScale);
            referenceRoadWidth = Mathf.Max(1f, referenceRoadWidth);
            referenceRoadLength = Mathf.Max(2f, referenceRoadLength);
            referenceCarLength = Mathf.Max(1f, referenceCarLength);
            referenceCarWidth = Mathf.Max(0.5f, referenceCarWidth);
            testVehicleMassKg = Mathf.Max(1f, testVehicleMassKg);
            testVehicleEnvelope.x = Mathf.Max(0.2f, testVehicleEnvelope.x);
            testVehicleEnvelope.y = Mathf.Max(0.2f, testVehicleEnvelope.y);
            testVehicleEnvelope.z = Mathf.Max(0.2f, testVehicleEnvelope.z);
            dropHeight = Mathf.Max(1f, dropHeight);
        }
    }
}