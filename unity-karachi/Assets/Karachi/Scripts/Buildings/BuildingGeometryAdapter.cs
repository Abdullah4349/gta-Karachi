using System;
using System.Collections.Generic;
using Karachi.Core;
using Karachi.GeoOsm;
using UnityEngine;

namespace Karachi.Buildings
{
    /// <summary>Converts persisted OSM coordinates and source-metre dimensions into the building runtime contract.</summary>
    public static class BuildingGeometryAdapter
    {
        public static bool TryConvert(OsmBuilding source, out BuildingGeometry geometry, BuildingBuildReport report = null)
        {
            geometry = null;
            if (source == null)
            {
                report?.Add(new BuildingDiagnostic("<null>", "BUILDING_NULL", "OSM building record is null.", BuildingDiagnosticSeverity.Error));
                return false;
            }

            float scale = GeoProjection.WorldGeoScale;
            // Legacy sector JSON stored h in already-projected Unity units and the previous
            // baker extruded it directly. Do not scale that fallback a second time.
            float sourceHeight = source.heightMeters > 0f
                ? source.heightMeters
                : Mathf.Max(0.5f, source.h / scale);
            float height = sourceHeight * scale;
            if (!IsFinite(height) || height <= 0.05f)
            {
                report?.Add(new BuildingDiagnostic(source.id, "BUILDING_HEIGHT_INVALID", "Height is not finite or is too small after applying WorldGeoScale.", BuildingDiagnosticSeverity.Error));
                return false;
            }

            var roofType = ParseRoof(source.roofShape);
            float roofHeight = Mathf.Clamp(source.roofHeightMeters * scale, 0f, height);
            if (roofType != BuildingRoofType.Flat && roofType != BuildingRoofType.Unknown && roofHeight <= 0.02f)
                roofHeight = Mathf.Min(1.2f, Mathf.Max(0.35f, height * 0.12f));

            var result = new BuildingGeometry
            {
                Id = source.id,
                Category = ParseCategory(source.buildingType, source.styleHint),
                RoofType = roofType,
                BaseY = Mathf.Max(-100f, source.baseElevationMeters * scale),
                Height = height,
                MinHeight = Mathf.Clamp(source.minHeightMeters * scale, 0f, height),
                RoofHeight = Mathf.Clamp(roofHeight, 0f, height * 0.4f)
            };

            if (source.parts != null && source.parts.Count > 0)
            {
                for (int i = 0; i < source.parts.Count; i++)
                {
                    var part = source.parts[i];
                    if (part == null)
                    {
                        report?.Add(new BuildingDiagnostic(source.id, "BUILDING_PART_NULL",
                            "Multipart building contains a null component.", BuildingDiagnosticSeverity.Error));
                        return false;
                    }
                    var converted = new BuildingPolygonPart();
                    CopyRing(part.outer, converted.Outer);
                    if (part.holes != null)
                    {
                        for (int h = 0; h < part.holes.Count; h++)
                        {
                            var hole = part.holes[h];
                            if (hole == null)
                            {
                                report?.Add(new BuildingDiagnostic(source.id, "BUILDING_HOLE_NULL",
                                    "Building part contains a null courtyard record.", BuildingDiagnosticSeverity.Error));
                                return false;
                            }
                            var points = new List<Vector2>();
                            CopyRing(hole.points, points);
                            converted.Holes.Add(points);
                        }
                    }
                    result.Parts.Add(converted);
                }
            }
            else
            {
                var legacy = new BuildingPolygonPart();
                CopyRing(source.polygon, legacy.Outer);
                if (legacy.Outer.Count > 0) result.Parts.Add(legacy);
            }

            if (result.Parts.Count == 0)
            {
                report?.Add(new BuildingDiagnostic(source.id, "BUILDING_NO_FOOTPRINT", "No supported exterior ring was present.", BuildingDiagnosticSeverity.Error));
                return false;
            }

            var bounds = new Bounds();
            bool hasBounds = false;
            foreach (var part in result.Parts)
            {
                foreach (var point in part.Outer)
                {
                    var p = new Vector3(point.x, result.BaseY, point.y);
                    if (!hasBounds) { bounds = new Bounds(p, Vector3.zero); hasBounds = true; }
                    else bounds.Encapsulate(p);
                }
            }
            result.Bounds = hasBounds ? bounds : new Bounds();
            geometry = result;
            return true;
        }

        private static void CopyRing(IList<OsmPoint2D> source, List<Vector2> destination)
        {
            destination.Clear();
            if (source == null) return;
            for (int i = 0; i < source.Count; i++)
            {
                var point = source[i];
                if (point == null) continue;
                // Sector JSON is source Three.js (+Z south). Convert to Unity (+Z north) once.
                destination.Add(new Vector2(point.x, -point.z));
            }
        }

        private static BuildingCategory ParseCategory(string buildingType, string styleHint)
        {
            string value = (buildingType ?? string.Empty).ToLowerInvariant();
            string style = (styleHint ?? string.Empty).ToLowerInvariant();
            if (value.Contains("industrial") || value.Contains("warehouse") || value.Contains("factory") || style == "industrial")
                return BuildingCategory.Industrial;
            if (value.Contains("commercial") || value.Contains("retail") || value.Contains("office") ||
                value.Contains("hotel") || value.Contains("shop") || style == "commercial")
                return BuildingCategory.Commercial;
            if (value.Contains("mosque") || value.Contains("church") || value.Contains("temple") ||
                value.Contains("school") || value.Contains("hospital") || value.Contains("civic") ||
                value.Contains("monument") || style == "colonial")
                return BuildingCategory.Landmarks;
            return BuildingCategory.Residential;
        }

        private static BuildingRoofType ParseRoof(string roofShape)
        {
            switch ((roofShape ?? string.Empty).ToLowerInvariant())
            {
                case "gabled": return BuildingRoofType.Gabled;
                case "hipped": return BuildingRoofType.Hipped;
                case "pitched": return BuildingRoofType.Pitched;
                case "flat":
                case "terrace":
                case "": return BuildingRoofType.Flat;
                default: return BuildingRoofType.Unknown;
            }
        }

        private static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);
    }
}
