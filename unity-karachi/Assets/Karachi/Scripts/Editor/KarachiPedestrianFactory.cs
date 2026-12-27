using System.Collections.Generic;
using Karachi.AI;
using Karachi.Core;
using UnityEditor;
using UnityEngine;
using UnityEngine.AI;

namespace Karachi.Editor
{
    /// <summary>Builds original low-poly civilian/vendor pedestrian prefabs and their simple limb animation.</summary>
    public static class KarachiPedestrianFactory
    {
        private const string MeshFolder = "Assets/Karachi/GeneratedMeshes/Pedestrians";
        private const string MaterialFolder = "Assets/Karachi/Materials/Pedestrians";
        private const string PrefabFolder = "Assets/Karachi/Prefabs/Pedestrians";

        private sealed class MeshBuilder
        {
            private readonly List<Vector3> _vertices = new List<Vector3>();
            private readonly List<Vector2> _uv = new List<Vector2>();
            private readonly List<int> _triangles = new List<int>();

            private void Vertex(Vector3 point, Vector2 uv)
            {
                _vertices.Add(point);
                _uv.Add(uv);
            }

            public void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                int start = _vertices.Count;
                Vertex(a, new Vector2(0, 0));
                Vertex(b, new Vector2(1, 0));
                Vertex(c, new Vector2(1, 1));
                Vertex(d, new Vector2(0, 1));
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
                AddQuad(a, b, c, d);
                AddQuad(h0, g, f, e);
                AddQuad(a, e, f, b);
                AddQuad(d, c, g, h0);
                AddQuad(a, d, h0, e);
                AddQuad(b, f, g, c);
            }

            public void AddCylinder(Vector3 start, Vector3 end, float radius, int segments = 10)
            {
                Vector3 axis = end - start;
                if (axis.sqrMagnitude < 0.0001f) return;
                Quaternion rotation = Quaternion.FromToRotation(Vector3.up, axis.normalized);
                Vector3 previousBottom = start + rotation * new Vector3(radius, 0, 0);
                Vector3 previousTop = previousBottom + axis;
                for (int i = 1; i <= segments; i++)
                {
                    float angle = Mathf.PI * 2f * i / segments;
                    Vector3 radial = new Vector3(Mathf.Cos(angle) * radius, 0, Mathf.Sin(angle) * radius);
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
                        Vector3 v00 = SpherePoint(center, radius, p0, a0);
                        Vector3 v01 = SpherePoint(center, radius, p0, a1);
                        Vector3 v11 = SpherePoint(center, radius, p1, a1);
                        Vector3 v10 = SpherePoint(center, radius, p1, a0);
                        AddQuad(v00, v01, v11, v10);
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
                if (_vertices.Count > 65535)
                    mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
                mesh.SetVertices(_vertices);
                mesh.SetUVs(0, _uv);
                mesh.SetTriangles(_triangles, 0);
                mesh.RecalculateNormals();
                mesh.RecalculateBounds();
                return mesh;
            }
        }

        [MenuItem("Tools/Karachi/Stage 3/Generate Original Pedestrian Models")]
        public static void Generate()
        {
            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder(PrefabFolder);

            Material skin = CreateMaterial("M_Pedestrian_Skin", new Color(0.62f, 0.40f, 0.27f));
            Material hair = CreateMaterial("M_Pedestrian_Hair", new Color(0.075f, 0.055f, 0.045f));
            Material trousers = CreateMaterial("M_Pedestrian_Trousers", new Color(0.12f, 0.16f, 0.20f));
            Material shoes = CreateMaterial("M_Pedestrian_Shoes", new Color(0.045f, 0.045f, 0.05f));
            Material faceDetail = CreateMaterial("M_Pedestrian_FaceDetail", new Color(0.055f, 0.045f, 0.04f));

            GameObject civilianA = BuildPedestrian("KarachiPedestrian_Civilian_A",
                new Color(0.12f, 0.36f, 0.48f), skin, hair, trousers, shoes, faceDetail, NpcPersonality.Calm);
            GameObject civilianB = BuildPedestrian("KarachiPedestrian_Civilian_B",
                new Color(0.60f, 0.27f, 0.12f), skin, hair, trousers, shoes, faceDetail, NpcPersonality.Calm);
            GameObject vendor = BuildPedestrian("KarachiPedestrian_Vendor",
                new Color(0.76f, 0.61f, 0.18f), skin, hair,
                CreateMaterial("M_Pedestrian_VendorTrousers", new Color(0.23f, 0.18f, 0.12f)),
                shoes, faceDetail, NpcPersonality.Vendor);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[Karachi Pedestrians] Generated three original low-poly pedestrian prefabs with NavMeshAgent, PedestrianAgent and procedural walk/idle limb animation. Bake a NavMesh before enabling the pool.");
            Selection.activeObject = civilianA != null ? civilianA : vendor;
        }

        private static GameObject BuildPedestrian(
            string name, Color shirtColor, Material skin, Material hair, Material trousers,
            Material shoes, Material faceDetail, NpcPersonality personality)
        {
            var root = new GameObject(name);
            root.layer = LayerMask.NameToLayer("NPC") >= 0 ? LayerMask.NameToLayer("NPC") : 0;

            CreatePart(root.transform, "Torso", BuildBox(new Vector3(0f, 0f, 0f), new Vector3(0.48f, 0.64f, 0.28f)),
                CreateMaterial(name + "_Shirt", shirtColor), new Vector3(0f, 1.18f, 0f));
            CreatePart(root.transform, "Neck", BuildCylinder(Vector3.zero, Vector3.up * 0.12f, 0.075f),
                skin, new Vector3(0f, 1.48f, 0f));
            CreatePart(root.transform, "Head", BuildSphere(Vector3.zero, 0.16f),
                skin, new Vector3(0f, 1.69f, 0f));
            CreatePart(root.transform, "Hair", BuildBox(new Vector3(0f, 0.055f, 0f), new Vector3(0.29f, 0.09f, 0.29f)),
                hair, new Vector3(0f, 1.82f, 0f));
            CreatePart(root.transform, "Nose", BuildBox(new Vector3(0f, 0f, 0.012f), new Vector3(0.035f, 0.055f, 0.045f)),
                skin, new Vector3(0f, 1.68f, 0.16f));
            CreatePart(root.transform, "Eyes", BuildBox(new Vector3(0f, 0f, 0f), new Vector3(0.12f, 0.018f, 0.012f)),
                faceDetail, new Vector3(0f, 1.72f, 0.158f));

            Transform leftArm = CreateLimb(root.transform, "LeftArm", new Vector3(-0.30f, 1.42f, 0f),
                new Vector3(0f, -0.48f, 0f), 0.072f, CreateMaterial(name + "_Sleeves", shirtColor));
            Transform rightArm = CreateLimb(root.transform, "RightArm", new Vector3(0.30f, 1.42f, 0f),
                new Vector3(0f, -0.48f, 0f), 0.072f, CreateMaterial(name + "_Sleeves", shirtColor));
            CreatePart(leftArm, "LeftHand", BuildSphere(Vector3.zero, 0.075f), skin, new Vector3(0f, -0.50f, 0f));
            CreatePart(rightArm, "RightHand", BuildSphere(Vector3.zero, 0.075f), skin, new Vector3(0f, -0.50f, 0f));

            Transform leftLeg = CreateLimb(root.transform, "LeftLeg", new Vector3(-0.13f, 0.86f, 0f),
                new Vector3(0f, -0.66f, 0f), 0.09f, trousers);
            Transform rightLeg = CreateLimb(root.transform, "RightLeg", new Vector3(0.13f, 0.86f, 0f),
                new Vector3(0f, -0.66f, 0f), 0.09f, trousers);
            CreatePart(leftLeg, "LeftShoe", BuildBox(new Vector3(0f, -0.66f, 0.045f), new Vector3(0.20f, 0.12f, 0.30f)),
                shoes, Vector3.zero);
            CreatePart(rightLeg, "RightShoe", BuildBox(new Vector3(0f, -0.66f, 0.045f), new Vector3(0.20f, 0.12f, 0.30f)),
                shoes, Vector3.zero);

            CapsuleCollider capsule = root.AddComponent<CapsuleCollider>();
            capsule.direction = 1;
            capsule.center = new Vector3(0f, 0.90f, 0f);
            capsule.height = 1.82f;
            capsule.radius = 0.25f;

            NavMeshAgent nav = root.AddComponent<NavMeshAgent>();
            nav.radius = 0.25f;
            nav.height = 1.82f;
            nav.baseOffset = 0f;
            nav.speed = 1.45f;
            nav.acceleration = 8f;
            nav.angularSpeed = 360f;
            nav.stoppingDistance = 0.35f;
            nav.obstacleAvoidanceType = ObstacleAvoidanceType.LowQualityObstacleAvoidance;

            PedestrianAgent agent = root.AddComponent<PedestrianAgent>();
            agent.personality = personality;
            PedestrianProceduralAnimation animation = root.AddComponent<PedestrianProceduralAnimation>();
            animation.leftArm = leftArm;
            animation.rightArm = rightArm;
            animation.leftLeg = leftLeg;
            animation.rightLeg = rightLeg;
            animation.torso = root.transform.Find("Torso");

            string prefabPath = PrefabFolder + "/" + name + ".prefab";
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, prefabPath);
            Object.DestroyImmediate(root);
            return prefab;
        }

        private static Transform CreateLimb(Transform parent, string name, Vector3 localPosition,
            Vector3 end, float radius, Material material)
        {
            var pivot = new GameObject(name);
            pivot.transform.SetParent(parent, false);
            pivot.transform.localPosition = localPosition;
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
            builder.AddCylinder(start, end, radius, 10);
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
            string safeParent = parent.root.name;
            string meshName = safeParent + "_" + name;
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