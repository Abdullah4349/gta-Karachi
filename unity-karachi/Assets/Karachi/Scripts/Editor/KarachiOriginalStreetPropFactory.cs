using System.Collections.Generic;
using Karachi.WorldStreaming;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>
    /// Generates original, editable low-poly Karachi street props as mesh and prefab assets.
    /// All meshes are authored in metre-sized local space; placement on projected OSM geometry
    /// must apply the project's selected world-scale policy.
    /// </summary>
    public static class KarachiOriginalStreetPropFactory
    {
        private const string Root = "Assets/Karachi";
        private const string MeshFolder = Root + "/GeneratedMeshes/StreetKit";
        private const string MaterialFolder = Root + "/Materials/StreetKit";
        private const string PrefabFolder = Root + "/Prefabs/Environment/StreetKit";
        private const string LibraryFolder = Root + "/ScriptableObjects/Environment";
        private const string LibraryPath = LibraryFolder + "/KarachiStreetPropLibrary.asset";

        private sealed class MeshBuilder
        {
            private readonly List<Vector3> _vertices = new List<Vector3>();
            private readonly List<Vector2> _uvs = new List<Vector2>();
            private readonly List<int> _triangles = new List<int>();

            public void AddQuad(Vector3 a, Vector3 b, Vector3 c, Vector3 d)
            {
                int start = _vertices.Count;
                _vertices.Add(a); _vertices.Add(b); _vertices.Add(c); _vertices.Add(d);
                _uvs.Add(new Vector2(0f, 0f));
                _uvs.Add(new Vector2(1f, 0f));
                _uvs.Add(new Vector2(1f, 1f));
                _uvs.Add(new Vector2(0f, 1f));
                _triangles.Add(start); _triangles.Add(start + 1); _triangles.Add(start + 2);
                _triangles.Add(start); _triangles.Add(start + 2); _triangles.Add(start + 3);
            }

            public void AddTriangle(Vector3 a, Vector3 b, Vector3 c)
            {
                int start = _vertices.Count;
                _vertices.Add(a); _vertices.Add(b); _vertices.Add(c);
                _uvs.Add(new Vector2(0.5f, 0f));
                _uvs.Add(new Vector2(1f, 1f));
                _uvs.Add(new Vector2(0f, 1f));
                _triangles.Add(start); _triangles.Add(start + 1); _triangles.Add(start + 2);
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

            public void AddCylinder(Vector3 start, Vector3 end, float radius, int segments = 12)
            {
                Vector3 axis = end - start;
                float length = axis.magnitude;
                if (length < 0.0001f || radius <= 0f) return;
                Vector3 direction = axis / length;
                Quaternion rotation = Quaternion.FromToRotation(Vector3.up, direction);
                Vector3 previousBottom = start + rotation * new Vector3(radius, 0f, 0f);
                Vector3 previousTop = previousBottom + axis;

                for (int i = 1; i <= segments; i++)
                {
                    float angle = (Mathf.PI * 2f * i) / segments;
                    Vector3 radial = new Vector3(Mathf.Cos(angle) * radius, 0f, Mathf.Sin(angle) * radius);
                    Vector3 nextBottom = start + rotation * radial;
                    Vector3 nextTop = nextBottom + axis;
                    AddQuad(previousBottom, nextBottom, nextTop, previousTop);
                    AddTriangle(start, nextBottom, previousBottom);
                    AddTriangle(end, previousTop, nextTop);
                    previousBottom = nextBottom;
                    previousTop = nextTop;
                }
            }

            public void AddBeam(Vector3 start, Vector3 end, float radius, int segments = 8)
                => AddCylinder(start, end, radius, segments);

            public void AddDish(Vector3 center, float radius, float depth, int segments = 20)
            {
                Vector3 dishCenter = center + Vector3.forward * depth;
                Vector3 previous = center + new Vector3(radius, 0f, 0f);
                for (int i = 1; i <= segments; i++)
                {
                    float angle = Mathf.PI * 2f * i / segments;
                    Vector3 next = center + new Vector3(Mathf.Cos(angle) * radius,
                        Mathf.Sin(angle) * radius, 0f);
                    AddTriangle(dishCenter, previous, next);
                    previous = next;
                }
            }

            public Mesh Build(string meshName)
            {
                var mesh = new Mesh { name = meshName };
                if (_vertices.Count > 65535)
                    mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
                mesh.SetVertices(_vertices);
                mesh.SetUVs(0, _uvs);
                mesh.SetTriangles(_triangles, 0, true);
                mesh.RecalculateNormals();
                mesh.RecalculateBounds();
                return mesh;
            }
        }

        [MenuItem("Tools/Karachi/Stage 3/Generate Original Street Prop Kit")]
        public static void Generate()
        {
            EnsureFolder("Assets/Karachi/GeneratedMeshes");
            EnsureFolder(MeshFolder);
            EnsureFolder(MaterialFolder);
            EnsureFolder("Assets/Karachi/Prefabs");
            EnsureFolder("Assets/Karachi/Prefabs/Environment");
            EnsureFolder(PrefabFolder);
            EnsureFolder("Assets/Karachi/ScriptableObjects");
            EnsureFolder(LibraryFolder);

            Material darkPoly = CreateMaterial("M_StreetTankPoly", new Color(0.055f, 0.085f, 0.12f), 0.12f, 0.32f);
            Material steel = CreateMaterial("M_StreetGalvanizedSteel", new Color(0.38f, 0.42f, 0.44f), 0.72f, 0.62f);
            Material concrete = CreateMaterial("M_StreetConcrete", new Color(0.38f, 0.37f, 0.34f), 0f, 0.18f);
            Material fabric = CreateMaterial("M_StreetAwningFabric", new Color(0.92f, 0.29f, 0.075f), 0f, 0.22f);
            Material sign = CreateMaterial("M_StreetSignboard", new Color(0.035f, 0.16f, 0.24f), 0.08f, 0.28f);
            Material lamp = CreateMaterial("M_StreetLampEmitter", new Color(1f, 0.72f, 0.35f), 0f, 0.2f);
            Material insulator = CreateMaterial("M_StreetInsulator", new Color(0.16f, 0.30f, 0.28f), 0.1f, 0.35f);

            GameObject tank = BuildWaterTank(darkPoly, steel);
            GameObject ac = BuildAirConditioner(concrete, steel);
            GameObject dish = BuildSatelliteDish(steel, darkPoly);
            GameObject streetlight = BuildStreetlight(steel, concrete, lamp);
            GameObject utilityPole = BuildUtilityPole(concrete, steel, insulator);
            GameObject awning = BuildShopAwning(fabric, steel);
            GameObject signboard = BuildShopSignboard(sign, steel);

            KarachiStreetPropLibrarySO library = AssetDatabase.LoadAssetAtPath<KarachiStreetPropLibrarySO>(LibraryPath);
            if (library == null)
            {
                library = ScriptableObject.CreateInstance<KarachiStreetPropLibrarySO>();
                AssetDatabase.CreateAsset(library, LibraryPath);
            }
            library.rooftopWaterTank = tank;
            library.rooftopAirConditioner = ac;
            library.satelliteDish = dish;
            library.streetLight = streetlight;
            library.utilityPole = utilityPole;
            library.shopAwning = awning;
            library.shopSignboard = signboard;
            EditorUtility.SetDirty(library);

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Selection.activeObject = library;
            EditorGUIUtility.PingObject(library);
            Debug.Log("[Karachi Street Kit] Generated seven original modular prop prefabs and the KarachiStreetPropLibrary asset. Models are authored in metre-sized local space; apply the chosen world scale when dressing projected OSM sectors.");
        }

        private static GameObject BuildWaterTank(Material body, Material metal)
        {
            var root = NewRoot("Karachi_Rooftop_WaterTank");
            var tank = new MeshBuilder();
            tank.AddCylinder(new Vector3(0f, 0.12f, 0f), new Vector3(0f, 1.22f, 0f), 0.54f, 20);
            tank.AddCylinder(new Vector3(0f, 1.22f, 0f), new Vector3(0f, 1.29f, 0f), 0.56f, 20);
            SavePart(root, "TankBody", tank, body, "Karachi_Rooftop_WaterTank_Body");

            var bands = new MeshBuilder();
            for (int i = 0; i < 4; i++)
            {
                float y = 0.28f + i * 0.25f;
                bands.AddCylinder(new Vector3(0f, y, 0f), new Vector3(0f, y + 0.035f, 0f), 0.565f, 20);
            }
            bands.AddBeam(new Vector3(0.42f, 0.82f, 0f), new Vector3(0.72f, 0.82f, 0f), 0.045f);
            SavePart(root, "TankBandsAndOutlet", bands, metal, "Karachi_Rooftop_WaterTank_Bands");
            AddBoxCollider(root, new Vector3(0f, 0.70f, 0f), new Vector3(1.18f, 1.45f, 1.18f));
            return SavePrefab(root);
        }

        private static GameObject BuildAirConditioner(Material casing, Material grille)
        {
            var root = NewRoot("Karachi_Rooftop_AirConditioner");
            var body = new MeshBuilder();
            body.AddBox(new Vector3(0f, 0.42f, 0f), new Vector3(1.15f, 0.78f, 0.62f));
            body.AddBox(new Vector3(0f, 0.04f, 0.02f), new Vector3(1.22f, 0.08f, 0.68f));
            SavePart(root, "AC_Casing", body, casing, "Karachi_AC_Casing");

            var detail = new MeshBuilder();
            for (int i = 0; i < 9; i++)
            {
                float x = -0.42f + i * 0.105f;
                detail.AddBeam(new Vector3(x, 0.16f, -0.325f), new Vector3(x, 0.68f, -0.325f), 0.012f, 6);
            }
            detail.AddCylinder(new Vector3(0.0f, 0.43f, -0.34f), new Vector3(0.0f, 0.43f, -0.30f), 0.20f, 16);
            SavePart(root, "AC_Grille", detail, grille, "Karachi_AC_Grille");
            AddBoxCollider(root, new Vector3(0f, 0.42f, 0f), new Vector3(1.25f, 0.85f, 0.72f));
            return SavePrefab(root);
        }

        private static GameObject BuildSatelliteDish(Material steel, Material poly)
        {
            var root = NewRoot("Karachi_Rooftop_SatelliteDish");
            var support = new MeshBuilder();
            support.AddCylinder(Vector3.zero, new Vector3(0f, 0.72f, 0f), 0.055f, 10);
            support.AddBeam(new Vector3(0f, 0.58f, 0f), new Vector3(0f, 1.02f, -0.20f), 0.035f);
            support.AddDish(new Vector3(0f, 1.02f, -0.18f), 0.62f, 0.13f, 24);
            support.AddBeam(new Vector3(0f, 1.02f, -0.18f), new Vector3(0f, 1.02f, -0.82f), 0.025f);
            SavePart(root, "DishFrame", support, steel, "Karachi_SatelliteDish_Frame");

            var dishFace = new MeshBuilder();
            dishFace.AddDish(new Vector3(0f, 1.02f, -0.17f), 0.59f, 0.12f, 24);
            SavePart(root, "DishReflector", dishFace, poly, "Karachi_SatelliteDish_Reflector");
            AddBoxCollider(root, new Vector3(0f, 0.58f, -0.25f), new Vector3(1.28f, 1.18f, 0.42f));
            return SavePrefab(root);
        }

        private static GameObject BuildStreetlight(Material steel, Material concrete, Material lamp)
        {
            var root = NewRoot("Karachi_Streetlight");
            var pole = new MeshBuilder();
            pole.AddCylinder(Vector3.zero, new Vector3(0f, 5.2f, 0f), 0.075f, 12);
            pole.AddCylinder(Vector3.zero, new Vector3(0f, 0.34f, 0f), 0.20f, 12);
            pole.AddBeam(new Vector3(0f, 4.95f, 0f), new Vector3(1.05f, 5.08f, 0f), 0.055f);
            SavePart(root, "StreetlightPole", pole, steel, "Karachi_Streetlight_Pole");

            var head = new MeshBuilder();
            head.AddBox(new Vector3(1.12f, 5.02f, 0f), new Vector3(0.62f, 0.18f, 0.34f));
            SavePart(root, "StreetlightHead", head, concrete, "Karachi_Streetlight_Head");
            var emitter = new MeshBuilder();
            emitter.AddBox(new Vector3(1.12f, 4.915f, 0f), new Vector3(0.42f, 0.025f, 0.22f));
            SavePart(root, "StreetlightEmitter", emitter, lamp, "Karachi_Streetlight_Emitter");
            var capsule = root.AddComponent<CapsuleCollider>();
            capsule.direction = 1;
            capsule.center = new Vector3(0f, 2.6f, 0f);
            capsule.height = 5.3f;
            capsule.radius = 0.18f;
            return SavePrefab(root);
        }

        private static GameObject BuildUtilityPole(Material concrete, Material steel, Material ceramic)
        {
            var root = NewRoot("Karachi_UtilityPole");
            var pole = new MeshBuilder();
            pole.AddCylinder(Vector3.zero, new Vector3(0f, 7.0f, 0f), 0.14f, 12);
            pole.AddCylinder(Vector3.zero, new Vector3(0f, 0.45f, 0f), 0.22f, 12);
            SavePart(root, "UtilityPoleBody", pole, concrete, "Karachi_UtilityPole_Body");

            var crossbar = new MeshBuilder();
            crossbar.AddBox(new Vector3(0f, 6.45f, 0f), new Vector3(2.0f, 0.16f, 0.18f));
            for (int i = -1; i <= 1; i++)
            {
                float x = i * 0.72f;
                crossbar.AddCylinder(new Vector3(x, 6.53f, 0f), new Vector3(x, 6.82f, 0f), 0.10f, 10);
                crossbar.AddCylinder(new Vector3(x, 6.82f, 0f), new Vector3(x, 6.92f, 0f), 0.055f, 10);
                crossbar.AddBeam(new Vector3(x, 6.90f, 0f), new Vector3(x + Mathf.Sign(i == 0 ? 1 : i) * 2.3f, 6.72f, 0f), 0.012f, 6);
            }
            SavePart(root, "UtilityCrossbarAndWires", crossbar, steel, "Karachi_UtilityPole_Crossbar");

            var insulators = new MeshBuilder();
            for (int i = -1; i <= 1; i++)
            {
                float x = i * 0.72f;
                insulators.AddCylinder(new Vector3(x, 6.54f, 0f), new Vector3(x, 6.84f, 0f), 0.11f, 10);
            }
            SavePart(root, "UtilityInsulators", insulators, ceramic, "Karachi_UtilityPole_Insulators");

            var collider = root.AddComponent<CapsuleCollider>();
            collider.direction = 1;
            collider.center = new Vector3(0f, 3.5f, 0f);
            collider.height = 7f;
            collider.radius = 0.18f;
            return SavePrefab(root);
        }

        private static GameObject BuildShopAwning(Material fabric, Material steel)
        {
            var root = NewRoot("Karachi_ShopAwning");
            var canopy = new MeshBuilder();
            Vector3 backLeft = new Vector3(-2f, 2.85f, 0f);
            Vector3 backRight = new Vector3(2f, 2.85f, 0f);
            Vector3 frontLeft = new Vector3(-2f, 2.58f, 0.82f);
            Vector3 frontRight = new Vector3(2f, 2.58f, 0.82f);
            canopy.AddQuad(backLeft, backRight, frontRight, frontLeft);
            canopy.AddQuad(frontLeft, frontRight,
                frontRight + Vector3.down * 0.22f, frontLeft + Vector3.down * 0.22f);
            SavePart(root, "AwningFabric", canopy, fabric, "Karachi_ShopAwning_Fabric");

            var frame = new MeshBuilder();
            frame.AddBeam(backLeft, frontLeft, 0.035f);
            frame.AddBeam(backRight, frontRight, 0.035f);
            frame.AddBeam(new Vector3(-2f, 2.60f, 0.82f), new Vector3(2f, 2.60f, 0.82f), 0.035f);
            frame.AddBeam(new Vector3(-1.8f, 2.58f, 0.82f), new Vector3(-1.8f, 0f, 0.82f), 0.045f);
            frame.AddBeam(new Vector3(1.8f, 2.58f, 0.82f), new Vector3(1.8f, 0f, 0.82f), 0.045f);
            SavePart(root, "AwningFrame", frame, steel, "Karachi_ShopAwning_Frame");
            AddBoxCollider(root, new Vector3(0f, 2.52f, 0.42f), new Vector3(4.1f, 0.55f, 0.95f));
            return SavePrefab(root);
        }

        private static GameObject BuildShopSignboard(Material sign, Material steel)
        {
            var root = NewRoot("Karachi_ShopSignboard");
            var board = new MeshBuilder();
            board.AddBox(new Vector3(0f, 2.45f, 0f), new Vector3(3.5f, 1.05f, 0.14f));
            SavePart(root, "SignboardPanel", board, sign, "Karachi_ShopSignboard_Panel");

            var frame = new MeshBuilder();
            frame.AddBeam(new Vector3(-1.82f, 1.90f, -0.10f), new Vector3(1.82f, 1.90f, -0.10f), 0.045f);
            frame.AddBeam(new Vector3(-1.82f, 3.00f, -0.10f), new Vector3(1.82f, 3.00f, -0.10f), 0.045f);
            frame.AddBeam(new Vector3(-1.82f, 1.90f, -0.10f), new Vector3(-1.82f, 3.00f, -0.10f), 0.045f);
            frame.AddBeam(new Vector3(1.82f, 1.90f, -0.10f), new Vector3(1.82f, 3.00f, -0.10f), 0.045f);
            frame.AddBeam(new Vector3(-1.4f, 1.90f, 0f), new Vector3(-1.4f, 0f, 0f), 0.055f);
            frame.AddBeam(new Vector3(1.4f, 1.90f, 0f), new Vector3(1.4f, 0f, 0f), 0.055f);
            SavePart(root, "SignboardFrame", frame, steel, "Karachi_ShopSignboard_Frame");
            AddBoxCollider(root, new Vector3(0f, 2.45f, 0f), new Vector3(3.75f, 1.25f, 0.3f));
            return SavePrefab(root);
        }

        private static GameObject NewRoot(string name)
        {
            var root = new GameObject(name);
            root.isStatic = true;
            return root;
        }

        private static GameObject SavePrefab(GameObject root)
        {
            string path = PrefabFolder + "/" + root.name + ".prefab";
            GameObject prefab = PrefabUtility.SaveAsPrefabAsset(root, path);
            Object.DestroyImmediate(root);
            return prefab;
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
            child.isStatic = true;
        }

        private static void AddBoxCollider(GameObject root, Vector3 center, Vector3 size)
        {
            BoxCollider collider = root.AddComponent<BoxCollider>();
            collider.center = center;
            collider.size = size;
        }

        private static Material CreateMaterial(string name, Color color, float metallic, float smoothness)
        {
            string path = MaterialFolder + "/" + name + ".mat";
            Material existing = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (existing != null)
            {
                existing.color = color;
                existing.SetFloat("_Metallic", metallic);
                existing.SetFloat("_Smoothness", smoothness);
                EditorUtility.SetDirty(existing);
                return existing;
            }

            Shader shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) shader = Shader.Find("Standard");
            var material = new Material(shader)
            {
                name = name,
                color = color
            };
            material.SetFloat("_Metallic", metallic);
            material.SetFloat("_Smoothness", smoothness);
            if (name.Contains("Emitter"))
            {
                material.EnableKeyword("_EMISSION");
                material.SetColor("_EmissionColor", color * 2.2f);
            }
            AssetDatabase.CreateAsset(material, path);
            return material;
        }

        private static void EnsureFolder(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            string parent = System.IO.Path.GetDirectoryName(path).Replace("\\", "/");
            string folder = System.IO.Path.GetFileName(path);
            if (!AssetDatabase.IsValidFolder(parent))
                EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, folder);
        }
    }
}