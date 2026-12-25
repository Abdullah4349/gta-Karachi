Shader "Karachi/URP/CoastalWater"
{
    Properties
    {
        _ShallowColor ("Shallow Color", Color) = (0.08, 0.56, 0.62, 0.85)
        _DeepColor ("Deep Color", Color) = (0.03, 0.16, 0.28, 0.96)
        _FoamColor ("Foam Color", Color) = (0.94, 0.97, 1.0, 1.0)
        _Smoothness ("Smoothness", Range(0, 1)) = 0.92
        _Chop ("Wave Chop", Range(0.2, 2.5)) = 1.0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Transparent" "Queue"="Transparent" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off

        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionHCS : SV_POSITION; float3 worldPos : TEXCOORD0; float waveH : TEXCOORD1; };

            CBUFFER_START(UnityPerMaterial)
                float4 _ShallowColor;
                float4 _DeepColor;
                float4 _FoamColor;
                float _Smoothness;
                float _Chop;
            CBUFFER_END

            float SampleKarachiWave(float x, float z, float t, float chop)
            {
                float w1 = sin(x * 0.085 + z * 0.045 + t * 1.15) * 0.14;
                float w2 = sin(x * -0.055 + z * 0.115 + t * 1.48) * 0.09;
                float w3 = sin(x * 0.18 - z * 0.14 + t * 2.10) * 0.045;
                return (w1 + w2 + w3) * chop;
            }

            Varyings vert(Attributes IN)
            {
                Varyings OUT;
                float3 wp = TransformObjectToWorld(IN.positionOS.xyz);
                float h = SampleKarachiWave(wp.x, wp.z, _Time.y, _Chop);
                wp.y += h;
                OUT.worldPos = wp;
                OUT.waveH = h;
                OUT.positionHCS = TransformWorldToHClip(wp);
                return OUT;
            }

            half4 frag(Varyings IN) : SV_Target
            {
                float3 viewDir = normalize(_WorldSpaceCameraPos - IN.worldPos);
                float eps = 0.35;
                float hL = SampleKarachiWave(IN.worldPos.x - eps, IN.worldPos.z, _Time.y, _Chop);
                float hR = SampleKarachiWave(IN.worldPos.x + eps, IN.worldPos.z, _Time.y, _Chop);
                float hD = SampleKarachiWave(IN.worldPos.x, IN.worldPos.z - eps, _Time.y, _Chop);
                float hU = SampleKarachiWave(IN.worldPos.x, IN.worldPos.z + eps, _Time.y, _Chop);
                float3 n = normalize(float3(hL - hR, 2.0 * eps, hD - hU));

                float fresnel = pow(1.0 - saturate(dot(n, viewDir)), 3.0);
                float crestFoam = smoothstep(0.16, 0.27, IN.waveH);
                half4 col = lerp(_ShallowColor, _DeepColor, saturate(fresnel * 0.85 + 0.25));
                col.rgb = lerp(col.rgb, _FoamColor.rgb, crestFoam * 0.65);
                col.rgb += fresnel * 0.14;
                return col;
            }
            ENDHLSL
        }
    }
}
