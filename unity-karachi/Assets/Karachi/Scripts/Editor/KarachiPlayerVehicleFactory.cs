using System.Collections.Generic;
using Karachi.Core;
using Karachi.Vehicles;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Builds the original player-controlled compact car prefab from its VehicleProfileSO.</summary>
    public static class KarachiPlayerVehicleFactory
    {
        private const string ProfileFolder = "Assets/Karachi/ScriptableObjects/Vehicles";
        private const string MeshFolder = "Assets/Karachi/GeneratedMeshes/PlayerVehicles";
        private const string MaterialFolder = "Assets/Karachi/Materials/PlayerVehicles";
        private const string PrefabFolder = "Assets/Karachi/Prefabs/PlayerVehicles";
        private const string PrefabPath = PrefabFolder + "/KarachiCompact_Player.prefab";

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

            public void AddCylinder(Vector3 start, Vector3 end, float radius, int segments = 14)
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

        [MenuItem("Tools/Karachi/Stage 3/Generate Player Compact Vehicle Prefab")]
        public static void Generate()
        {
            VehicleProfileSO profile = FindCompactProfile();
            if (profile == null)
            {
                EditorUtility.DisplayDialog("Vehicle Profile Missing",
                    "Generate the default VehicleProfileSO assets first. Expected the starter compact-car profile in " + ProfileFolder + ".", "OK");
                return;
            }
            if (profile.wheels == null || profile.wheels.Length < 4)
            {
                EditorUtility.DisplayDialog("Vehicle Wheel Profile Invalid",
                    "The Starter compact-car profile must define four wheel mount specifications before generating the player prefab.", "OK");
                return;
            }

            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder(PrefabFolder);

            Material paint = CreateMaterial("M_PlayerCompact_Paint", profile.defaultColor, 0.18f);
            Material glass = CreateMaterial("M_PlayerCompact_Glass", new Color(0.045f, 0.09f, 0.13f), 0.35f);
            Material rubber = CreateMaterial("M_PlayerCompact_Rubber", new Color(0.025f, 0.027f, 0.03f), 0f);
            Material chrome = CreateMaterial("M_PlayerCompact_Chrome", new Color(0.48f, 0.50f, 0.52f), 0.75f);
            Material bumper = CreateMaterial("M_PlayerCompact_Bumper", new Color(0.09f, 0.10f, 0.11f), 0.05f);
            Material headlight = CreateMaterial("M_PlayerCompact_Headlight", new Color(0.98f, 0.86f, 0.60f), 0f);
            Material tailLight = CreateMaterial("M_PlayerCompact_TailLight", new Color(0.65f, 0.035f, 0.025f), 0f);

            var root = new GameObject("KarachiCompact_Player");
            root.AddComponent<Rigidbody>();
            BoxCollider bodyCollider = root.AddComponent<BoxCollider>();
            bodyCollider.center = new Vector3(0f, profile.chassisOffsetY, 0f);
            bodyCollider.size = profile.chassisHalfExtents * 2f;

            var chassis = new MeshBuilder();
            chassis.AddBox(new Vector3(0f, profile.chassisOffsetY, 0f), profile.chassisHalfExtents * 2f);
            SavePart(root, "Chassis", chassis, paint, "PlayerCompact_Chassis");

            float bodyTop = profile.chassisOffsetY + profile.chassisHalfExtents.y;
            float cabinHeight = Mathf.Clamp(profile.height - bodyTop - 0.04f, 0.28f, 0.40f);
            float cabinWidth = profile.width * 0.78f;
            float cabinLength = Mathf.Min(1.68f, profile.length * 0.50f);
            float cabinY = profile.height - cabinHeight * 0.5f - 0.02f;

            var cabinGlass = new MeshBuilder();
            cabinGlass.AddBox(new Vector3(0f, cabinY, -0.06f),
                new Vector3(cabinWidth, cabinHeight, cabinLength));
            SavePart(root, "CabinGlass", cabinGlass, glass, "PlayerCompact_CabinGlass");

            var roof = new MeshBuilder();
            roof.AddBox(new Vector3(0f, profile.height - 0.04f, -0.06f),
                new Vector3(cabinWidth * 1.02f, 0.08f, cabinLength * 1.02f));
            SavePart(root, "CabinRoof", roof, paint, "PlayerCompact_CabinRoof");

            var trim = new MeshBuilder();
            float frontZ = profile.chassisHalfExtents.z + 0.07f;
            float rearZ = -profile.chassisHalfExtents.z - 0.07f;
            float bumperY = Mathf.Max(0.22f, profile.chassisOffsetY - 0.27f);
            trim.AddBox(new Vector3(0f, bumperY, frontZ),
                new Vector3(profile.width * 0.94f, 0.12f, 0.12f));
            trim.AddBox(new Vector3(0f, bumperY, rearZ),
                new Vector3(profile.width * 0.94f, 0.12f, 0.12f));
            SavePart(root, "Bumpers", trim, bumper, "PlayerCompact_Bumpers");

            var grille = new MeshBuilder();
            grille.AddBox(new Vector3(0f, profile.chassisOffsetY + 0.08f, frontZ + 0.015f),
                new Vector3(profile.width * 0.32f, 0.12f, 0.04f));
            SavePart(root, "FrontGrille", grille, chrome, "PlayerCompact_Grille");

            var lights = new MeshBuilder();
            float lampX = profile.width * 0.31f;
            float lampY = profile.chassisOffsetY + 0.08f;
            lights.AddBox(new Vector3(-lampX, lampY, frontZ - 0.04f), new Vector3(0.22f, 0.13f, 0.055f));
            lights.AddBox(new Vector3(lampX, lampY, frontZ - 0.04f), new Vector3(0.22f, 0.13f, 0.055f));
            SavePart(root, "Headlights", lights, headlight, "PlayerCompact_Headlights");

            var rearLights = new MeshBuilder();
            rearLights.AddBox(new Vector3(-lampX, lampY, rearZ + 0.04f), new Vector3(0.18f, 0.15f, 0.055f));
            rearLights.AddBox(new Vector3(lampX, lampY, rearZ + 0.04f), new Vector3(0.18f, 0.15f, 0.055f));
            SavePart(root, "TailLights", rearLights, tailLight, "PlayerCompact_TailLights");

            for (int i = 0; i < profile.wheels.Length; i++)
            {
                WheelMountSpec wheelSpec = profile.wheels[i];
                var wheelPivot = new GameObject("WheelVisual_" + wheelSpec.id);
                wheelPivot.transform.SetParent(root.transform, false);
                wheelPivot.transform.localPosition = wheelSpec.localPosition;

                var tyre = new MeshBuilder();
                tyre.AddCylinder(new Vector3(-0.11f, 0f, 0f), new Vector3(0.11f, 0f, 0f), wheelSpec.radius, 16);
                SavePart(wheelPivot, "Tyre", tyre, rubber, "PlayerCompact_" + wheelSpec.id + "_Tyre");

                var hub = new MeshBuilder();
                hub.AddCylinder(new Vector3(-0.125f, 0f, 0f), new Vector3(-0.112f, 0f, 0f), wheelSpec.radius * 0.46f, 12);
                hub.AddCylinder(new Vector3(0.112f, 0f, 0f), new Vector3(0.125f, 0f, 0f), wheelSpec.radius * 0.46f, 12);
                SavePart(wheelPivot, "Hub", hub, chrome, "PlayerCompact_" + wheelSpec.id + "_Hub");
            }

            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            Object.DestroyImmediate(root);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Selection.activeObject = prefab;
            EditorGUIUtility.PingObject(prefab);
            Debug.Log("[Karachi Player Vehicle] Generated custom-mesh compact vehicle prefab at " + PrefabPath +
                ". The test setup tool will add WheelColliders and the production vehicle controller.");
        }

        private static VehicleProfileSO FindCompactProfile()
        {
            string[] guids = AssetDatabase.FindAssets("t:VehicleProfileSO", new[] { ProfileFolder });
            foreach (string guid in guids)
            {
                VehicleProfileSO profile = AssetDatabase.LoadAssetAtPath<VehicleProfileSO>(AssetDatabase.GUIDToAssetPath(guid));
                if (profile != null && profile.id == VehicleId.Khyber800)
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
            if (shader == null) throw new System.InvalidOperationException("No supported vehicle material shader exists.");
            var material = new Material(shader) { name = name, color = color };
            material.SetFloat("_Metallic", metallic);
            material.SetFloat("_Smoothness", 0.28f);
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