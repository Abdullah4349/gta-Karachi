using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Karachi.Editor
{
    /// <summary>
    /// Creates four URP quality assets, converts project-owned Standard materials to URP Lit,
    /// and assigns the assets to the matching Unity quality levels.
    /// </summary>
    public static class KarachiUrpPipelineSetup
    {
        private const string RenderingFolder = "Assets/Karachi/Rendering";

        private struct PipelinePreset
        {
            public string name;
            public float renderScale;
            public float shadowDistance;
            public int msaaSamples;
            public int additionalLights;
            public int shadowCascades;

            public PipelinePreset(string name, float renderScale, float shadowDistance,
                int msaaSamples, int additionalLights, int shadowCascades)
            {
                this.name = name;
                this.renderScale = renderScale;
                this.shadowDistance = shadowDistance;
                this.msaaSamples = msaaSamples;
                this.additionalLights = additionalLights;
                this.shadowCascades = shadowCascades;
            }
        }

        [MenuItem("Tools/Karachi/Stage 1/Generate URP Quality Assets and Convert Materials")]
        public static void GenerateAndAssign()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode)
            {
                EditorUtility.DisplayDialog("Stop Play Mode",
                    "URP assets and material migration must be performed while the Editor is not playing.", "OK");
                return;
            }

            if (!EditorUtility.DisplayDialog(
                "Configure Universal Render Pipeline",
                "This will create Low/Medium/High/Ultra URP assets, convert project-owned Standard materials to URP Lit, and assign the pipeline in Graphics and Quality settings. Commit or back up the project before continuing.",
                "Generate and Assign URP",
                "Cancel"))
                return;

            Shader urpLit = Shader.Find("Universal Render Pipeline/Lit");
            if (urpLit == null)
            {
                EditorUtility.DisplayDialog("URP Lit Shader Missing",
                    "The Universal Render Pipeline package is not available or its Lit shader could not be found. No materials or project settings were changed.",
                    "OK");
                return;
            }

            EnsureFolder("Assets/Karachi");
            EnsureFolder(RenderingFolder);

            try
            {
                var low = CreateOrLoad(new PipelinePreset("Low", 0.75f, 9f, 1, 0, 1));
                var medium = CreateOrLoad(new PipelinePreset("Medium", 0.85f, 17f, 2, 2, 1));
                var high = CreateOrLoad(new PipelinePreset("High", 1f, 28f, 2, 4, 2));
                var ultra = CreateOrLoad(new PipelinePreset("Ultra", 1f, 40f, 4, 8, 2));

                int converted = ConvertProjectMaterialsToUrpLit(urpLit);
                AssignQualityAssets(low, medium, high, ultra);

                GraphicsSettings.defaultRenderPipeline = medium;
                EditorUtility.SetDirty(low);
                EditorUtility.SetDirty(medium);
                EditorUtility.SetDirty(high);
                EditorUtility.SetDirty(ultra);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();

                Debug.Log("[Karachi URP] Created/updated four URP assets, converted " + converted +
                    " Standard materials, assigned quality-specific pipeline assets and set Medium as the project default.");
            }
            catch (Exception exception)
            {
                Debug.LogError("[Karachi URP] Setup stopped. Review the exception before attempting to assign or convert assets again. " + exception);
                EditorUtility.DisplayDialog("URP Setup Failed",
                    "The URP setup did not complete. Check the Console before retrying. No claim is made that the project is fully migrated.",
                    "OK");
            }
        }

        [MenuItem("Tools/Karachi/Stage 6/Repair Assigned URP Renderer Data")]
        public static void RepairAssignedRendererData()
        {
            var assets = new HashSet<UniversalRenderPipelineAsset>();
            UniversalRenderPipelineAsset defaultAsset =
                GraphicsSettings.defaultRenderPipeline as UniversalRenderPipelineAsset;
            if (defaultAsset != null) assets.Add(defaultAsset);

            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                UniversalRenderPipelineAsset qualityAsset =
                    QualitySettings.GetRenderPipelineAssetAt(i) as UniversalRenderPipelineAsset;
                if (qualityAsset != null) assets.Add(qualityAsset);
            }

            int repaired = 0;
            int failed = 0;
            foreach (UniversalRenderPipelineAsset asset in assets)
            {
                try
                {
                    if (EnsureFirstRendererData(asset)) repaired++;
                }
                catch (Exception exception)
                {
                    failed++;
                    Debug.LogError("[Karachi URP] Renderer Data repair failed for " +
                        asset.name + ": " + exception.Message, asset);
                }
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[Karachi URP] Renderer Data check complete. Assets repaired: " +
                repaired + "; failed: " + failed + "; checked: " + assets.Count + ".");
        }

        private static bool EnsureFirstRendererData(UniversalRenderPipelineAsset asset)
        {
            if (asset == null)
                throw new ArgumentNullException(nameof(asset));

            var serializedAsset = new SerializedObject(asset);
            serializedAsset.Update();
            SerializedProperty rendererList = serializedAsset.FindProperty("m_RendererDataList");
            SerializedProperty defaultRendererIndex = serializedAsset.FindProperty("m_DefaultRendererIndex");
            if (rendererList == null)
                throw new InvalidOperationException(
                    "The URP asset does not expose the expected m_RendererDataList property.");

            int selectedIndex = defaultRendererIndex != null ? defaultRendererIndex.intValue : 0;
            bool selectedIndexValid = selectedIndex >= 0 && selectedIndex < rendererList.arraySize;
            ScriptableRendererData selectedRenderer = selectedIndexValid
                ? rendererList.GetArrayElementAtIndex(selectedIndex).objectReferenceValue as ScriptableRendererData
                : null;

            // Do not call LoadBuiltinRendererData first: Unity logs "Default Renderer is missing"
            // for an asset whose renderer slot is empty, even when a valid project renderer asset
            // is already available. Reuse the project/package renderer asset before using the
            // URP built-in fallback.
            if (selectedRenderer != null)
                return false;

            ScriptableRendererData rendererData = FindProjectOrPackageRendererData();
            if (rendererData == null)
                rendererData = asset.LoadBuiltinRendererData(RendererType.UniversalRenderer);

            if (rendererData == null)
                throw new InvalidOperationException(
                    "No usable Universal Renderer Data asset was found. Create one with Assets > Create > Rendering > URP Asset (with Universal Renderer), then retry.");

            string rendererPath = AssetDatabase.GetAssetPath(rendererData);
            if (string.IsNullOrEmpty(rendererPath))
                AssetDatabase.AddObjectToAsset(rendererData, asset);

            serializedAsset.Update();
            rendererList = serializedAsset.FindProperty("m_RendererDataList");
            defaultRendererIndex = serializedAsset.FindProperty("m_DefaultRendererIndex");
            if (rendererList == null)
                throw new InvalidOperationException("Could not reacquire m_RendererDataList after loading Renderer Data.");

            int targetIndex = selectedIndex >= 0 && selectedIndex < rendererList.arraySize
                ? selectedIndex : 0;
            if (rendererList.arraySize <= targetIndex)
                rendererList.arraySize = targetIndex + 1;

            SerializedProperty targetRenderer = rendererList.GetArrayElementAtIndex(targetIndex);
            bool changed = targetRenderer.objectReferenceValue != rendererData;
            targetRenderer.objectReferenceValue = rendererData;

            if (defaultRendererIndex != null && defaultRendererIndex.intValue != targetIndex)
            {
                defaultRendererIndex.intValue = targetIndex;
                changed = true;
            }

            serializedAsset.ApplyModifiedProperties();
            EditorUtility.SetDirty(asset);
            if (string.IsNullOrEmpty(rendererPath))
                EditorUtility.SetDirty(rendererData);

            // Verify the serialized selected slot, not merely the in-memory candidate.
            serializedAsset.Update();
            rendererList = serializedAsset.FindProperty("m_RendererDataList");
            defaultRendererIndex = serializedAsset.FindProperty("m_DefaultRendererIndex");
            int verifiedIndex = defaultRendererIndex != null ? defaultRendererIndex.intValue : 0;
            if (rendererList == null || verifiedIndex < 0 ||
                verifiedIndex >= rendererList.arraySize ||
                !(rendererList.GetArrayElementAtIndex(verifiedIndex).objectReferenceValue is ScriptableRendererData))
                throw new InvalidOperationException(
                    "The URP asset's selected default renderer does not reference a valid Renderer Data asset.");

            return changed;
        }

        private static ScriptableRendererData FindProjectOrPackageRendererData()
        {
            string[] guids = AssetDatabase.FindAssets("t:UniversalRendererData", new[]
            {
                "Assets",
                "Packages/com.unity.render-pipelines.universal"
            });

            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                ScriptableRendererData rendererData =
                    AssetDatabase.LoadAssetAtPath<ScriptableRendererData>(path);
                if (rendererData != null)
                    return rendererData;
            }

            return null;
        }

        private static UniversalRenderPipelineAsset CreateOrLoad(PipelinePreset preset)
        {
            string path = RenderingFolder + "/URP_" + preset.name + ".asset";
            UniversalRenderPipelineAsset asset = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
            if (asset == null)
            {
                asset = ScriptableObject.CreateInstance<UniversalRenderPipelineAsset>();
                asset.name = "URP_" + preset.name;

                ScriptableRendererData rendererData =
                    asset.LoadBuiltinRendererData(RendererType.UniversalRenderer);
                if (rendererData == null)
                    throw new InvalidOperationException("URP built-in Universal Renderer data could not be initialized for " + preset.name + ".");

                UniversalRendererData universalRendererData = rendererData as UniversalRendererData;
                if (universalRendererData != null && universalRendererData.postProcessData == null)
                {
                    PostProcessData defaultPostProcess = FindDefaultPostProcessData();
                    if (defaultPostProcess != null)
                        universalRendererData.postProcessData = defaultPostProcess;
                    else
                        Debug.LogWarning("[Karachi URP] The package PostProcessData asset was not found. The renderer will be created without a project post-process resource reference.");
                }

                ConfigureAsset(asset, preset);
                AssetDatabase.CreateAsset(asset, path);
                if (string.IsNullOrEmpty(AssetDatabase.GetAssetPath(rendererData)))
                    AssetDatabase.AddObjectToAsset(rendererData, asset);
            }
            else
            {
                if (asset.rendererDataList.Length == 0 || asset.rendererDataList[0] == null)
                {
                    ScriptableRendererData rendererData =
                        asset.LoadBuiltinRendererData(RendererType.UniversalRenderer);
                    if (rendererData == null)
                        throw new InvalidOperationException("Existing URP asset has no usable renderer data: " + path);
                    if (string.IsNullOrEmpty(AssetDatabase.GetAssetPath(rendererData)))
                        AssetDatabase.AddObjectToAsset(rendererData, asset);
                }

                ConfigureAsset(asset, preset);
            }

            EnsureFirstRendererData(asset);
            EditorUtility.SetDirty(asset);
            return asset;
        }

        private static PostProcessData FindDefaultPostProcessData()
        {
            string[] guids = AssetDatabase.FindAssets(
                "t:PostProcessData",
                new[] { "Packages/com.unity.render-pipelines.universal" });
            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                PostProcessData data = AssetDatabase.LoadAssetAtPath<PostProcessData>(path);
                if (data != null)
                    return data;
            }
            return null;
        }

        private static void ConfigureAsset(UniversalRenderPipelineAsset asset, PipelinePreset preset)
        {
            asset.renderScale = preset.renderScale;
            asset.shadowDistance = preset.shadowDistance;
            asset.msaaSampleCount = preset.msaaSamples;
            asset.maxAdditionalLightsCount = preset.additionalLights;
            asset.shadowCascadeCount = preset.shadowCascades;
            asset.supportsHDR = false;
            asset.supportsCameraOpaqueTexture = false;
            asset.supportsCameraDepthTexture = false;
            asset.useSRPBatcher = true;
        }

        private static void AssignQualityAssets(
            UniversalRenderPipelineAsset low,
            UniversalRenderPipelineAsset medium,
            UniversalRenderPipelineAsset high,
            UniversalRenderPipelineAsset ultra)
        {
            string[] qualityNames = QualitySettings.names;
            if (qualityNames == null || qualityNames.Length == 0)
                throw new InvalidOperationException("Unity has no Quality levels configured.");

            int previousQuality = QualitySettings.GetQualityLevel();
            bool foundLow = false;
            bool foundMedium = false;
            bool foundHigh = false;
            bool foundUltra = false;

            for (int i = 0; i < qualityNames.Length; i++)
            {
                string name = qualityNames[i] ?? string.Empty;
                UniversalRenderPipelineAsset selected;
                if (name.IndexOf("ultra", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    selected = ultra;
                    foundUltra = true;
                }
                else if (name.IndexOf("high", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    selected = high;
                    foundHigh = true;
                }
                else if (name.IndexOf("medium", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    selected = medium;
                    foundMedium = true;
                }
                else
                {
                    selected = low;
                    foundLow = true;
                }

                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = selected;
            }

            QualitySettings.SetQualityLevel(previousQuality, false);
            if (!foundLow || !foundMedium || !foundHigh || !foundUltra)
                Debug.LogWarning("[Karachi URP] One or more named Low/Medium/High/Ultra Unity quality levels were not found. Existing quality levels were assigned by name/fallback; inspect Project Settings > Quality.");
        }

        private static int ConvertProjectMaterialsToUrpLit(Shader urpLit)
        {
            string[] guids = AssetDatabase.FindAssets("t:Material", new[] { "Assets/Karachi" });
            int converted = 0;

            for (int i = 0; i < guids.Length; i++)
            {
                string path = AssetDatabase.GUIDToAssetPath(guids[i]);
                Material material = AssetDatabase.LoadAssetAtPath<Material>(path);
                if (material == null || material.shader == null || material.shader == urpLit)
                    continue;

                string shaderName = material.shader.name;
                if (shaderName == "Standard (Specular setup)")
                {
                    Debug.LogWarning("[Karachi URP] Skipped specular-workflow material pending explicit conversion: " + path);
                    continue;
                }
                if (!IsSupportedBuiltInShader(shaderName))
                    continue;

                Color baseColor = material.HasProperty("_Color")
                    ? material.GetColor("_Color") : Color.white;
                Texture baseMap = material.HasProperty("_MainTex")
                    ? material.GetTexture("_MainTex") : null;
                Vector2 baseScale = material.HasProperty("_MainTex")
                    ? material.GetTextureScale("_MainTex") : Vector2.one;
                Vector2 baseOffset = material.HasProperty("_MainTex")
                    ? material.GetTextureOffset("_MainTex") : Vector2.zero;
                float metallic = material.HasProperty("_Metallic")
                    ? material.GetFloat("_Metallic") : 0f;
                float smoothness = material.HasProperty("_Glossiness")
                    ? material.GetFloat("_Glossiness") : 0.5f;
                Texture metallicMap = material.HasProperty("_MetallicGlossMap")
                    ? material.GetTexture("_MetallicGlossMap") : null;
                Texture normalMap = material.HasProperty("_BumpMap")
                    ? material.GetTexture("_BumpMap") : null;
                float normalScale = material.HasProperty("_BumpScale")
                    ? material.GetFloat("_BumpScale") : 1f;
                Texture occlusionMap = material.HasProperty("_OcclusionMap")
                    ? material.GetTexture("_OcclusionMap") : null;
                float occlusionStrength = material.HasProperty("_OcclusionStrength")
                    ? material.GetFloat("_OcclusionStrength") : 1f;
                Texture emissionMap = material.HasProperty("_EmissionMap")
                    ? material.GetTexture("_EmissionMap") : null;
                Color emissionColor = material.HasProperty("_EmissionColor")
                    ? material.GetColor("_EmissionColor") : Color.black;
                float cutoff = material.HasProperty("_Cutoff")
                    ? material.GetFloat("_Cutoff") : 0.5f;
                float mode = material.HasProperty("_Mode")
                    ? material.GetFloat("_Mode") : 0f;
                float cull = material.HasProperty("_Cull")
                    ? material.GetFloat("_Cull") : 2f;

                bool cutout = mode > 0.5f && mode < 1.5f ||
                    shaderName.IndexOf("Cutout", StringComparison.OrdinalIgnoreCase) >= 0;
                bool transparent = mode >= 1.5f ||
                    (shaderName.IndexOf("Transparent", StringComparison.OrdinalIgnoreCase) >= 0 && !cutout);
                float blendMode = transparent && mode >= 2.5f ? 1f : 0f;
                bool emissionEnabled = emissionMap != null || emissionColor.maxColorComponent > 0.001f;

                material.shader = urpLit;
                SetIfSupported(material, "_BaseColor", baseColor);
                SetIfSupported(material, "_BaseMap", baseMap);
                if (material.HasProperty("_BaseMap"))
                {
                    material.SetTextureScale("_BaseMap", baseScale);
                    material.SetTextureOffset("_BaseMap", baseOffset);
                }
                SetIfSupported(material, "_Metallic", metallic);
                SetIfSupported(material, "_Smoothness", smoothness);
                SetIfSupported(material, "_MetallicGlossMap", metallicMap);
                SetIfSupported(material, "_BumpMap", normalMap);
                SetIfSupported(material, "_BumpScale", normalScale);
                SetIfSupported(material, "_OcclusionMap", occlusionMap);
                SetIfSupported(material, "_OcclusionStrength", occlusionStrength);
                SetIfSupported(material, "_EmissionMap", emissionMap);
                SetIfSupported(material, "_EmissionColor", emissionColor);
                SetIfSupported(material, "_Cutoff", cutoff);
                SetIfSupported(material, "_Cull", cull);
                SetIfSupported(material, "_Surface", transparent ? 1f : 0f);
                SetIfSupported(material, "_Blend", blendMode);
                SetIfSupported(material, "_AlphaClip", cutout ? 1f : 0f);
                SetIfSupported(material, "_SrcBlend", transparent && blendMode < 0.5f
                    ? (float)BlendMode.SrcAlpha : (float)BlendMode.One);
                SetIfSupported(material, "_DstBlend", transparent ? (float)BlendMode.OneMinusSrcAlpha : (float)BlendMode.Zero);
                SetIfSupported(material, "_ZWrite", transparent ? 0f : 1f);

                material.DisableKeyword("_ALPHATEST_ON");
                material.DisableKeyword("_SURFACE_TYPE_TRANSPARENT");
                material.DisableKeyword("_ALPHAPREMULTIPLY_ON");
                material.DisableKeyword("_ALPHAMODULATE_ON");
                material.DisableKeyword("_EMISSION");
                material.DisableKeyword("_METALLICSPECGLOSSMAP");
                material.DisableKeyword("_NORMALMAP");
                material.DisableKeyword("_OCCLUSIONMAP");

                if (cutout) material.EnableKeyword("_ALPHATEST_ON");
                if (transparent) material.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                if (transparent && blendMode >= 0.5f) material.EnableKeyword("_ALPHAPREMULTIPLY_ON");
                if (emissionEnabled) material.EnableKeyword("_EMISSION");
                if (metallicMap != null) material.EnableKeyword("_METALLICSPECGLOSSMAP");
                if (normalMap != null) material.EnableKeyword("_NORMALMAP");
                if (occlusionMap != null) material.EnableKeyword("_OCCLUSIONMAP");

                material.SetOverrideTag("RenderType", cutout ? "TransparentCutout" : transparent ? "Transparent" : "Opaque");
                material.renderQueue = cutout ? (int)RenderQueue.AlphaTest : transparent ? (int)RenderQueue.Transparent : -1;
                EditorUtility.SetDirty(material);
                converted++;
            }

            return converted;
        }

        private static bool IsSupportedBuiltInShader(string shaderName)
        {
            return shaderName == "Standard" ||
                shaderName == "Legacy Shaders/Diffuse" ||
                shaderName == "Legacy Shaders/Transparent/Diffuse" ||
                shaderName == "Legacy Shaders/Transparent/Cutout" ||
                shaderName == "Legacy Shaders/VertexLit";
        }

        private static void SetIfSupported(Material material, string property, Color value)
        {
            if (material.HasProperty(property)) material.SetColor(property, value);
        }

        private static void SetIfSupported(Material material, string property, Texture value)
        {
            if (material.HasProperty(property)) material.SetTexture(property, value);
        }

        private static void SetIfSupported(Material material, string property, float value)
        {
            if (material.HasProperty(property)) material.SetFloat(property, value);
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