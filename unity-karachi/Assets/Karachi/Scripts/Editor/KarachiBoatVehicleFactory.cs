using System.Collections.Generic;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Creates a custom-mesh harbour speedboat prefab for the coastal free-roam system.</summary>
    public static class KarachiBoatVehicleFactory
    {
        private const string ProfileFolder = "Assets/Karachi/ScriptableObjects/Vehicles";
        private const string MeshFolder = "Assets/Karachi/GeneratedMeshes/PlayerVehicles";
        private const string MaterialFolder = "Assets/Karachi/Materials/PlayerVehicles";
        private const string PrefabFolder = "Assets/Karachi/Prefabs/PlayerVehicles";
        private const string PrefabPath = PrefabFolder + "/KarachiHarbourSpeedboat.prefab";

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

            public void AddBeam(Vector3 start, Vector3 end, float radius)
            {
                Vector3 axis = end - start;
                if (axis.sqrMagnitude < 0.0001f) return;
                Quaternion rotation = Quaternion.FromToRotation(Vector3.up, axis.normalized);
                Vector3 previous = start + rotation * new Vector3(radius, 0f, 0f);
                for (int i = 1; i <= 10; i++)
                {
                    float angle = Mathf.PI * 2f * i / 10f;
                    Vector3 radial = new Vector3(Mathf.Cos(angle) * radius, 0f, Mathf.Sin(angle) * radius);
                    Vector3 next = start + rotation * radial;
                    AddQuad(previous, next, next + axis, previous + axis);
                    previous = next;
                }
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

        [MenuItem("Tools/Karachi/Stage 3/Generate Harbour Speedboat Prefab")]
        public static void Generate()
        {
            VehicleProfileSO profile = FindBoatProfile();
            if (profile == null)
            {
                EditorUtility.DisplayDialog("Boat Profile Missing",
                    "Generate the default VehicleProfileSO assets first. A HarbourSpeedboat profile is required.", "OK");
                return;
            }

            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder(PrefabFolder);

            Material hullMaterial = CreateMaterial("M_HarbourBoat_Hull", new Color(0.035f, 0.20f, 0.28f), 0.22f);
            Material deckMaterial = CreateMaterial("M_HarbourBoat_Deck", new Color(0.78f, 0.76f, 0.67f), 0.05f);
            Material glassMaterial = CreateMaterial("M_HarbourBoat_Glass", new Color(0.035f, 0.10f, 0.15f), 0.38f);
            Material seatMaterial = CreateMaterial("M_HarbourBoat_Seat", new Color(0.18f, 0.22f, 0.23f), 0.04f);
            Material trimMaterial = CreateMaterial("M_HarbourBoat_Trim", new Color(0.50f, 0.53f, 0.54f), 0.75f);
            Material lightMaterial = CreateMaterial("M_HarbourBoat_Lights", new Color(0.98f, 0.83f, 0.55f), 0f);

            var root = new GameObject("KarachiHarbourSpeedboat");
            root.AddComponent<Rigidbody>();
            BoxCollider collider = root.AddComponent<BoxCollider>();
            collider.center = new Vector3(0f, -0.04f, 0f);
            collider.size = new Vector3(1.9f, 0.72f, 4.4f);

            var hull = new MeshBuilder();
            hull.AddBox(new Vector3(0f, -0.08f, -0.16f), new Vector3(1.86f, 0.58f, 3.78f));
            hull.AddBox(new Vector3(0f, -0.04f, 1.75f), new Vector3(1.46f, 0.50f, 0.82f));
            SavePart(root, "Hull", hull, hullMaterial, "HarbourBoat_Hull");

            var deck = new MeshBuilder();
            deck.AddBox(new Vector3(0f, 0.245f, -0.08f), new Vector3(1.70f, 0.10f, 3.72f));
            deck.AddBox(new Vector3(0f, 0.26f, 1.68f), new Vector3(1.32f, 0.08f, 0.62f));
            SavePart(root, "Deck", deck, deckMaterial, "HarbourBoat_Deck");

            var cockpit = new MeshBuilder();
            cockpit.AddBox(new Vector3(0f, 0.55f, -0.35f), new Vector3(1.10f, 0.48f, 1.35f));
            cockpit.AddBox(new Vector3(0f, 0.86f, -0.35f), new Vector3(1.02f, 0.12f, 1.30f));
            SavePart(root, "Cockpit", cockpit, seatMaterial, "HarbourBoat_Cockpit");

            var windshield = new MeshBuilder();
            windshield.AddBox(new Vector3(0f, 1.03f, 0.52f), new Vector3(1.18f, 0.42f, 0.08f));
            SavePart(root, "Windshield", windshield, glassMaterial, "HarbourBoat_Windshield");

            var console = new MeshBuilder();
            console.AddBox(new Vector3(0f, 0.72f, 0.78f), new Vector3(0.56f, 0.42f, 0.38f));
            console.AddBox(new Vector3(0f, 0.95f, 0.81f), new Vector3(0.46f, 0.06f, 0.28f));
            SavePart(root, "DriverConsole", console, trimMaterial, "HarbourBoat_Console");

            var engineCover = new MeshBuilder();
            engineCover.AddBox(new Vector3(0f, 0.52f, -1.52f), new Vector3(1.12f, 0.44f, 0.82f));
            SavePart(root, "RearEngineCover", engineCover, hullMaterial, "HarbourBoat_EngineCover");

            var rails = new MeshBuilder();
            rails.AddBeam(new Vector3(-0.78f, 0.58f, -1.65f), new Vector3(-0.78f, 0.58f, 1.55f), 0.025f);
            rails.AddBeam(new Vector3(0.78f, 0.58f, -1.65f), new Vector3(0.78f, 0.58f, 1.55f), 0.025f);
            rails.AddBeam(new Vector3(-0.78f, 0.58f, 1.55f), new Vector3(0.78f, 0.58f, 1.55f), 0.025f);
            SavePart(root, "SafetyRails", rails, trimMaterial, "HarbourBoat_Rails");

            var lights = new MeshBuilder();
            lights.AddBox(new Vector3(-0.55f, 0.42f, 2.13f), new Vector3(0.14f, 0.08f, 0.06f));
            lights.AddBox(new Vector3(0.55f, 0.42f, 2.13f), new Vector3(0.14f, 0.08f, 0.06f));
            SavePart(root, "BowLights", lights, lightMaterial, "HarbourBoat_BowLights");

            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            Object.DestroyImmediate(root);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Selection.activeObject = prefab;
            EditorGUIUtility.PingObject(prefab);
            Debug.Log("[Karachi Harbour Boat] Generated custom-mesh harbour speedboat prefab at " + PrefabPath);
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

        private static void SavePart(GameObject root, string childName, MeshBuilder builder,
            Material material, string meshName)
        {
            Mesh mesh = builder.Build(meshName);
            string meshPath = MeshFolder + "/" + meshName + ".asset";
            if (AssetDatabase.LoadAssetAtPath<Mesh>(meshPath) != null)
                AssetDatabase.DeleteAsset(meshPath);
            AssetDatabase.CreateAsset(mesh, meshPath);
            var child = new GameObject(childName, typeof(MeshFilter), typeof(MeshRenderer));
            child.transform.SetParent(root.transform, false);
            child.GetComponent<MeshFilter>().sharedMesh = mesh;
            child.GetComponent<MeshRenderer>().sharedMaterial = material;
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
            if (shader == null) throw new System.InvalidOperationException("No supported boat material shader exists.");
            var material = new Material(shader) { name = name, color = color };
            material.SetFloat("_Metallic", metallic);
            material.SetFloat("_Smoothness", 0.3f);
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