using UnityEditor;
using UnityEngine;

namespace Karachi.Editor
{
    /// <summary>Editor-only collider visualization. It never changes collider enabled state or physics layers.</summary>
    [InitializeOnLoad]
    public static class BuildingColliderDebug
    {
        private const string PreferenceKey = "Karachi.Buildings.ShowColliderDebug";
        private const string MenuPath = "Tools/Karachi/Buildings/Toggle Collider Debug";

        static BuildingColliderDebug()
        {
            EditorApplication.delayCall += SyncMenu;
        }

        [MenuItem(MenuPath)]
        private static void Toggle()
        {
            EditorPrefs.SetBool(PreferenceKey, !Enabled);
            SyncMenu();
            SceneView.RepaintAll();
            Debug.Log("[Karachi Buildings] Collider debug " + (Enabled ? "enabled." : "disabled.") +
                " This visualization does not alter collision state.");
        }

        [MenuItem(MenuPath, true)]
        private static bool ValidateToggle()
        {
            SyncMenu();
            return true;
        }

        private static bool Enabled => EditorPrefs.GetBool(PreferenceKey, false);

        private static void SyncMenu()
        {
            Menu.SetChecked(MenuPath, Enabled);
        }

        [DrawGizmo(GizmoType.Selected | GizmoType.NonSelected)]
        private static void DrawMeshCollider(MeshCollider collider, GizmoType gizmoType)
        {
            if (!Enabled || collider == null) return;
            if (collider.sharedMesh == null)
            {
                Gizmos.color = Color.magenta;
                Gizmos.DrawWireCube(collider.bounds.center, collider.bounds.size);
                return;
            }

            Gizmos.color = collider.enabled ? new Color(0.1f, 0.85f, 1f, 1f) : Color.red;
            Gizmos.DrawWireMesh(
                collider.sharedMesh,
                collider.transform.position,
                collider.transform.rotation,
                collider.transform.lossyScale);
        }

        [DrawGizmo(GizmoType.Selected | GizmoType.NonSelected)]
        private static void DrawBoxCollider(BoxCollider collider, GizmoType gizmoType)
        {
            if (!Enabled || collider == null) return;
            Gizmos.color = collider.enabled ? new Color(1f, 0.72f, 0.15f, 1f) : Color.red;
            Matrix4x4 previous = Gizmos.matrix;
            Gizmos.matrix = collider.transform.localToWorldMatrix;
            Gizmos.DrawWireCube(collider.center, collider.size);
            Gizmos.matrix = previous;
        }
    }
}
