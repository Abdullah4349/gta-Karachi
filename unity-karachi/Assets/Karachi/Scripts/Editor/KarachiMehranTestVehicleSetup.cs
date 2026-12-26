using Karachi.Gameplay;
using Karachi.Vehicles;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Builds a scene-based Mehran test vehicle from the existing VehicleProfileSO.
    /// This is an editor utility: it creates the body, WheelColliders, wheel visuals,
    /// input adapter, and temporary enter/exit interaction without replacing gameplay systems.
    /// </summary>
    public static class KarachiMehranTestVehicleSetup
    {
        private const string VehicleName = "Mehran_Test";
        private const string VehicleAssetsFolder = "Assets/Karachi/ScriptableObjects/Vehicles";
        private const string MaterialFolder = "Assets/Karachi/Generated/VehicleTest";

        [MenuItem("Tools/Karachi/3. Create Mehran Test Vehicle")]
        public static void CreateMehranTestVehicle()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog(
                    "Stop Play Mode",
                    "Stop Play Mode before creating the test vehicle.",
                    "OK");
                return;
            }

            VehicleProfileSO profile = FindMehranProfile();
            if (profile == null)
            {
                EditorUtility.DisplayDialog(
                    "Mehran Profile Not Found",
                    "No VehicleProfileSO with VehicleId.Mehran was found in " + VehicleAssetsFolder +
                    ". Run Tools > Karachi > 2. Generate Default ScriptableObject Assets first.",
                    "OK");
                return;
            }

            if (profile.wheels == null || profile.wheels.Length != 4)
            {
                EditorUtility.DisplayDialog(
                    "Invalid Mehran Wheel Setup",
                    "The Mehran profile must contain four wheel specifications (FL, FR, RL, RR).",
                    "OK");
                return;
            }

            PlayerController player = Object.FindFirstObjectByType<PlayerController>();
            if (player == null)
            {
                EditorUtility.DisplayDialog(
                    "Player Not Found",
                    "A PlayerController must exist in the open scene. Open Karachi_Main and try again.",
                    "OK");
                return;
            }

            GameObject existing = GameObject.Find(VehicleName);
            if (existing != null)
            {
                bool replace = EditorUtility.DisplayDialog(
                    "Replace Existing Test Vehicle?",
                    "A GameObject named " + VehicleName + " already exists. Replace it?",
                    "Replace",
                    "Cancel");

                if (!replace)
                {
                    return;
                }

                Undo.DestroyObjectImmediate(existing);
            }

            Material paintMaterial;
            Material glassMaterial;
            Material tireMaterial;
            Material rimMaterial;
            Material bumperMaterial;
            Material headlightMaterial;
            Material tailLightMaterial;

            try
            {
                paintMaterial = GetOrCreateMaterial("Mehran_Test_Paint", profile.defaultColor);
                glassMaterial = GetOrCreateMaterial("Mehran_Test_Glass", new Color(0.075f, 0.12f, 0.16f));
                tireMaterial = GetOrCreateMaterial("Mehran_Test_Tire", new Color(0.025f, 0.027f, 0.03f));
                rimMaterial = GetOrCreateMaterial("Mehran_Test_Rim", new Color(0.48f, 0.50f, 0.53f));
                bumperMaterial = GetOrCreateMaterial("Mehran_Test_Bumper", new Color(0.10f, 0.11f, 0.12f));
                headlightMaterial = GetOrCreateMaterial("Mehran_Test_Headlights", new Color(0.96f, 0.88f, 0.66f));
                tailLightMaterial = GetOrCreateMaterial("Mehran_Test_TailLights", new Color(0.72f, 0.035f, 0.025f));
            }
            catch (System.Exception exception)
            {
                Debug.LogException(exception);
                EditorUtility.DisplayDialog(
                    "Vehicle Materials Could Not Be Created",
                    "Unity could not create the test materials. Check the Console for details.",
                    "OK");
                return;
            }

            Vector3 forward = player.transform.forward;
            forward.y = 0f;
            if (forward.sqrMagnitude < 0.001f)
            {
                forward = Vector3.forward;
            }
            forward.Normalize();

            Vector3 spawnPosition = player.transform.position + forward * 3.5f;
            spawnPosition.y = player.transform.position.y;
            Quaternion spawnRotation = Quaternion.LookRotation(forward, Vector3.up);

            var root = new GameObject(VehicleName);
            root.transform.SetPositionAndRotation(spawnPosition, spawnRotation);
            root.transform.localScale = Vector3.one;

            var bodyCollider = root.AddComponent<BoxCollider>();
            bodyCollider.center = new Vector3(0f, profile.chassisOffsetY, 0f);
            bodyCollider.size = profile.chassisHalfExtents * 2f;

            var body = root.AddComponent<Rigidbody>();
            body.mass = profile.massKg;
            body.centerOfMass = new Vector3(0f, profile.centerOfMassY, 0f);
            body.linearDamping = profile.linearDamping;
            body.angularDamping = profile.angularDamping;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;

            // Main chassis and simple low-poly hatchback body.
            CreateCubeVisual(
                root.transform,
                "ChassisVisual",
                new Vector3(0f, profile.chassisOffsetY, 0f),
                profile.chassisHalfExtents * 2f,
                paintMaterial);

            float bodyTop = profile.chassisOffsetY + profile.chassisHalfExtents.y;
            float cabinHeight = Mathf.Clamp(profile.height - bodyTop - 0.04f, 0.28f, 0.40f);
            float cabinWidth = profile.width * 0.78f;
            float cabinLength = Mathf.Min(1.68f, profile.length * 0.50f);
            float cabinY = profile.height - cabinHeight * 0.5f - 0.02f;

            CreateCubeVisual(
                root.transform,
                "CabinGlass",
                new Vector3(0f, cabinY, -0.06f),
                new Vector3(cabinWidth, cabinHeight, cabinLength),
                glassMaterial);

            CreateCubeVisual(
                root.transform,
                "CabinRoof",
                new Vector3(0f, profile.height - 0.04f, -0.06f),
                new Vector3(cabinWidth * 1.02f, 0.08f, cabinLength * 1.02f),
                paintMaterial);

            float frontZ = profile.chassisHalfExtents.z + 0.07f;
            float rearZ = -profile.chassisHalfExtents.z - 0.07f;
            float bumperY = Mathf.Max(0.22f, profile.chassisOffsetY - 0.27f);

            CreateCubeVisual(
                root.transform,
                "FrontBumper",
                new Vector3(0f, bumperY, frontZ),
                new Vector3(profile.width * 0.94f, 0.12f, 0.12f),
                bumperMaterial);

            CreateCubeVisual(
                root.transform,
                "RearBumper",
                new Vector3(0f, bumperY, rearZ),
                new Vector3(profile.width * 0.94f, 0.12f, 0.12f),
                bumperMaterial);

            float lampX = profile.width * 0.31f;
            float lampY = profile.chassisOffsetY + 0.08f;

            CreateCubeVisual(
                root.transform,
                "Headlight_Left",
                new Vector3(-lampX, lampY, frontZ - 0.04f),
                new Vector3(0.22f, 0.13f, 0.055f),
                headlightMaterial);

            CreateCubeVisual(
                root.transform,
                "Headlight_Right",
                new Vector3(lampX, lampY, frontZ - 0.04f),
                new Vector3(0.22f, 0.13f, 0.055f),
                headlightMaterial);

            CreateCubeVisual(
                root.transform,
                "TailLight_Left",
                new Vector3(-lampX, lampY, rearZ + 0.04f),
                new Vector3(0.18f, 0.15f, 0.055f),
                tailLightMaterial);

            CreateCubeVisual(
                root.transform,
                "TailLight_Right",
                new Vector3(lampX, lampY, rearZ + 0.04f),
                new Vector3(0.18f, 0.15f, 0.055f),
                tailLightMaterial);

            var wheelColliders = new WheelCollider[profile.wheels.Length];
            var wheelVisuals = new Transform[profile.wheels.Length];

            // The profile order is FL, FR, RL, RR and must match the controller's anti-roll pairs.
            for (int i = 0; i < profile.wheels.Length; i++)
            {
                WheelMountSpec wheelSpec = profile.wheels[i];

                var wheelColliderObject = new GameObject("WheelCollider_" + wheelSpec.id);
                wheelColliderObject.transform.SetParent(root.transform, false);
                wheelColliderObject.transform.localPosition = wheelSpec.localPosition;
                wheelColliderObject.transform.localRotation = Quaternion.identity;

                var wheelCollider = wheelColliderObject.AddComponent<WheelCollider>();
                wheelCollider.radius = wheelSpec.radius;
                wheelCollider.suspensionDistance = wheelSpec.suspensionDistance;
                wheelCollider.mass = Mathf.Clamp(profile.massKg * 0.03f, 12f, 35f);
                wheelCollider.wheelDampingRate = 0.25f;
                wheelCollider.forceAppPointDistance = 0.10f;

                JointSpring spring = wheelCollider.suspensionSpring;
                spring.spring = profile.suspensionStiffness * profile.massKg * 0.45f;
                float dampingSetting = (profile.suspensionCompression + profile.suspensionRelaxation) * 0.5f;
                spring.damper = dampingSetting * profile.massKg * 0.75f;
                spring.targetPosition = 0.5f;
                wheelCollider.suspensionSpring = spring;

                wheelColliders[i] = wheelCollider;

                // The controller moves this pivot using WheelCollider.GetWorldPose.
                var wheelVisual = new GameObject("WheelVisual_" + wheelSpec.id);
                wheelVisual.transform.SetParent(root.transform, false);
                wheelVisual.transform.localPosition = wheelSpec.localPosition;
                wheelVisual.transform.localRotation = Quaternion.identity;
                wheelVisuals[i] = wheelVisual.transform;

                CreateVisualCylinder(
                    wheelVisual.transform,
                    "Tire",
                    Vector3.zero,
                    Quaternion.Euler(0f, 0f, 90f),
                    new Vector3(wheelSpec.radius * 2f, 0.11f, wheelSpec.radius * 2f),
                    tireMaterial);

                CreateVisualCylinder(
                    wheelVisual.transform,
                    "OuterRim",
                    new Vector3(0.075f, 0f, 0f),
                    Quaternion.Euler(0f, 0f, 90f),
                    new Vector3(wheelSpec.radius * 1.10f, 0.035f, wheelSpec.radius * 1.10f),
                    rimMaterial);

                CreateVisualCylinder(
                    wheelVisual.transform,
                    "InnerRim",
                    new Vector3(-0.075f, 0f, 0f),
                    Quaternion.Euler(0f, 0f, 90f),
                    new Vector3(wheelSpec.radius * 1.10f, 0.035f, wheelSpec.radius * 1.10f),
                    rimMaterial);
            }

            var inputAdapter = root.AddComponent<VehicleInputAdapter>();
            var controller = root.AddComponent<KarachiVehicleController>();
            controller.profile = profile;
            controller.wheelColliders = wheelColliders;
            controller.wheelVisuals = wheelVisuals;
            controller.inputAdapter = inputAdapter;
            controller.skyController = Object.FindFirstObjectByType<KarachiSkyController>();
            controller.isPlayerDriven = false;

            root.AddComponent<KarachiVehicleTestInteraction>();

            Undo.RegisterCreatedObjectUndo(root, "Create Mehran Test Vehicle");
            EditorSceneManager.MarkSceneDirty(root.scene);
            AssetDatabase.SaveAssets();

            Selection.activeGameObject = root;
            if (SceneView.lastActiveSceneView != null)
            {
                SceneView.lastActiveSceneView.FrameSelected();
            }

            Debug.Log(
                "[KarachiSetup] Created Mehran_Test using " + profile.displayName +
                ". Press E near the car to enter and E again to exit.");
        }

        [MenuItem("Tools/Karachi/4. Remove Mehran Test Vehicle")]
        public static void RemoveMehranTestVehicle()
        {
            GameObject existing = GameObject.Find(VehicleName);
            if (existing == null)
            {
                return;
            }

            var scene = existing.scene;
            Undo.DestroyObjectImmediate(existing);
            EditorSceneManager.MarkSceneDirty(scene);
            Debug.Log("[KarachiSetup] Removed Mehran_Test.");
        }

        [MenuItem("Tools/Karachi/4. Remove Mehran Test Vehicle", true)]
        private static bool ValidateRemoveMehranTestVehicle()
        {
            return GameObject.Find(VehicleName) != null && !EditorApplication.isPlayingOrWillChangePlaymode;
        }

        private static VehicleProfileSO FindMehranProfile()
        {
            string[] guids = AssetDatabase.FindAssets("t:VehicleProfileSO", new[] { VehicleAssetsFolder });

            foreach (string guid in guids)
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var profile = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(path);

                if (profile != null && profile.id == Karachi.Core.VehicleId.Mehran)
                {
                    return profile;
                }
            }

            return null;
        }

        private static Material GetOrCreateMaterial(string materialName, Color color)
        {
            EnsureFolder("Assets/Karachi/Generated");
            EnsureFolder(MaterialFolder);

            string path = MaterialFolder + "/" + materialName + ".mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);

            if (material == null)
            {
                Shader shader = Shader.Find("Universal Render Pipeline/Lit");
                if (shader == null)
                {
                    shader = Shader.Find("Standard");
                }

                if (shader == null)
                {
                    throw new System.InvalidOperationException("No compatible Unity material shader was found.");
                }

                material = new Material(shader);
                material.name = materialName;
                material.color = color;
                AssetDatabase.CreateAsset(material, path);
            }
            else
            {
                material.color = color;
                EditorUtility.SetDirty(material);
            }

            return material;
        }

        private static void EnsureFolder(string folderPath)
        {
            if (AssetDatabase.IsValidFolder(folderPath))
            {
                return;
            }

            int separator = folderPath.LastIndexOf('/');
            if (separator <= 0)
            {
                return;
            }

            string parent = folderPath.Substring(0, separator);
            string folderName = folderPath.Substring(separator + 1);

            EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, folderName);
        }

        private static GameObject CreateCubeVisual(
            Transform parent,
            string objectName,
            Vector3 localPosition,
            Vector3 localScale,
            Material material)
        {
            var visual = GameObject.CreatePrimitive(PrimitiveType.Cube);
            visual.name = objectName;
            visual.transform.SetParent(parent, false);
            visual.transform.localPosition = localPosition;
            visual.transform.localRotation = Quaternion.identity;
            visual.transform.localScale = localScale;
            visual.GetComponent<Renderer>().sharedMaterial = material;

            Collider visualCollider = visual.GetComponent<Collider>();
            if (visualCollider != null)
            {
                Object.DestroyImmediate(visualCollider);
            }

            return visual;
        }

        private static GameObject CreateVisualCylinder(
            Transform parent,
            string objectName,
            Vector3 localPosition,
            Quaternion localRotation,
            Vector3 localScale,
            Material material)
        {
            var visual = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            visual.name = objectName;
            visual.transform.SetParent(parent, false);
            visual.transform.localPosition = localPosition;
            visual.transform.localRotation = localRotation;
            visual.transform.localScale = localScale;
            visual.GetComponent<Renderer>().sharedMaterial = material;

            Collider visualCollider = visual.GetComponent<Collider>();
            if (visualCollider != null)
            {
                Object.DestroyImmediate(visualCollider);
            }

            return visual;
        }
    }
}
