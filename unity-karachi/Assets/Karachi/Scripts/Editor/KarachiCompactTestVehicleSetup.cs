using Karachi.Core;
using Karachi.Gameplay;
using Karachi.Vehicles;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>Places the generated custom-mesh compact vehicle and adds its PhysX drive system.</summary>
    public static class KarachiCompactTestVehicleSetup
    {
        private const string ProfileFolder = "Assets/Karachi/ScriptableObjects/Vehicles";
        private const string VehiclePrefabPath = "Assets/Karachi/Prefabs/PlayerVehicles/KarachiCompact_Player.prefab";

        [MenuItem("Tools/Karachi/Generate Compact Test Vehicle")]
        public static void Generate()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            VehicleProfileSO profile = FindCompactProfile();
            if (profile == null)
            {
                EditorUtility.DisplayDialog("Compact Vehicle Profile Not Found",
                    "No starter compact-car VehicleProfileSO was found in " + ProfileFolder + ".", "OK");
                return;
            }

            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(VehiclePrefabPath);
            if (prefab == null)
            {
                EditorUtility.DisplayDialog("Compact Vehicle Prefab Missing",
                    "Run Tools > Karachi > Stage 3 > Generate Player Compact Vehicle Prefab first.", "OK");
                return;
            }

            PlayerController player = Object.FindAnyObjectByType<PlayerController>();
            Vector3 spawnPosition = player != null
                ? player.transform.position + player.transform.forward * 5f + Vector3.up * 0.5f
                : new Vector3(0f, 1f, 0f);
            Quaternion spawnRotation = player != null
                ? Quaternion.LookRotation(player.transform.forward, Vector3.up)
                : Quaternion.identity;

            GameObject vehicleObject = PrefabUtility.InstantiatePrefab(prefab, SceneManager.GetActiveScene()) as GameObject;
            if (vehicleObject == null)
            {
                Debug.LogError("[KarachiCompactTestVehicleSetup] Could not instantiate the generated player vehicle prefab.");
                return;
            }

            Undo.RegisterCreatedObjectUndo(vehicleObject, "Create Karachi Compact Test Vehicle");
            vehicleObject.name = "KarachiCompact_Player_Test";
            vehicleObject.transform.SetPositionAndRotation(spawnPosition, spawnRotation);

            Rigidbody body = vehicleObject.GetComponent<Rigidbody>();
            if (body == null) body = Undo.AddComponent<Rigidbody>(vehicleObject);
            body.isKinematic = false;
            body.useGravity = true;
            body.mass = profile.massKg;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;
            body.linearDamping = profile.linearDamping;
            body.angularDamping = profile.angularDamping;

            BoxCollider chassis = vehicleObject.GetComponent<BoxCollider>();
            if (chassis == null) chassis = Undo.AddComponent<BoxCollider>(vehicleObject);
            chassis.center = new Vector3(0f, profile.chassisOffsetY, 0f);
            chassis.size = profile.chassisHalfExtents * 2f;
            chassis.isTrigger = false;

            VehicleInputAdapter inputAdapter = vehicleObject.GetComponent<VehicleInputAdapter>();
            if (inputAdapter == null) inputAdapter = Undo.AddComponent<VehicleInputAdapter>(vehicleObject);

            var wheelColliders = new WheelCollider[profile.wheels.Length];
            var wheelVisuals = new Transform[profile.wheels.Length];
            for (int i = 0; i < profile.wheels.Length; i++)
            {
                WheelMountSpec wheelSpec = profile.wheels[i];
                string wheelName = "WheelVisual_" + wheelSpec.id;
                Transform visual = vehicleObject.transform.Find(wheelName);
                if (visual == null)
                {
                    Debug.LogError("[KarachiCompactTestVehicleSetup] Missing custom-mesh wheel visual: " + wheelName);
                    Undo.DestroyObjectImmediate(vehicleObject);
                    return;
                }

                wheelVisuals[i] = visual;
                var wheelObject = new GameObject("WheelCollider_" + wheelSpec.id);
                Undo.RegisterCreatedObjectUndo(wheelObject, "Create WheelCollider " + wheelSpec.id);
                wheelObject.transform.SetParent(vehicleObject.transform, false);
                wheelObject.transform.localPosition = wheelSpec.localPosition;
                WheelCollider wheelCollider = wheelObject.AddComponent<WheelCollider>();
                wheelCollider.radius = wheelSpec.radius;
                wheelCollider.suspensionDistance = wheelSpec.suspensionDistance;
                wheelCollider.mass = 18f;
                wheelCollider.forceAppPointDistance = 0.12f;
                wheelColliders[i] = wheelCollider;
            }

            KarachiVehicleController controller = vehicleObject.GetComponent<KarachiVehicleController>();
            if (controller == null) controller = Undo.AddComponent<KarachiVehicleController>(vehicleObject);
            controller.profile = profile;
            controller.inputAdapter = inputAdapter;
            controller.wheelColliders = wheelColliders;
            controller.wheelVisuals = wheelVisuals;
            controller.skyController = Object.FindAnyObjectByType<KarachiSkyController>();
            controller.isPlayerDriven = false;
            controller.ApplyProfile();

            if (vehicleObject.GetComponent<KarachiVehicleTestInteraction>() == null)
                Undo.AddComponent<KarachiVehicleTestInteraction>(vehicleObject);

            EditorUtility.SetDirty(vehicleObject);
            EditorSceneManager.MarkSceneDirty(vehicleObject.scene);
            EditorSceneManager.SaveScene(vehicleObject.scene);
            Selection.activeGameObject = vehicleObject;
            Debug.Log("[KarachiCompactTestVehicleSetup] Generated custom-mesh compact test vehicle with " +
                wheelColliders.Length + " WheelColliders and the production vehicle controller.");
        }

        private static VehicleProfileSO FindCompactProfile()
        {
            string[] guids = AssetDatabase.FindAssets("t:VehicleProfileSO", new[] { ProfileFolder });
            foreach (string guid in guids)
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                VehicleProfileSO profile = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(path);
                if (profile != null && profile.id == VehicleId.Khyber800)
                    return profile;
            }
            return null;
        }
    }
}