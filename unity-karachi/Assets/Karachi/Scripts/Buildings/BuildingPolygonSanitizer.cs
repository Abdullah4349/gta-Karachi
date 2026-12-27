using System;
using System.Collections.Generic;
using UnityEngine;

namespace Karachi.Buildings
{
    /// <summary>
    /// Sanitizes polygon topology before mesh generation. It deliberately rejects invalid
    /// geometry instead of replacing an OSM footprint with an approximate box.
    /// </summary>
    public static class BuildingPolygonSanitizer
    {
        // Keep sub-5cm geographic edges when they carry real topology; WorldGeoScale is 0.20.
        private const float DuplicateEpsilonSq = 0.000001f;
        private const float AreaEpsilon = 0.02f;
        private const float CollinearEpsilon = 0.001f;

        public static bool TrySanitize(BuildingGeometry source, out BuildingGeometry clean, BuildingBuildReport report = null)
        {
            clean = null;
            if (source == null || source.Parts == null || source.Parts.Count == 0)
            {
                report?.Add(new BuildingDiagnostic(source?.Id, "GEOMETRY_EMPTY", "Building has no polygon parts.", BuildingDiagnosticSeverity.Error));
                return false;
            }

            var result = new BuildingGeometry
            {
                Id = source.Id,
                Category = source.Category,
                RoofType = source.RoofType,
                BaseY = source.BaseY,
                Height = source.Height,
                MinHeight = source.MinHeight,
                RoofHeight = source.RoofHeight
            };

            if (!IsFinite(source.Height) || !IsFinite(source.BaseY) ||
                !IsFinite(source.MinHeight) || !IsFinite(source.RoofHeight) ||
                source.Height <= source.MinHeight + 0.05f)
            {
                Add(report, source.Id, "GEOMETRY_HEIGHT_INVALID",
                    "Building height, base, minimum-height and roof-height values must be finite, and total height must exceed min_height.");
                if (report != null) report.RejectedFeatures++;
                return false;
            }
            if (report != null)
            {
                report.InputParts += source.Parts.Count;
                for (int i = 0; i < source.Parts.Count; i++)
                    if (source.Parts[i] != null && source.Parts[i].Holes != null)
                        report.InputHoles += source.Parts[i].Holes.Count;
            }
            Bounds bounds = new Bounds();
            bool hasBounds = false;

            for (int i = 0; i < source.Parts.Count; i++)
            {
                var input = source.Parts[i];
                if (input == null)
                {
                    Add(report, source.Id, "GEOMETRY_PART_NULL", "Null multipart component was rejected.");
                    if (report != null) report.RejectedFeatures++;
                    return false;
                }

                var part = new BuildingPolygonPart();
                if (!TryCleanRing(input.Outer, true, out var outer, out string outerError))
                {
                    Add(report, source.Id, "GEOMETRY_OUTER_INVALID", "Part " + i + ": " + outerError);
                    if (report != null) report.RejectedFeatures++;
                    return false;
                }
                part.Outer.AddRange(outer);

                bool holesValid = true;
                for (int h = 0; input.Holes != null && h < input.Holes.Count; h++)
                {
                    if (!TryCleanRing(input.Holes[h], false, out var hole, out string holeError))
                    {
                        Add(report, source.Id, "GEOMETRY_HOLE_INVALID", "Part " + i + ", hole " + h + ": " + holeError);
                        holesValid = false;
                        break;
                    }
                    if (!RingInsideOuter(hole, outer) || RingsIntersect(hole, outer))
                    {
                        Add(report, source.Id, "GEOMETRY_HOLE_OUTSIDE", "Part " + i + ", hole " + h + " is not fully contained by its exterior ring.");
                        holesValid = false;
                        break;
                    }
                    for (int previous = 0; previous < part.Holes.Count; previous++)
                    {
                        if (RingsIntersect(hole, part.Holes[previous]) ||
                            PointInRing(hole[0], part.Holes[previous]) ||
                            PointInRing(part.Holes[previous][0], hole))
                        {
                            Add(report, source.Id, "GEOMETRY_HOLES_OVERLAP", "Part " + i + " contains overlapping or nested courtyard rings.");
                            holesValid = false;
                            break;
                        }
                    }
                    if (!holesValid) break;
                    part.Holes.Add(hole);
                }

                if (!holesValid)
                {
                    if (report != null) report.RejectedFeatures++;
                    return false;
                }

                for (int previous = 0; previous < result.Parts.Count; previous++)
                {
                    IList<Vector2> previousOuter = result.Parts[previous].Outer;
                    if (RingsIntersect(part.Outer, previousOuter) ||
                        PointInRing(part.Outer[0], previousOuter) ||
                        PointInRing(previousOuter[0], part.Outer))
                    {
                        Add(report, source.Id, "GEOMETRY_PARTS_OVERLAP",
                            "Multipart component " + i + " overlaps or contains an earlier exterior component.");
                        if (report != null) report.RejectedFeatures++;
                        return false;
                    }
                }

                result.Parts.Add(part);
                for (int p = 0; p < part.Outer.Count; p++)
                {
                    Vector2 v = part.Outer[p];
                    var world = new Vector3(v.x, result.BaseY, v.y);
                    if (!hasBounds) { bounds = new Bounds(world, Vector3.zero); hasBounds = true; }
                    else bounds.Encapsulate(world);
                }
            }

            if (report != null)
            {
                // Feature acceptance is recorded only after mesh generation succeeds.
                report.AcceptedParts += result.Parts.Count;
                for (int i = 0; i < result.Parts.Count; i++)
                    report.AcceptedHoles += result.Parts[i].Holes.Count;
            }
            if (result.Parts.Count == 0) return false;
            result.Bounds = hasBounds ? bounds : new Bounds();
            clean = result;
            return true;
        }

        public static bool TryCleanRing(IList<Vector2> input, bool clockwise, out List<Vector2> output, out string error)
        {
            output = new List<Vector2>();
            error = null;
            if (input == null || input.Count < 3)
            {
                error = "Ring has fewer than three points.";
                return false;
            }

            for (int i = 0; i < input.Count; i++)
            {
                Vector2 point = input[i];
                if (!IsFinite(point.x) || !IsFinite(point.y))
                {
                    error = "Ring contains a non-finite coordinate.";
                    return false;
                }
                if (output.Count == 0 || (output[output.Count - 1] - point).sqrMagnitude > DuplicateEpsilonSq)
                    output.Add(point);
            }
            if (output.Count > 2 && (output[0] - output[output.Count - 1]).sqrMagnitude <= DuplicateEpsilonSq)
                output.RemoveAt(output.Count - 1);

            bool changed = true;
            while (changed && output.Count >= 3)
            {
                changed = false;
                for (int i = 0; i < output.Count; i++)
                {
                    Vector2 a = output[(i + output.Count - 1) % output.Count];
                    Vector2 b = output[i];
                    Vector2 c = output[(i + 1) % output.Count];
                    float cross = Cross(b - a, c - b);
                    float scale = Mathf.Max(1f, (b - a).magnitude + (c - b).magnitude);
                    if ((b - a).sqrMagnitude <= DuplicateEpsilonSq ||
                        Mathf.Abs(cross) <= CollinearEpsilon * scale)
                    {
                        output.RemoveAt(i);
                        changed = true;
                        break;
                    }
                }
            }

            if (output.Count < 3)
            {
                error = "Ring collapsed after duplicate/collinear cleanup.";
                return false;
            }
            float area = SignedArea(output);
            if (Mathf.Abs(area) < AreaEpsilon)
            {
                error = "Ring area is degenerate.";
                return false;
            }
            if (HasSelfIntersection(output))
            {
                error = "Ring is self-intersecting.";
                return false;
            }

            // In Unity XZ, clockwise outer rings produce +Y-facing roof triangles.
            bool isClockwise = area < 0f;
            if (isClockwise != clockwise) output.Reverse();
            return true;
        }

        public static float SignedArea(IList<Vector2> ring)
        {
            float twice = 0f;
            for (int i = 0; i < ring.Count; i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[(i + 1) % ring.Count];
                twice += a.x * b.y - b.x * a.y;
            }
            return twice * 0.5f;
        }

        public static bool HasSelfIntersection(IList<Vector2> ring)
        {
            int count = ring.Count;
            for (int i = 0; i < count; i++)
            {
                Vector2 a = ring[i];
                Vector2 b = ring[(i + 1) % count];
                for (int j = i + 1; j < count; j++)
                {
                    if (j == i || j == (i + 1) % count || (j + 1) % count == i) continue;
                    Vector2 c = ring[j];
                    Vector2 d = ring[(j + 1) % count];
                    if (SegmentIntersects(a, b, c, d)) return true;
                }
            }
            return false;
        }

        public static bool RingsIntersect(IList<Vector2> a, IList<Vector2> b)
        {
            for (int i = 0; i < a.Count; i++)
                for (int j = 0; j < b.Count; j++)
                    if (SegmentIntersects(a[i], a[(i + 1) % a.Count], b[j], b[(j + 1) % b.Count]))
                        return true;
            return false;
        }

        public static bool PointInRing(Vector2 point, IList<Vector2> ring)
        {
            bool inside = false;
            for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
            {
                Vector2 a = ring[i], b = ring[j];
                bool crosses = ((a.y > point.y) != (b.y > point.y)) &&
                    (point.x < (b.x - a.x) * (point.y - a.y) / ((b.y - a.y) == 0f ? 0.000001f : (b.y - a.y)) + a.x);
                if (crosses) inside = !inside;
            }
            return inside;
        }

        private static bool RingInsideOuter(IList<Vector2> inner, IList<Vector2> outer)
        {
            for (int i = 0; i < inner.Count; i++)
                if (!PointInRing(inner[i], outer)) return false;
            return true;
        }

        public static bool SegmentIntersects(Vector2 a, Vector2 b, Vector2 c, Vector2 d)
        {
            float abC = Cross(b - a, c - a);
            float abD = Cross(b - a, d - a);
            float cdA = Cross(d - c, a - c);
            float cdB = Cross(d - c, b - c);
            const float eps = 0.0001f;

            bool properCrossing =
                ((abC > eps && abD < -eps) || (abC < -eps && abD > eps)) &&
                ((cdA > eps && cdB < -eps) || (cdA < -eps && cdB > eps));
            if (properCrossing) return true;

            // Treat non-adjacent endpoint contact and collinear overlap as invalid topology too.
            return (Mathf.Abs(abC) <= eps && OnSegment(a, b, c, eps)) ||
                (Mathf.Abs(abD) <= eps && OnSegment(a, b, d, eps)) ||
                (Mathf.Abs(cdA) <= eps && OnSegment(c, d, a, eps)) ||
                (Mathf.Abs(cdB) <= eps && OnSegment(c, d, b, eps));
        }

        private static bool OnSegment(Vector2 a, Vector2 b, Vector2 point, float epsilon)
        {
            return point.x >= Mathf.Min(a.x, b.x) - epsilon &&
                point.x <= Mathf.Max(a.x, b.x) + epsilon &&
                point.y >= Mathf.Min(a.y, b.y) - epsilon &&
                point.y <= Mathf.Max(a.y, b.y) + epsilon;
        }

        private static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
        private static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);

        private static void Add(BuildingBuildReport report, string id, string code, string message)
        {
            report?.Add(new BuildingDiagnostic(id, code, message, BuildingDiagnosticSeverity.Error));
        }
    }
}
