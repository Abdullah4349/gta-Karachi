using System.IO;
using Karachi.Core;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Karachi.Editor
{
    /// <summary>
    /// Stage 1 configuration verifier and generated 1-unit reference street scene.
    /// The scale scene is a disposable calibration fixture, not part of the main game.
    /// </summary>
    [NoAutoStaticsCleanup]
    public static class KarachiStage1FoundationTools
    {
        private const string ScaleScenePath = "Assets/Karachi/Tests/KarachiWorldScaleValidation.unity";

        private static readonly string[] PhysicalLayers =
        {
            "Default", "Water", "Ground", "Buildings", "Vehicles",
            "Traffic", "Police", "Player", "NPC", "Props"
        };

        [MenuItem("Tools/Karachi/Stage 1/Verify Physics and Quality Configuration")]
        public static void VerifyPhysicsAndQuality()
        {
            bool success = true;
            var enabledLayers = new bool[32];

            foreach (string layerName in PhysicalLayers)
            {
                int layer = LayerMask.NameToLayer(layerName);
                if (layer < 0 || layer >= enabledLayers.Length)
                {
                    Debug.LogError("[Karachi Foundation] Missing or invalid physics layer: " + layerName);
                    success = false;
                    continue;
                }
                enabledLayers[layer] = true;
            }

            // Verify the complete matrix, including reserved layers. Only the explicitly
            // listed world-physics layers may generate contacts with one another.
            for (int a = 0; a < enabledLayers.Length; a++)
            {
                for (int b = a; b < enabledLayers.Length; b++)
                {
                    bool expectedIgnore = !(enabledLayers[a] && enabledLayers[b]);
                    bool actualIgnore = Physics.GetIgnoreLayerCollision(a, b);
                    if (actualIgnore != expectedIgnore)
                    {
                        Debug.LogError("[Karachi Foundation] Collision matrix mismatch for layers " +
                            a + " and " + b + ". Expected ignore=" + expectedIgnore +
                            ", actual ignore=" + actualIgnore + ".");
                        success = false;
                    }
                }
            }

            foreach (GraphicsQuality tier in System.Enum.GetValues(typeof(GraphicsQuality)))
            {
                int index = ScalabilityManager.GetUnityQualityIndex(tier);
                if (index < 0 || index >= QualitySettings.names.Length)
                {
                    Debug.LogError("[Karachi Foundation] No Unity quality level is mapped for " + tier + ".");
                    success = false;
                }
                else
                {
                    Debug.Log("[Karachi Foundation] " + tier + " -> Unity quality level '" +
                        QualitySettings.names[index] + "' (index " + index + ").");
                }
            }

            if (success)
                Debug.Log("[Karachi Foundation] Complete physics matrix and four game quality mappings passed configuration verification.");
            else
                Debug.LogError("[Karachi Foundation] One or more configuration checks failed.");
        }

        [MenuItem("Tools/Karachi/Stage 1/Create World Scale Validation Scene")]
        public static void CreateWorldScaleValidationScene()
        {
            bool hasUnsavedScenes = false;
            for (int i = 0; i < SceneManager.sceneCount; i++)
            {
                Scene openScene = SceneManager.GetSceneAt(i);
                if (openScene.IsValid() && openScene.isDirty)
                {
                    hasUnsavedScenes = true;
                    break;
                }
            }

            if (hasUnsavedScenes)
            {
                bool saveScenes = EditorUtility.DisplayDialog(
                    "Save Modified Scenes",
                    "The world-scale fixture opens a new scene and replaces the current scene setup. Save all modified open scenes before continuing?",
                    "Save Scenes",
                    "Cancel");

                if (!saveScenes || !EditorSceneManager.SaveOpenScenes())
                    return;
            }

            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject root = new GameObject("KarachiWorldScaleValidation");

            Directory.CreateDirectory("Assets/Karachi/Tests/Materials");
            Material groundMat = CreateMaterial("Scale Ground", new Color(0.32f, 0.35f, 0.34f));
            Material roadMat = CreateMaterial("Scale Asphalt", new Color(0.12f, 0.14f, 0.15f));
            Material sidewalkMat = CreateMaterial("Scale Sidewalk", new Color(0.55f, 0.54f, 0.49f));
            Material whiteMat = CreateMaterial("Scale Markings", new Color(0.88f, 0.88f, 0.78f));
            Material orangeMat = CreateMaterial("Scale Highlights", new Color(1f, 0.38f, 0.08f));
            Material buildingMat = CreateMaterial("Scale Building", new Color(0.68f, 0.58f, 0.46f));
            Material carMat = CreateMaterial("Scale Car", new Color(0.18f, 0.32f, 0.48f));
            Material busMat = CreateMaterial("Scale Bus", new Color(0.78f, 0.68f, 0.22f));

            GameObject ground = GameObject.CreatePrimitive(PrimitiveType.Plane);
            ground.name = "50m Ground Reference";
            ground.transform.SetParent(root.transform);
            ground.transform.position = new Vector3(0f, -0.12f, 0f);
            ground.transform.localScale = new Vector3(5f, 1f, 5f);
            ApplyMaterial(ground, groundMat);

            CreateCube(root, "7m Two-Lane Street", new Vector3(0f, -0.02f, 0f), new Vector3(7f, 0.12f, 30f), roadMat);
            CreateCube(root, "Centre Lane Marking", new Vector3(0f, 0.05f, 0f), new Vector3(0.10f, 0.015f, 28f), whiteMat);
            CreateCube(root, "Left Sidewalk 2m", new Vector3(-4.8f, 0.08f, 0f), new Vector3(2.6f, 0.22f, 30f), sidewalkMat);
            CreateCube(root, "Right Sidewalk 2m", new Vector3(4.8f, 0.08f, 0f), new Vector3(2.6f, 0.22f, 30f), sidewalkMat);

            CreateCube(root, "One Metre Cube", new Vector3(-7f, 0.5f, -5f), Vector3.one, orangeMat);
            CreateLabel(root, "1 metre x 1 metre x 1 metre", new Vector3(-7f, 1.35f, -5f), 0.22f);

            GameObject person = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            person.name = "1.8m Human Height Reference";
            person.transform.SetParent(root.transform);
            person.transform.position = new Vector3(7.8f, 0.9f, -4f);
            person.transform.localScale = new Vector3(0.45f, 0.9f, 0.45f);
            ApplyMaterial(person, orangeMat);
            CreateLabel(root, "1.8m HUMAN", new Vector3(7.8f, 2.0f, -4f), 0.22f);

            Vector3 doorOrigin = new Vector3(10f, 0f, 0f);
            CreateCube(root, "Door Left Jamb", doorOrigin + new Vector3(-0.575f, 1.05f, 0f),
                new Vector3(0.15f, 2.1f, 0.2f), buildingMat);
            CreateCube(root, "Door Right Jamb", doorOrigin + new Vector3(0.575f, 1.05f, 0f),
                new Vector3(0.15f, 2.1f, 0.2f), buildingMat);
            CreateCube(root, "Door Lintel", doorOrigin + new Vector3(0f, 2.175f, 0f),
                new Vector3(1.3f, 0.15f, 0.2f), buildingMat);
            CreateLabel(root, "1.15m CLEAR WIDTH / 2.1m HEIGHT", doorOrigin + new Vector3(0f, 2.55f, 0f), 0.16f);

            CreateCube(root, "Passenger Car Envelope 4.2 x 1.8 x 1.5m",
                new Vector3(-8f, 0.75f, 5f), new Vector3(4.2f, 1.5f, 1.8f), carMat);
            CreateLabel(root, "CAR 4.2m", new Vector3(-8f, 1.7f, 5f), 0.2f);

            CreateCube(root, "Bus Envelope 9 x 2.7 x 3m",
                new Vector3(-14f, 1.5f, 10f), new Vector3(9f, 3f, 2.7f), busMat);
            CreateLabel(root, "BUS 9m", new Vector3(-14f, 3.25f, 10f), 0.2f);

            CreateCube(root, "Building Height Reference 12m",
                new Vector3(12f, 6f, 10f), new Vector3(8f, 12f, 7f), buildingMat);
            CreateLabel(root, "12m BUILDING ENVELOPE", new Vector3(12f, 12.7f, 10f), 0.22f);

            GameObject physicsFloor = CreateCube(root, "Physics Test Ground Layer",
                new Vector3(-14f, 0f, -12f), new Vector3(8f, 0.4f, 8f), sidewalkMat);
            SetLayerByName(physicsFloor, "Ground");
            GameObject physicsWall = CreateCube(root, "Physics Test Building Layer",
                new Vector3(-9.9f, 1.5f, -12f), new Vector3(0.4f, 3f, 8f), buildingMat);
            SetLayerByName(physicsWall, "Buildings");
            GameObject fallingVehicleBlock = CreateCube(root, "Physics Test Vehicle Layer Rigidbody",
                new Vector3(-14f, 6f, -12f), new Vector3(1.8f, 1f, 1.2f), carMat);
            SetLayerByName(fallingVehicleBlock, "Vehicles");
            Rigidbody fallingBody = fallingVehicleBlock.AddComponent<Rigidbody>();
            fallingBody.mass = 1200f;
            fallingBody.interpolation = RigidbodyInterpolation.Interpolate;
            CreateLabel(root, "DROP TEST: VEHICLES -> GROUND / BUILDINGS COLLISION",
                new Vector3(-14f, 8f, -12f), 0.16f);

            GameObject directional = new GameObject("Scale Test Directional Light");
            directional.transform.SetParent(root.transform);
            directional.transform.rotation = Quaternion.Euler(50f, -30f, 0f);
            Light light = directional.AddComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = 1.1f;

            GameObject cameraObject = new GameObject("Scale Test Camera");
            cameraObject.transform.SetParent(root.transform);
            cameraObject.transform.position = new Vector3(26f, 22f, -30f);
            cameraObject.transform.LookAt(new Vector3(0f, 1f, 4f));
            Camera camera = cameraObject.AddComponent<Camera>();
            camera.tag = "MainCamera";
            camera.fieldOfView = 55f;
            camera.farClipPlane = 250f;
            cameraObject.AddComponent<AudioListener>();

            Directory.CreateDirectory("Assets/Karachi/Tests");
            AssetDatabase.Refresh();
            AssetDatabase.SaveAssets();
            EditorSceneManager.SetActiveScene(scene);
            if (EditorSceneManager.SaveScene(scene, ScaleScenePath))
            {
                AssetDatabase.Refresh();
                Selection.activeGameObject = root;
                Debug.Log("[Karachi Foundation] Generated world-scale validation scene: " + ScaleScenePath);
            }
            else
            {
                Debug.LogError("[Karachi Foundation] Could not save scale validation scene to " + ScaleScenePath);
            }
        }

        private static void SetLayerByName(GameObject target, string layerName)
        {
            int layer = LayerMask.NameToLayer(layerName);
            if (target == null || layer < 0)
            {
                Debug.LogError("[Karachi Foundation] Required layer not found: " + layerName);
                return;
            }
            target.layer = layer;
        }

        private static GameObject CreateCube(
            GameObject parent, string name, Vector3 position, Vector3 size, Material material)
        {
            GameObject cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name = name;
            cube.transform.SetParent(parent.transform);
            cube.transform.position = position;
            cube.transform.localScale = size;
            ApplyMaterial(cube, material);
            return cube;
        }

        private static void CreateLabel(GameObject parent, string label, Vector3 position, float characterSize)
        {
            GameObject go = new GameObject(label + " Label");
            go.transform.SetParent(parent.transform);
            go.transform.position = position;

            TextMesh text = go.AddComponent<TextMesh>();
            text.text = label;
            text.characterSize = characterSize;
            text.fontSize = 48;
            text.anchor = TextAnchor.MiddleCenter;
            text.alignment = TextAlignment.Center;
            text.color = Color.white;
        }

        private static Material CreateMaterial(string name, Color color)
        {
            string path = "Assets/Karachi/Tests/Materials/" + name.Replace(" ", string.Empty) + ".mat";
            Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (material == null)
            {
                Shader shader = Shader.Find("Universal Render Pipeline/Lit");
                if (shader == null) shader = Shader.Find("Standard");
                material = new Material(shader) { name = name };
                AssetDatabase.CreateAsset(material, path);
            }

            material.color = color;
            EditorUtility.SetDirty(material);
            return material;
        }

        private static void ApplyMaterial(GameObject go, Material material)
        {
            Renderer renderer = go.GetComponent<Renderer>();
            if (renderer != null) renderer.sharedMaterial = material;
        }
    }
}
