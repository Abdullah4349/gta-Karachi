using System.IO;
using Karachi.Buildings;
using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Creates shared category materials and the default Karachi building style library from existing textures.</summary>
    public static class KarachiBuildingStyleSetup
    {
        private const string LibraryPath = "Assets/Karachi/ScriptableObjects/Buildings/KarachiBuildingStyleLibrary.asset";
        private const string MaterialFolder = "Assets/Karachi/Materials/Buildings";

        [MenuItem("Tools/Karachi/4. Generate Default Building Style Assets")]
        public static void Generate()
        {
            var library = EnsureStyleAssets();
            Selection.activeObject = library;
            EditorGUIUtility.PingObject(library);
            Debug.Log("[Karachi Buildings] Generated/updated shared Karachi archetype profiles and material assets.");
        }

        public static BuildingStyleLibrarySO EnsureStyleAssets()
        {
            EnsureFolder("Assets/Karachi/ScriptableObjects", "Buildings");
            EnsureFolder("Assets/Karachi/Materials", "Buildings");

            var source = AssetDatabase.LoadAssetAtPath<Material>("Assets/Karachi/Materials/M_Building.mat");
            Shader shader = source != null ? source.shader : Shader.Find("Standard");
            if (shader == null) shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null)
            {
                Debug.LogError("[Karachi Buildings] No Standard or URP Lit shader is available. Assign category materials manually.");
                return AssetDatabase.LoadAssetAtPath<BuildingStyleLibrarySO>(LibraryPath);
            }

            var library = AssetDatabase.LoadAssetAtPath<BuildingStyleLibrarySO>(LibraryPath);
            if (library == null)
            {
                library = ScriptableObject.CreateInstance<BuildingStyleLibrarySO>();
                AssetDatabase.CreateAsset(library, LibraryPath);
            }
            library.profiles.Clear();

            AddProfile(library, BuildingCategory.Residential,
                "Assets/Karachi/Textures/colonial_plaster_albedo.jpg",
                new Color(0.95f, 0.91f, 0.82f, 1f), new Color(0.83f, 0.78f, 0.68f, 1f), shader);
            AddProfile(library, BuildingCategory.Commercial,
                "Assets/Karachi/Textures/karachi_bazaar_facade.jpg",
                new Color(0.92f, 0.78f, 0.61f, 1f), new Color(0.80f, 0.65f, 0.49f, 1f), shader);
            AddProfile(library, BuildingCategory.Industrial,
                "Assets/Karachi/Textures/concrete_albedo.jpg",
                new Color(0.82f, 0.84f, 0.83f, 1f), new Color(0.69f, 0.72f, 0.72f, 1f), shader);
            AddProfile(library, BuildingCategory.Landmarks,
                "Assets/Karachi/Textures/empress_stone_albedo.jpg",
                new Color(0.96f, 0.88f, 0.70f, 1f), new Color(0.86f, 0.76f, 0.58f, 1f), shader);

            EditorUtility.SetDirty(library);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            return library;
        }

        private static void AddProfile(BuildingStyleLibrarySO library, BuildingCategory category,
            string texturePath, Color tintA, Color tintB, Shader shader)
        {
            var profile = BuildingStyleProfile.CreateDefault(category);
            string key = category.ToString();
            profile.baseMaterialVariants = new[]
            {
                EnsureMaterial("M_Building_" + key + "_A", texturePath, tintA, shader),
                EnsureMaterial("M_Building_" + key + "_B", texturePath, tintB, shader)
            };
            profile.detailMaterial = EnsureMaterial(
                "M_Building_" + key + "_Details",
                "Assets/Karachi/Textures/karachi_shopfront_atlas.jpg",
                profile.detailTint,
                shader);
            library.profiles.Add(profile);
        }

        private static Material EnsureMaterial(string materialName, string texturePath, Color tint, Shader shader)
        {
            string path = MaterialFolder + "/" + materialName + ".mat";
            var material = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (material == null)
            {
                material = new Material(shader) { name = materialName };
                AssetDatabase.CreateAsset(material, path);
            }
            material.shader = shader;
            material.name = materialName;
            material.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>(texturePath);
            material.color = tint;
            if (material.HasProperty("_Smoothness")) material.SetFloat("_Smoothness", 0.18f);
            EditorUtility.SetDirty(material);
            return material;
        }

        private static void EnsureFolder(string parent, string child)
        {
            string path = parent + "/" + child;
            if (!AssetDatabase.IsValidFolder(path))
                AssetDatabase.CreateFolder(parent, child);
            Directory.CreateDirectory(path);
        }
    }
}
