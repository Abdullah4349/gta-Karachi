using System.Collections.Generic;
using Karachi.Gameplay;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Generates and attaches the original low-poly player avatar without primitive meshes.</summary>
    public static class KarachiPlayerAvatarFactory
    {
        private const string MeshFolder = "Assets/Karachi/GeneratedMeshes/Characters";
        private const string MaterialFolder = "Assets/Karachi/Materials/Characters";
        private const string PrefabFolder = "Assets/Karachi/Prefabs/Characters";
        private const string PrefabPath = PrefabFolder + "/KarachiPlayer_Avatar.prefab";

        private sealed class MeshBuilder
        {
            private readonly List<Vector3> _vertices = new List<Vector3>();
            private readonly List<Vector2> _uv = new List<Vector2>();
            private readonly List<int> _triangles = new List<int>();

            public void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                int start = _vertices.Count;
                _vertices.Add(a); _vertices.Add(b); _vertices.Add(c); _vertices.Add(d);
                _uv.Add(new Vector2(0, 0)); _uv.Add(new Vector2(1, 0));
                _uv.Add(new Vector2(1, 1)); _uv.Add(new Vector2(0, 1));
                _triangles.Add(start); _triangles.Add(start + 1); _triangles.Add(start + 2);
                _triangles.Add(start); _triangles.Add(start + 2); _triangles.Add(start + 3);
            }

            public void AddBox(Vector3 center, Vector3 size)
            {
                Vector3 h = size * 0.5f;
                Vector3 a = center + new Vector3(-h.x, -h.y, -h.z);
                Vector3 b = center + new Vector3(h.x, -h.y, -h.z);
                Vector3 c = center + new Vector3(h.x, -h.y, h.z);
                Vector3 d = center + new Vector3(-h.x, -h.y, h.z);
                Vector3 e = center + new Vector3(-h.x, h.y, -h.z);
                Vector3 f = center + new Vector3(h.x, h.y, -h.z);
                Vector3 g = center + new Vector3(h.x, h.y, h.z);
                Vector3 h0 = center + new Vector3(-h.x, h.y, h.z);
                AddQuad(a, b, c, d); AddQuad(h0, g, f, e);
                AddQuad(a, e, f, b); AddQuad(d, c, g, h0);
                AddQuad(a, d, h0, e); AddQuad(b, f, g, c);
            }

            public void AddCylinder(Vector3 start, Vector3 end, float radius, int segments = 10)
            {
                Vector3 axis = end - start;
                if (axis.sqrMagnitude < 0.0001f) return;
                Quaternion rotation = Quaternion.FromToRotation(Vector3.up, axis.normalized);
                Vector3 previousBottom = start + rotation * new Vector3(radius, 0f, 0f);
                Vector3 previousTop = previousBottom + axis;
                for (int i = 1; i <= segments; i++)
                {
                    float angle = Mathf.PI * 2f * i / segments;
                    Vector3 radial = new Vector3(Mathf.Cos(angle) * radius, 0f, Mathf.Sin(angle) * radius);
                    Vector3 nextBottom = start + rotation * radial;
                    Vector3 nextTop = nextBottom + axis;
                    AddQuad(previousBottom, nextBottom, nextTop, previousTop);
                    previousBottom = nextBottom;
                    previousTop = nextTop;
                }
            }

            public void AddSphere(Vector3 center, float radius, int segments = 14, int rings = 8)
            {
                for (int ring = 0; ring < rings; ring++)
                {
                    float p0 = Mathf.PI * ring / rings;
                    float p1 = Mathf.PI * (ring + 1) / rings;
                    for (int segment = 0; segment < segments; segment++)
                    {
                        float a0 = Mathf.PI * 2f * segment / segments;
                        float a1 = Mathf.PI * 2f * (segment + 1) / segments;
                        AddQuad(
                            SpherePoint(center, radius, p0, a0),
                            SpherePoint(center, radius, p0, a1),
                            SpherePoint(center, radius, p1, a1),
                            SpherePoint(center, radius, p1, a0));
                    }
                }
            }

            private static Vector3 SpherePoint(Vector3 center, float radius, float polar, float azimuth)
            {
                float sin = Mathf.Sin(polar);
                return center + new Vector3(
                    radius * sin * Mathf.Cos(azimuth),
                    radius * Mathf.Cos(polar),
                    radius * sin * Mathf.Sin(azimuth));
            }

            public Mesh Build(string name)
            {
                var mesh = new Mesh { name = name };
                mesh.SetVertices(_vertices);
                mesh.SetUVs(0, _uv);
                mesh.SetTriangles(_triangles, 0);
                mesh.RecalculateNormals();
                mesh.RecalculateBounds();
                return mesh;
            }
        }

        [MenuItem("Tools/Karachi/Stage 3/Generate and Attach Player Avatar")]
        public static void GenerateAndAttach()
        {
            if (!EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                return;

            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder(PrefabFolder);

            Material skin = CreateMaterial("M_PlayerAvatar_Skin", new Color(0.57f, 0.37f, 0.25f));
            Material hair = CreateMaterial("M_PlayerAvatar_Hair", new Color(0.055f, 0.045f, 0.04f));
            Material shirt = CreateMaterial("M_PlayerAvatar_Shirt", new Color(0.10f, 0.31f, 0.43f));
            Material trousers = CreateMaterial("M_PlayerAvatar_Trousers", new Color(0.12f, 0.15f, 0.19f));
            Material shoes = CreateMaterial("M_PlayerAvatar_Shoes", new Color(0.035f, 0.04f, 0.045f));
            Material faceDetail = CreateMaterial("M_PlayerAvatar_FaceDetail", new Color(0.035f, 0.028f, 0.025f));

            var root = new GameObject("KarachiPlayerAvatar");
            CreatePart(root.transform, "Torso", BuildBox(Vector3.zero, new Vector3(0.48f, 0.64f, 0.28f)),
                shirt, new Vector3(0f, 1.18f, 0f));
            CreatePart(root.transform, "Neck", BuildCylinder(Vector3.zero, Vector3.up * 0.12f, 0.075f),
                skin, new Vector3(0f, 1.48f, 0f));
            CreatePart(root.transform, "Head", BuildSphere(Vector3.zero, 0.16f),
                skin, new Vector3(0f, 1.69f, 0f));
            CreatePart(root.transform, "Hair", BuildBox(new Vector3(0f, 0.055f, 0f), new Vector3(0.29f, 0.09f, 0.29f)),
                hair, new Vector3(0f, 1.82f, 0f));
            CreatePart(root.transform, "Eyes", BuildBox(Vector3.zero, new Vector3(0.12f, 0.018f, 0.012f)),
                faceDetail, new Vector3(0f, 1.72f, 0.158f));
            CreatePart(root.transform, "Nose", BuildBox(Vector3.zero, new Vector3(0.035f, 0.055f, 0.045f)),
                skin, new Vector3(0f, 1.68f, 0.16f));

            Transform leftArm = CreateLimb(root.transform, "LeftArm", new Vector3(-0.30f, 1.42f, 0f),
                new Vector3(0f, -0.48f, 0f), 0.072f, shirt);
            Transform rightArm = CreateLimb(root.transform, "RightArm", new Vector3(0.30f, 1.42f, 0f),
                new Vector3(0f, -0.48f, 0f), 0.072f, shirt);
            CreatePart(leftArm, "LeftHand", BuildSphere(Vector3.zero, 0.075f), skin, new Vector3(0f, -0.50f, 0f));
            CreatePart(rightArm, "RightHand", BuildSphere(Vector3.zero, 0.075f), skin, new Vector3(0f, -0.50f, 0f));

            Transform leftLeg = CreateLimb(root.transform, "LeftLeg", new Vector3(-0.13f, 0.86f, 0f),
                new Vector3(0f, -0.69f, 0f), 0.09f, trousers);
            Transform rightLeg = CreateLimb(root.transform, "RightLeg", new Vector3(0.13f, 0.86f, 0f),
                new Vector3(0f, -0.69f, 0f), 0.09f, trousers);
            CreatePart(leftLeg, "LeftShoe", BuildBox(new Vector3(0f, -0.68f, 0.05f), new Vector3(0.20f, 0.12f, 0.30f)),
                shoes, Vector3.zero);
            CreatePart(rightLeg, "RightShoe", BuildBox(new Vector3(0f, -0.68f, 0.05f), new Vector3(0.20f, 0.12f, 0.30f)),
                shoes, Vector3.zero);

            KarachiPlayerAvatarAnimation animation = root.AddComponent<KarachiPlayerAvatarAnimation>();
            animation.leftArm = leftArm;
            animation.rightArm = rightArm;
            animation.leftLeg = leftLeg;
            animation.rightLeg = rightLeg;
            animation.torso = root.transform.Find("Torso");

            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            Object.DestroyImmediate(root);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();

            PlayerController player = Object.FindAnyObjectByType<PlayerController>();
            if (player == null)
            {
                Debug.LogWarning("[Karachi Player Avatar] Prefab generated, but no PlayerController exists in the open scene. Attach it after opening Karachi_Main.");
                Selection.activeObject = prefab;
                return;
            }

            Transform existing = player.transform.Find("KarachiPlayerAvatar");
            if (existing != null)
                Undo.DestroyObjectImmediate(existing.gameObject);

            GameObject instance = PrefabUtility.InstantiatePrefab(prefab, player.gameObject.scene) as GameObject;
            if (instance == null)
            {
                Debug.LogError("[Karachi Player Avatar] Could not instantiate the generated avatar prefab.");
                return;
            }
            Undo.RegisterCreatedObjectUndo(instance, "Attach Karachi Player Avatar");
            instance.transform.SetParent(player.transform, false);
            instance.transform.localPosition = Vector3.zero;
            instance.transform.localRotation = Quaternion.identity;
            instance.transform.localScale = Vector3.one;

            KarachiPlayerAvatarAnimation avatarAnimation = instance.GetComponent<KarachiPlayerAvatarAnimation>();
            if (avatarAnimation != null)
                avatarAnimation.characterController = player.GetComponent<CharacterController>();

            EditorSceneManager.MarkSceneDirty(player.gameObject.scene);
            EditorSceneManager.SaveScene(player.gameObject.scene);
            Selection.activeGameObject = instance;
            Debug.Log("[Karachi Player Avatar] Original low-poly avatar prefab generated and attached to the PlayerController.");
        }

        private static Transform CreateLimb(Transform parent, string name, Vector3 position,
            Vector3 end, float radius, Material material)
        {
            var pivot = new GameObject(name);
            pivot.transform.SetParent(parent, false);
            pivot.transform.localPosition = position;
            CreatePart(pivot.transform, name + "Mesh", BuildCylinder(Vector3.zero, end, radius),
                material, Vector3.zero);
            return pivot.transform;
        }

        private static MeshBuilder BuildBox(Vector3 center, Vector3 size)
        {
            var builder = new MeshBuilder();
            builder.AddBox(center, size);
            return builder;
        }

        private static MeshBuilder BuildCylinder(Vector3 start, Vector3 end, float radius)
        {
            var builder = new MeshBuilder();
            builder.AddCylinder(start, end, radius);
            return builder;
        }

        private static MeshBuilder BuildSphere(Vector3 center, float radius)
        {
            var builder = new MeshBuilder();
            builder.AddSphere(center, radius);
            return builder;
        }

        private static void CreatePart(Transform parent, string name, MeshBuilder builder,
            Material material, Vector3 localPosition)
        {
            string meshName = "KarachiPlayerAvatar_" + parent.root.name + "_" + name;
            Mesh mesh = builder.Build(meshName);
            string meshPath = MeshFolder + "/" + meshName + ".asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(meshPath) != null)
                AssetDatabase.DeleteAsset(meshPath);
            AssetDatabase.CreateAsset(mesh, meshPath);

            var child = new GameObject(name, typeof(MeshFilter), typeof(MeshRenderer));
            child.transform.SetParent(parent, false);
            child.transform.localPosition = localPosition;
            child.GetComponent<MeshFilter>().sharedMesh = mesh;
            child.GetComponent<MeshRenderer>().sharedMaterial = material;
        }

        private static Material CreateMaterial(string name, Color color)
        {
            string path = MaterialFolder + "/" + name + ".mat";
            Material existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null)
            {
                existing.color = color;
                EditorUtility.SetDirty(existing);
                return existing;
            }
            Shader shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) shader = Shader.Find("Standard");
            if (shader == null) throw new System.InvalidOperationException("No supported avatar material shader exists.");
            var material = new Material(shader) { name = name, color = color };
            material.SetFloat("_Smoothness", 0.18f);
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        private static void EnsureFolder(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            string parent = System.IO.Path.GetDirectoryName(path).Replace("\\", "/");
            string name = System.IO.Path.GetFileName(path);
            if (!AssetDatabase.IsValidFolder(parent)) EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, name);
        }
    }
}