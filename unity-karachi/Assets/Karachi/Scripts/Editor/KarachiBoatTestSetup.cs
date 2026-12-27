using Karachi.Core;
using Karachi.Gameplay;
using Karachi.GeoOsm;
using Karachi.Vehicles;
using Karachi.WorldStreaming;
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
            Vector3 spawnPosition;
            Quaternion spawnRotation;
            if (player != null && KarachiCoastalData.IsPointInCoastalWater(
                player.transform.position.x, player.transform.position.z, 2f))
            {
                spawnPosition = player.transform.position + player.transform.forward * 7f + Vector3.up * 0.6f;
                spawnRotation = Quaternion.LookRotation(player.transform.forward, Vector3.up);
            }
            else
            {
                // Boat Basin / Karachi Harbour is a known water-mask polygon, not a guessed land spawn.
                spawnPosition = GeoProjection.Wgs84ToUnity(24.82, 66.97, 0.6f);
                spawnRotation = Quaternion.Euler(0f, 90f, 0f);
            }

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

            if (boatObject.GetComponent<KarachiBoatTestInteraction>() == null)
                Undo.AddComponent<KarachiBoatTestInteraction>(boatObject);

            EditorUtility.SetDirty(boatObject);
            EditorSceneManager.MarkSceneDirty(boatObject.scene);
            EditorSceneManager.SaveScene(boatObject.scene);
            Selection.activeGameObject = boatObject;
            Debug.Log("[KarachiBoatTestSetup] Generated custom-mesh harbour boat with buoyancy, Boat input context and touch/keyboard boarding. Spawned in the water mask near the player or at Karachi Harbour (24.82, 66.97).");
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