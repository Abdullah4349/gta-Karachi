using System;
using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Buildings
{
    /// <summary>Facade proportions are authored in source metres and scaled into Unity world units by BuildingFacadeBuilder.</summary>
    [Serializable]
    public sealed class BuildingStyleProfile
    {
        public BuildingCategory category;
        public Material[] baseMaterialVariants = new Material[2];
        public Material detailMaterial;
        public Color detailTint = new Color(0.28f, 0.32f, 0.36f, 1f);
        public Color[] paletteTints = { Color.white, new Color(0.94f, 0.94f, 0.92f, 1f) };
        [Min(1.5f)] public float floorHeight = 3.2f;
        [Min(0.2f)] public float windowWidth = 1.1f;
        [Min(0.2f)] public float windowHeight = 1.25f;
        [Min(0.5f)] public float windowSpacing = 3.5f;
        [Min(0.1f)] public float windowSillHeight = 0.75f;
        [Min(0.2f)] public float shopfrontHeight = 2.4f;
        [Min(0f)] public float balconyDepth = 0.55f;
        [Min(0f)] public float balconyRailHeight = 0.85f;
        [Min(0f)] public int balconyEveryFloors = 3;
        [Min(0f)] public float parapetHeight = 0.22f;
        [Min(0.01f)] public float windowFrameThickness = 0.08f;
        [Min(0f)] public float shopfrontAwningProjection = 0.65f;
        [Min(0f)] public float shopfrontAwningHeight = 0.12f;
        [Min(0f)] public float rooftopTankRadius = 0.55f;
        [Min(0f)] public float rooftopTankHeight = 1.25f;
        [Range(0f, 1f)] public float rooftopEquipmentChance = 0.45f;
        public bool enableWindows = true;
        public bool enableWindowFrames = true;
        public bool enableBalconies = true;
        public bool enableShopfronts = true;
        public bool enableShopfrontAwnings = true;
        public bool enableFacadeAcUnits = true;
        public bool enableRooftopEquipment = true;
        public bool enableParapets = true;

        public Material GetBaseMaterial(int variant)
        {
            if (baseMaterialVariants == null || baseMaterialVariants.Length == 0) return null;
            int index = Mathf.Clamp(variant, 0, baseMaterialVariants.Length - 1);
            return baseMaterialVariants[index];
        }

        public Color GetTint(int variant)
        {
            if (paletteTints == null || paletteTints.Length == 0) return Color.white;
            return paletteTints[Mathf.Clamp(variant, 0, paletteTints.Length - 1)];
        }

        public static BuildingStyleProfile CreateDefault(BuildingCategory category)
        {
            var profile = new BuildingStyleProfile { category = category };
            switch (category)
            {
                case BuildingCategory.Residential:
                    profile.floorHeight = 3.15f;
                    profile.windowWidth = 1.05f;
                    profile.windowHeight = 1.15f;
                    profile.windowSpacing = 3.25f;
                    profile.balconyEveryFloors = 2;
                    profile.parapetHeight = 0.25f;
                    profile.rooftopEquipmentChance = 0.62f;
                    break;
                case BuildingCategory.Commercial:
                    profile.floorHeight = 3.8f;
                    profile.windowWidth = 1.55f;
                    profile.windowHeight = 1.55f;
                    profile.windowSpacing = 3.8f;
                    profile.shopfrontHeight = 2.75f;
                    profile.balconyEveryFloors = 0;
                    profile.parapetHeight = 0.32f;
                    profile.enableFacadeAcUnits = false;
                    profile.rooftopEquipmentChance = 0.38f;
                    break;
                case BuildingCategory.Industrial:
                    profile.floorHeight = 4.2f;
                    profile.windowWidth = 0.7f;
                    profile.windowHeight = 0.6f;
                    profile.windowSpacing = 5.5f;
                    profile.enableBalconies = false;
                    profile.enableShopfronts = false;
                    profile.enableShopfrontAwnings = false;
                    profile.enableFacadeAcUnits = false;
                    profile.rooftopEquipmentChance = 0.8f;
                    break;
                case BuildingCategory.Landmarks:
                    profile.floorHeight = 4.0f;
                    profile.windowWidth = 1.5f;
                    profile.windowHeight = 1.8f;
                    profile.windowSpacing = 4.6f;
                    profile.balconyEveryFloors = 0;
                    profile.enableFacadeAcUnits = false;
                    profile.enableRooftopEquipment = false;
                    profile.parapetHeight = 0.4f;
                    break;
            }
            return profile;
        }
    }

    /// <summary>Shared authored Karachi facade/material/archetype settings; never creates per-building materials.</summary>
    [CreateAssetMenu(menuName = "Karachi/Building Style Library", fileName = "KarachiBuildingStyleLibrary")]
    public sealed class BuildingStyleLibrarySO : ScriptableObject
    {
        public List<BuildingStyleProfile> profiles = new List<BuildingStyleProfile>();

        public BuildingStyleProfile GetProfile(BuildingCategory category)
        {
            if (profiles != null)
                for (int i = 0; i < profiles.Count; i++)
                    if (profiles[i] != null && profiles[i].category == category)
                        return profiles[i];
            return BuildingStyleProfile.CreateDefault(category);
        }

        /// <summary>Stable FNV-1a hash; unlike string.GetHashCode this is deterministic across editor/runtime sessions.</summary>
        public static int GetDeterministicVariantIndex(string featureId)
        {
            unchecked
            {
                uint hash = 2166136261u;
                string value = featureId ?? string.Empty;
                for (int i = 0; i < value.Length; i++)
                {
                    hash ^= value[i];
                    hash *= 16777619u;
                }
                return (int)(hash & 1u);
            }
        }

        public static void ApplyTint(Renderer target, Material material, Color tint)
        {
            if (target == null || material == null) return;
            var block = new MaterialPropertyBlock();
            target.GetPropertyBlock(block);
            if (material.HasProperty("_BaseColor")) block.SetColor("_BaseColor", tint);
            else if (material.HasProperty("_Color")) block.SetColor("_Color", tint);
            target.SetPropertyBlock(block);
        }
    }
}
