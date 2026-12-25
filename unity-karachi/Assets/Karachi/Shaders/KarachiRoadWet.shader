Shader "Karachi/URP/RoadWetAsphalt"
{
    Properties
    {
        _BaseMap ("Asphalt Albedo", 2D) = "white" {}
        _BaseColor ("Base Tint", Color) = (0.28, 0.29, 0.31, 1)
        _DrySmoothness ("Dry Smoothness", Range(0, 1)) = 0.18
        _WetSmoothness ("Wet Smoothness", Range(0, 1)) = 0.86
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }

        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode"="UniversalForward" }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            struct Attributes { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionHCS : SV_POSITION; float3 worldPos : TEXCOORD0; float3 normalWS : TEXCOORD1; float2 uv : TEXCOORD2; };

            TEXTURE2D(_BaseMap); SAMPLER(sampler_BaseMap);
            float _KarachiRainWetness;

            CBUFFER_START(UnityPerMaterial)
                float4 _BaseMap_ST;
                float4 _BaseColor;
                float _DrySmoothness;
                float _WetSmoothness;
            CBUFFER_END

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                OUT.worldPos = TransformObjectToWorld(IN.positionOS.xyz);
                OUT.normalWS = TransformObjectToWorldNormal(IN.normalOS);
                OUT.uv = TRANSFORM_TEX(IN.uv, _BaseMap);
                OUT.positionHCS = TransformWorldToHClip(OUT.worldPos);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                half4 tex = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, IN.uv) * _BaseColor;
                float wet = saturate(_KarachiRainWetness);
                half3 albedo = tex.rgb * lerp(1.0, 0.58, wet);
                float smooth = lerp(_DrySmoothness, _WetSmoothness, wet);

                Light sun = GetMainLight();
                float3 N = normalize(IN.normalWS);
                float3 V = normalize(_WorldSpaceCameraPos - IN.worldPos);
                float3 H = normalize(sun.direction + V);
                float ndl = saturate(dot(N, sun.direction));
                float spec = pow(saturate(dot(N, H)), lerp(12.0, 96.0, smooth)) * lerp(0.05, 0.75, wet);

                half3 color = albedo * (sun.color * ndl + 0.32) + sun.color * spec;
                return half4(color, 1.0);
            }
            ENDHLSL
        }
    }
}
