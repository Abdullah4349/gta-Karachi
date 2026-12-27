using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Sets the known game product name without inventing a legal company name or bundle ID.</summary>
    public static class KarachiProjectIdentitySetup
    {
        [MenuItem("Tools/Karachi/Stage 6/Set Product Name to Karachi Streets")]
        public static void SetProductName()
        {
            PlayerSettings.productName = "Karachi Streets";
            Debug.Log("[Karachi Identity] Product name set to Karachi Streets. Company name and Android application identifier were left unchanged because they must be chosen by the project owner.");
            EditorUtility.DisplayDialog(
                "Product Name Set",
                "Product name is now Karachi Streets. Before store release, set your developer/company name and a reverse-domain Android package identifier you control under Project Settings > Player > Identification.",
                "OK");
        }
    }
}