using Karachi.Core;
using Karachi.Gameplay;
using Karachi.Vehicles;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>Instantiates the generated harbour boat with the production buoyancy/input components.</summary>
    public static class KarachiBoatTestSetup
    {
        private const string ProfileFolder = "Assets/Karachi/ScriptableObjects/Vehicles";
        private const string PrefabPath = "Assets/Karachi/Prefabs/PlayerVehicles/KarachiHarbourSpeedboat.prefab";

        [MenuItem("Tools/Karachi/Generate Harbour Speedboat Test Vehicle")]
        public static void Generate()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            VehicleProfileSO profile = FindBoatProfile();
            if (profile == null)
            {
                EditorUtility.DisplayDialog("Boat Profile Missing",
                    "No HarbourSpeedboat VehicleProfileSO was found in " + ProfileFolder + ".", "OK");
                return;
            }

            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            if (prefab == null)
            {
                EditorUtility.DisplayDialog("Boat Prefab Missing",
                    "Run Tools > Karachi > Stage 3 > Generate Harbour Speedboat Prefab first.", "OK");
                return;
            }

            PlayerController player = Object.FindAnyObjectByType<PlayerController>();
            Vector3 spawnPosition = player != null
                ? player.transform.position + player.transform.forward * 7f + Vector3.up * 0.6f
                : new Vector3(0f, 0.6f, 0f);
            Quaternion spawnRotation = player != null
                ? Quaternion.LookRotation(player.transform.forward, Vector3.up)
                : Quaternion.identity;

            GameObject boatObject = PrefabUtility.InstantiatePrefab(prefab, SceneManager.GetActiveScene()) as GameObject;
            if (boatObject == null)
            {
                Debug.LogError("[KarachiBoatTestSetup] Could not instantiate the harbour boat prefab.");
                return;
            }

            Undo.RegisterCreatedObjectUndo(boatObject, "Create Harbour Speedboat Test Vehicle");
            boatObject.name = "KarachiHarbourSpeedboat_Test";
            boatObject.transform.SetPositionAndRotation(spawnPosition, spawnRotation);

            Rigidbody body = boatObject.GetComponent<Rigidbody>();
            if (body == null) body = Undo.AddComponent<Rigidbody>(boatObject);
            body.isKinematic = false;
            body.useGravity = true;
            body.mass = profile.massKg;
            body.linearDamping = 0.08f;
            body.angularDamping = 0.25f;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;

            BoxCollider hullCollider = boatObject.GetComponent<BoxCollider>();
            if (hullCollider == null) hullCollider = Undo.AddComponent<BoxCollider>(boatObject);
            hullCollider.center = new Vector3(0f, -0.04f, 0f);
            hullCollider.size = new Vector3(1.9f, 0.72f, 4.4f);
            hullCollider.isTrigger = false;

            VehicleInputAdapter inputAdapter = boatObject.GetComponent<VehicleInputAdapter>();
            if (inputAdapter == null) inputAdapter = Undo.AddComponent<VehicleInputAdapter>(boatObject);

            BoatBuoyancyController boat = boatObject.GetComponent<BoatBuoyancyController>();
            if (boat == null) boat = Undo.AddComponent<BoatBuoyancyController>(boatObject);
            boat.profile = profile;
            boat.inputAdapter = inputAdapter;
            boat.skyController = Object.FindAnyObjectByType<KarachiSkyController>();
            boat.isPlayerDriven = false;
            boat.buoyancyStrength = 19.5f;
            boat.engineThrust = 14800f;
            boat.rudderTorque = 3600f;
            boat.Body.mass = profile.massKg;

            if (boatObject.GetComponent<KarachiBoatTestInteraction>() == null)
                Undo.AddComponent<KarachiBoatTestInteraction>(boatObject);

            EditorUtility.SetDirty(boatObject);
            EditorSceneManager.MarkSceneDirty(boatObject.scene);
            EditorSceneManager.SaveScene(boatObject.scene);
            Selection.activeGameObject = boatObject;
            Debug.Log("[KarachiBoatTestSetup] Generated custom-mesh harbour boat with buoyancy, Boat input context and touch/keyboard boarding. It must be placed in coastal water to move.");
        }

        private static VehicleProfileSO FindBoatProfile()
        {
            string[] guids = AssetDatabase.FindAssets("t:VehicleProfileSO", new[] { ProfileFolder });
            foreach (string guid in guids)
            {
                VehicleProfileSO profile = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(AssetDatabase.GUIDToAssetPath(guid));
                if (profile != null && profile.id == VehicleId.HarbourSpeedboat)
                    return profile;
            }
            return null;
        }
    }
}