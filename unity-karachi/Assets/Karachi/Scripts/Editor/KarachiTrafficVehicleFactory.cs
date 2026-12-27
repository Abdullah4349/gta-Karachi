using System.Collections.Generic;
using Karachi.AI;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Creates original low-poly ambient traffic vehicles in metre-sized local space.</summary>
    public static class KarachiTrafficVehicleFactory
    {
        private const string MeshFolder = "Assets/Karachi/GeneratedMeshes/Traffic";
        private const string MaterialFolder = "Assets/Karachi/Materials/Traffic";
        private const string PrefabFolder = "Assets/Karachi/Prefabs/Traffic";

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

            public void AddCylinder(Vector3 start, Vector3 end, float radius, int segments = 12)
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

            public void AddBeam(Vector3 start, Vector3 end, float radius)
                => AddCylinder(start, end, radius, 8);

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

        [MenuItem("Tools/Karachi/Stage 3/Generate Original Traffic Vehicles")]
        public static void Generate()
        {
            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder(PrefabFolder);

            Material sedanPaint = CreateMaterial("M_Traffic_SedanPaint", new Color(0.72f, 0.70f, 0.62f), 0.18f);
            Material busPaint = CreateMaterial("M_Traffic_MicrobusPaint", new Color(0.10f, 0.34f, 0.48f), 0.12f);
            Material rickshawPaint = CreateMaterial("M_Traffic_RickshawPaint", new Color(0.12f, 0.47f, 0.30f), 0.08f);
            Material bikePaint = CreateMaterial("M_Traffic_MotorcyclePaint", new Color(0.68f, 0.12f, 0.08f), 0.18f);
            Material glass = CreateMaterial("M_Traffic_Glass", new Color(0.045f, 0.095f, 0.13f), 0.35f);
            Material rubber = CreateMaterial("M_Traffic_Rubber", new Color(0.025f, 0.027f, 0.03f), 0f);
            Material chrome = CreateMaterial("M_Traffic_Chrome", new Color(0.48f, 0.50f, 0.52f), 0.78f);
            Material lamp = CreateMaterial("M_Traffic_Lamp", new Color(0.98f, 0.83f, 0.54f), 0f);
            Material tail = CreateMaterial("M_Traffic_TailLamp", new Color(0.62f, 0.035f, 0.025f), 0f);

            BuildSedan(sedanPaint, glass, rubber, chrome, lamp, tail);
            BuildMicrobus(busPaint, glass, rubber, chrome, lamp, tail);
            BuildRickshaw(rickshawPaint, glass, rubber, chrome, lamp, tail);
            BuildMotorcycle(bikePaint, rubber, chrome, lamp);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[Karachi Traffic] Generated four original ambient vehicle prefabs. Models use metre-sized dimensions; verify the world-scale comparison before enabling them in the traffic pool.");
        }

        private static void BuildSedan(Material paint, Material glass, Material rubber,
            Material chrome, Material lamp, Material tail)
        {
            var root = NewRoot("KarachiTraffic_CompactSedan", 1180f, new Vector3(0f, 0.68f, 0f),
                new Vector3(1.82f, 1.42f, 4.35f));
            var body = new MeshBuilder();
            body.AddBox(new Vector3(0f, 0.56f, 0f), new Vector3(1.78f, 0.62f, 4.15f));
            body.AddBox(new Vector3(0f, 0.91f, 1.22f), new Vector3(1.70f, 0.18f, 1.45f));
            body.AddBox(new Vector3(0f, 0.90f, -1.48f), new Vector3(1.70f, 0.18f, 1.05f));
            SavePart(root, "BodyShell", body, paint, "Traffic_Sedan_Body");

            var cabin = new MeshBuilder();
            cabin.AddBox(new Vector3(0f, 1.18f, -0.12f), new Vector3(1.46f, 0.76f, 2.10f));
            SavePart(root, "CabinGlass", cabin, glass, "Traffic_Sedan_CabinGlass");

            var trim = new MeshBuilder();
            trim.AddBox(new Vector3(0f, 0.30f, 2.10f), new Vector3(1.80f, 0.18f, 0.16f));
            trim.AddBox(new Vector3(0f, 0.30f, -2.10f), new Vector3(1.80f, 0.18f, 0.16f));
            trim.AddBox(new Vector3(0f, 0.52f, 2.17f), new Vector3(0.78f, 0.12f, 0.025f));
            SavePart(root, "BumpersAndGrille", trim, chrome, "Traffic_Sedan_Trim");

            var lights = new MeshBuilder();
            lights.AddBox(new Vector3(-0.60f, 0.78f, 2.10f), new Vector3(0.34f, 0.18f, 0.08f));
            lights.AddBox(new Vector3(0.60f, 0.78f, 2.10f), new Vector3(0.34f, 0.18f, 0.08f));
            SavePart(root, "Headlights", lights, lamp, "Traffic_Sedan_Headlights");
            var rear = new MeshBuilder();
            rear.AddBox(new Vector3(-0.62f, 0.78f, -2.10f), new Vector3(0.30f, 0.22f, 0.08f));
            rear.AddBox(new Vector3(0.62f, 0.78f, -2.10f), new Vector3(0.30f, 0.22f, 0.08f));
            SavePart(root, "TailLights", rear, tail, "Traffic_Sedan_TailLights");

            var wheels = new List<Transform>();
            AddWheel(root.transform, wheels, "FrontLeftWheel", new Vector3(-0.91f, 0.36f, 1.32f), rubber, chrome);
            AddWheel(root.transform, wheels, "FrontRightWheel", new Vector3(0.91f, 0.36f, 1.32f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearLeftWheel", new Vector3(-0.91f, 0.36f, -1.32f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearRightWheel", new Vector3(0.91f, 0.36f, -1.32f), rubber, chrome);
            FinishVehicle(root, wheels, 0.34f);
        }

        private static void BuildMicrobus(Material paint, Material glass, Material rubber,
            Material chrome, Material lamp, Material tail)
        {
            var root = NewRoot("KarachiTraffic_Microbus", 2300f, new Vector3(0f, 1.12f, 0f),
                new Vector3(2.12f, 2.42f, 6.15f));
            var body = new MeshBuilder();
            body.AddBox(new Vector3(0f, 1.16f, 0f), new Vector3(2.05f, 2.25f, 6.0f));
            SavePart(root, "MicrobusBody", body, paint, "Traffic_Microbus_Body");

            var windows = new MeshBuilder();
            windows.AddBox(new Vector3(0f, 1.92f, 0.10f), new Vector3(1.90f, 0.62f, 5.45f));
            windows.AddBox(new Vector3(0f, 1.68f, 3.02f), new Vector3(1.45f, 0.80f, 0.06f));
            SavePart(root, "MicrobusWindows", windows, glass, "Traffic_Microbus_Windows");

            var trim = new MeshBuilder();
            trim.AddBox(new Vector3(0f, 0.22f, 3.02f), new Vector3(2.08f, 0.20f, 0.16f));
            trim.AddBox(new Vector3(0f, 0.22f, -3.02f), new Vector3(2.08f, 0.20f, 0.16f));
            SavePart(root, "MicrobusTrim", trim, chrome, "Traffic_Microbus_Trim");

            var lights = new MeshBuilder();
            lights.AddBox(new Vector3(-0.70f, 0.72f, 3.04f), new Vector3(0.38f, 0.24f, 0.08f));
            lights.AddBox(new Vector3(0.70f, 0.72f, 3.04f), new Vector3(0.38f, 0.24f, 0.08f));
            SavePart(root, "MicrobusHeadlights", lights, lamp, "Traffic_Microbus_Headlights");
            var rear = new MeshBuilder();
            rear.AddBox(new Vector3(-0.75f, 1.15f, -3.04f), new Vector3(0.22f, 0.55f, 0.08f));
            rear.AddBox(new Vector3(0.75f, 1.15f, -3.04f), new Vector3(0.22f, 0.55f, 0.08f));
            SavePart(root, "MicrobusTailLights", rear, tail, "Traffic_Microbus_TailLights");

            var wheels = new List<Transform>();
            AddWheel(root.transform, wheels, "FrontLeftWheel", new Vector3(-1.02f, 0.48f, 2.0f), rubber, chrome);
            AddWheel(root.transform, wheels, "FrontRightWheel", new Vector3(1.02f, 0.48f, 2.0f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearLeftWheel", new Vector3(-1.02f, 0.48f, -2.0f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearRightWheel", new Vector3(1.02f, 0.48f, -2.0f), rubber, chrome);
            FinishVehicle(root, wheels, 0.42f);
        }

        private static void BuildRickshaw(Material paint, Material glass, Material rubber,
            Material chrome, Material lamp, Material tail)
        {
            var root = NewRoot("KarachiTraffic_AutoRickshaw", 460f, new Vector3(0f, 0.68f, 0f),
                new Vector3(1.42f, 2.10f, 2.75f));
            var body = new MeshBuilder();
            body.AddBox(new Vector3(0f, 0.48f, -0.18f), new Vector3(1.35f, 0.70f, 1.95f));
            body.AddBox(new Vector3(0f, 1.55f, -0.18f), new Vector3(1.25f, 0.16f, 1.55f));
            body.AddBeam(new Vector3(-0.58f, 0.84f, -0.90f), new Vector3(-0.58f, 1.55f, -0.90f), 0.035f);
            body.AddBeam(new Vector3(0.58f, 0.84f, -0.90f), new Vector3(0.58f, 1.55f, -0.90f), 0.035f);
            body.AddBeam(new Vector3(-0.58f, 0.84f, 0.55f), new Vector3(-0.58f, 1.55f, 0.55f), 0.035f);
            body.AddBeam(new Vector3(0.58f, 0.84f, 0.55f), new Vector3(0.58f, 1.55f, 0.55f), 0.035f);
            SavePart(root, "RickshawBodyAndFrame", body, paint, "Traffic_Rickshaw_Body");

            var glassPart = new MeshBuilder();
            glassPart.AddBox(new Vector3(0f, 1.18f, 1.08f), new Vector3(1.05f, 0.55f, 0.05f));
            SavePart(root, "RickshawWindscreen", glassPart, glass, "Traffic_Rickshaw_Glass");

            var trim = new MeshBuilder();
            trim.AddBox(new Vector3(0f, 0.22f, 1.12f), new Vector3(1.35f, 0.14f, 0.12f));
            trim.AddBox(new Vector3(0f, 0.22f, -1.18f), new Vector3(1.35f, 0.14f, 0.12f));
            SavePart(root, "RickshawBumpers", trim, chrome, "Traffic_Rickshaw_Trim");

            var head = new MeshBuilder();
            head.AddBox(new Vector3(0f, 0.86f, 1.16f), new Vector3(0.22f, 0.18f, 0.08f));
            SavePart(root, "RickshawHeadlamp", head, lamp, "Traffic_Rickshaw_Headlamp");
            var rear = new MeshBuilder();
            rear.AddBox(new Vector3(0f, 0.70f, -1.20f), new Vector3(0.34f, 0.14f, 0.08f));
            SavePart(root, "RickshawTailLamp", rear, tail, "Traffic_Rickshaw_TailLamp");

            var wheels = new List<Transform>();
            AddWheel(root.transform, wheels, "FrontWheel", new Vector3(0f, 0.32f, 0.94f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearLeftWheel", new Vector3(-0.66f, 0.32f, -0.82f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearRightWheel", new Vector3(0.66f, 0.32f, -0.82f), rubber, chrome);
            FinishVehicle(root, wheels, 0.30f);
        }

        private static void BuildMotorcycle(Material paint, Material rubber, Material chrome, Material lamp)
        {
            var root = NewRoot("KarachiTraffic_Motorcycle", 165f, new Vector3(0f, 0.55f, 0f),
                new Vector3(0.82f, 1.35f, 2.35f));
            var frame = new MeshBuilder();
            frame.AddBeam(new Vector3(0f, 0.42f, -0.68f), new Vector3(0f, 0.66f, 0.55f), 0.055f);
            frame.AddBeam(new Vector3(0f, 0.66f, 0.55f), new Vector3(0f, 0.42f, 0.86f), 0.05f);
            frame.AddBeam(new Vector3(0f, 0.42f, -0.68f), new Vector3(0f, 0.42f, 0.86f), 0.045f);
            frame.AddBox(new Vector3(0f, 0.56f, 0.0f), new Vector3(0.34f, 0.38f, 0.58f));
            frame.AddBox(new Vector3(0f, 0.93f, -0.20f), new Vector3(0.48f, 0.18f, 0.74f));
            frame.AddBeam(new Vector3(-0.38f, 0.96f, 0.80f), new Vector3(0.38f, 0.96f, 0.80f), 0.035f);
            SavePart(root, "MotorcycleFrameAndTank", frame, paint, "Traffic_Motorcycle_Frame");

            var trim = new MeshBuilder();
            trim.AddCylinder(new Vector3(0f, 0.78f, 0.90f), new Vector3(0f, 0.95f, 0.90f), 0.16f, 12);
            trim.AddBox(new Vector3(0f, 0.55f, -0.52f), new Vector3(0.38f, 0.12f, 0.42f));
            SavePart(root, "MotorcycleDetails", trim, chrome, "Traffic_Motorcycle_Details");

            var head = new MeshBuilder();
            head.AddCylinder(new Vector3(0f, 0.78f, 0.99f), new Vector3(0f, 0.91f, 0.99f), 0.13f, 12);
            SavePart(root, "MotorcycleHeadlamp", head, lamp, "Traffic_Motorcycle_Headlamp");

            var wheels = new List<Transform>();
            AddWheel(root.transform, wheels, "FrontWheel", new Vector3(0f, 0.34f, 0.82f), rubber, chrome);
            AddWheel(root.transform, wheels, "RearWheel", new Vector3(0f, 0.34f, -0.72f), rubber, chrome);
            FinishVehicle(root, wheels, 0.31f);
        }

        private static GameObject NewRoot(string name, float mass, Vector3 colliderCenter, Vector3 colliderSize)
        {
            var root = new GameObject(name);
            int trafficLayer = LayerMask.NameToLayer("Traffic");
            if (trafficLayer >= 0) root.layer = trafficLayer;
            Rigidbody body = root.AddComponent<Rigidbody>();
            body.mass = mass;
            body.isKinematic = true;
            body.interpolation = RigidbodyInterpolation.Interpolate;
            body.collisionDetectionMode = CollisionDetectionMode.ContinuousSpeculative;
            BoxCollider collider = root.AddComponent<BoxCollider>();
            collider.center = colliderCenter;
            collider.size = colliderSize;
            return root;
        }

        private static void FinishVehicle(GameObject root, List<Transform> wheels, float radius)
        {
            TrafficWheelAnimator animator = root.AddComponent<TrafficWheelAnimator>();
            animator.wheels = wheels.ToArray();
            animator.wheelRadius = radius;
            root.AddComponent<TrafficAgent>();
            SavePrefab(root);
        }

        private static void AddWheel(Transform parent, List<Transform> wheels, string name,
            Vector3 position, Material rubber, Material hub)
        {
            var wheel = new GameObject(name);
            wheel.transform.SetParent(parent, false);
            wheel.transform.localPosition = position;

            var tyre = new MeshBuilder();
            tyre.AddCylinder(new Vector3(-0.11f, 0f, 0f), new Vector3(0.11f, 0f, 0f), 0.32f, 14);
            SavePart(wheel, "Tyre", tyre, rubber, parent.name + "_" + name + "_Tyre");

            var hubMesh = new MeshBuilder();
            hubMesh.AddCylinder(new Vector3(-0.125f, 0f, 0f), new Vector3(-0.112f, 0f, 0f), 0.15f, 12);
            hubMesh.AddCylinder(new Vector3(0.112f, 0f, 0f), new Vector3(0.125f, 0f, 0f), 0.15f, 12);
            SavePart(wheel, "Hub", hubMesh, hub, parent.name + "_" + name + "_Hub");
            wheels.Add(wheel.transform);
        }

        private static void SavePart(GameObject root, string childName, MeshBuilder builder,
            Material material, string meshName)
        {
            Mesh mesh = builder.Build(meshName);
            string path = MeshFolder + "/" + meshName + ".asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(path) != null)
                AssetDatabase.DeleteAsset(path);
            AssetDatabase.CreateAsset(mesh, path);

            var child = new GameObject(childName, typeof(MeshFilter), typeof(MeshRenderer));
            child.transform.SetParent(root.transform, false);
            child.GetComponent<MeshFilter>().sharedMesh = mesh;
            child.GetComponent<MeshRenderer>().sharedMaterial = material;
        }

        private static void SavePrefab(GameObject root)
        {
            PrefabUtility.SaveAsPrefabAsset(root, PrefabFolder + "/" + root.name + ".prefab");
            Object.DestroyImmediate(root);
        }

        private static Material CreateMaterial(string name, Color color, float metallic)
        {
            string path = MaterialFolder + "/" + name + ".mat";
            Material existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null)
            {
                existing.color = color;
                existing.SetFloat("_Metallic", metallic);
                EditorUtility.SetDirty(existing);
                return existing;
            }
            Shader shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) shader = Shader.Find("Standard");
            var material = new Material(shader) { name = name, color = color };
            material.SetFloat("_Metallic", metallic);
            material.SetFloat("_Smoothness", 0.24f);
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