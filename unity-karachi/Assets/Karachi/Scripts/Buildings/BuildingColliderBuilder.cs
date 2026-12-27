using UnityEngine;

namespace Karachi.Buildings
{
    /// <summary>Dedicated collision-mesh entry point; collision topology is independent of render materials and LODs.</summary>
    public static class BuildingColliderBuilder
    {
        public static Mesh Build(BuildingGeometry geometry, string meshName, BuildingBuildReport report = null)
        {
            return BuildingMeshBuilder.BuildCollisionMesh(geometry, meshName, report);
        }
    }
}
