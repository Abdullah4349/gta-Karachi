using System;
using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Buildings
{
    /// <summary>Stable visual/organizational classification for generated building groups.</summary>
    public enum BuildingCategory
    {
        Residential = 0,
        Commercial = 1,
        Industrial = 2,
        Landmarks = 3
    }

    public enum BuildingRoofType
    {
        Flat = 0,
        Pitched = 1,
        Hipped = 2,
        Gabled = 3,
        Unknown = 255
    }

    /// <summary>
    /// Runtime geometry contract after OSM projection and before validation.
    /// Every point is expressed in Unity world XZ (+X east, +Z north), never sector-local.
    /// </summary>
    public sealed class BuildingGeometry
    {
        public string Id { get; set; }
        public BuildingCategory Category { get; set; }
        public BuildingRoofType RoofType { get; set; }
        public float BaseY { get; set; }
        public float Height { get; set; }
        public float MinHeight { get; set; }
        public float RoofHeight { get; set; }
        public Bounds Bounds { get; set; }
        public List<BuildingPolygonPart> Parts { get; } = new List<BuildingPolygonPart>();

        public bool IsUsable => Parts.Count > 0 && Height > 0.05f;
    }

    /// <summary>A disconnected connected-component solid, with optional interior courtyard loops.</summary>
    public sealed class BuildingPolygonPart
    {
        public List<Vector2> Outer { get; } = new List<Vector2>();
        public List<List<Vector2>> Holes { get; } = new List<List<Vector2>>();
    }

    public enum BuildingDiagnosticSeverity
    {
        Info = 0,
        Warning = 1,
        Error = 2
    }

    /// <summary>Structured feature diagnostic; callers decide how to aggregate/log it.</summary>
    public sealed class BuildingDiagnostic
    {
        public string FeatureId { get; }
        public string Code { get; }
        public string Message { get; }
        public BuildingDiagnosticSeverity Severity { get; }

        public BuildingDiagnostic(
            string featureId,
            string code,
            string message,
            BuildingDiagnosticSeverity severity)
        {
            FeatureId = string.IsNullOrEmpty(featureId) ? "<unknown>" : featureId;
            Code = string.IsNullOrEmpty(code) ? "BUILDING_UNKNOWN" : code;
            Message = message ?? string.Empty;
            Severity = severity;
        }

        public override string ToString() => $"[{Severity}] {Code} ({FeatureId}): {Message}";
    }

    /// <summary>Per-bake counters and diagnostics; no scene objects or Unity Editor dependencies.</summary>
    public sealed class BuildingBuildReport
    {
        public int InputFeatures { get; internal set; }
        public int AcceptedFeatures { get; internal set; }
        public int RejectedFeatures { get; internal set; }
        public int InputParts { get; internal set; }
        public int AcceptedParts { get; internal set; }
        public int InputHoles { get; internal set; }
        public int AcceptedHoles { get; internal set; }
        public int RenderVertices { get; internal set; }
        public int CollisionVertices { get; internal set; }
        public readonly List<BuildingDiagnostic> Diagnostics = new List<BuildingDiagnostic>();

        public void Add(BuildingDiagnostic diagnostic)
        {
            if (diagnostic != null) Diagnostics.Add(diagnostic);
        }
    }
}
