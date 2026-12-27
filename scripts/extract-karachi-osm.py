#!/usr/bin/env python3
"""
Extract Greater Karachi OSM data from a Geofabrik Pakistan PBF using the
seven OpenStreetMap district boundary polygons committed with this project.

Requires:
  - osmium-tool (CLI)
  - Python packages: osmium, shapely

Example:
  python scripts/extract-karachi-osm.py \
    --out-json build/karachi-division.osm.ndjson \
    --work-dir build/osm-work

The output is OSM-derived JSON consumed by scripts/build-karachi-osm.mjs.
The script downloads the public Geofabrik PBF only when --pbf is not supplied.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_PBF_URL = "https://download.geofabrik.de/asia/pakistan-latest.osm.pbf"
EXPECTED_DISTRICTS = {
    "west": 16347667,
    "central": 16349281,
    "east": 16350242,
    "korangi": 16350632,
    "south": 16350836,
    "keamari": 16351022,
    "malir": 16351916,
}

POI_TAG_KEYS = (
    "amenity", "historic", "tourism", "shop", "railway",
    "public_transport", "leisure", "man_made", "aeroway",
    "healthcare", "office", "craft", "emergency", "place",
)

def run(command: list[str]) -> None:
    print("+", " ".join(command), flush=True)
    subprocess.run(command, check=True)

def download_file(url: str, destination: Path) -> str | None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "KarachiStreetsOSMBuilder/1.0 (ODbL map-data build)"},
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        modified = response.headers.get("Last-Modified")
        total = response.headers.get("Content-Length")
        length = int(total) if total and total.isdigit() else None
        received = 0
        with destination.open("wb") as output:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                output.write(chunk)
                received += len(chunk)
                if length:
                    print(f"  downloaded {received / length:.0%}", end="\r", flush=True)
    print(f"  saved {destination} ({destination.stat().st_size:,} bytes)")
    return modified

def verify_md5(pbf_path: Path, md5_url: str) -> str:
    request = urllib.request.Request(
        md5_url,
        headers={"User-Agent": "KarachiStreetsOSMBuilder/1.0"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            sidecar = response.read(4096).decode("utf-8", errors="replace")
    except Exception as error:
        raise RuntimeError(f"Could not retrieve Geofabrik MD5 sidecar: {error}") from error

    match = re.search(r"\b([0-9a-fA-F]{32})\b", sidecar)
    if not match:
        raise RuntimeError(f"Unrecognized MD5 sidecar contents: {sidecar!r}")

    expected = match.group(1).lower()
    digest = hashlib.md5()
    with pbf_path.open("rb") as source:
        for chunk in iter(lambda: source.read(4 * 1024 * 1024), b""):
            digest.update(chunk)
    actual = digest.hexdigest()
    if actual != expected:
        raise RuntimeError(f"PBF MD5 mismatch: expected {expected}, got {actual}")
    print(f"  MD5 verified: {actual}")
    return actual

def load_union_boundary(boundary_path: Path, output_path: Path) -> dict[str, Any]:
    try:
        from shapely.geometry import mapping, shape
        from shapely.ops import unary_union
    except ImportError as error:
        raise RuntimeError("Install Shapely first: python -m pip install shapely") from error

    data = json.loads(boundary_path.read_text(encoding="utf-8"))
    features = data.get("features", [])
    found: dict[str, Any] = {}
    geometries = []

    for feature in features:
        props = feature.get("properties") or {}
        key = str(props.get("id") or feature.get("id") or "").lower()
        relation_id = int(props.get("osmRelation") or 0)
        if key not in EXPECTED_DISTRICTS:
            continue
        if relation_id != EXPECTED_DISTRICTS[key]:
            raise RuntimeError(
                f"Boundary relation mismatch for {key}: expected "
                f"{EXPECTED_DISTRICTS[key]}, got {relation_id}."
            )
        geometry = shape(feature["geometry"])
        if geometry.is_empty:
            raise RuntimeError(f"Boundary geometry for {key} is empty.")
        if not geometry.is_valid:
            geometry = geometry.buffer(0)
        if geometry.is_empty or not geometry.is_valid:
            raise RuntimeError(f"Boundary geometry for {key} could not be repaired.")
        found[key] = relation_id
        geometries.append(geometry)

    missing = sorted(set(EXPECTED_DISTRICTS) - set(found))
    if missing:
        raise RuntimeError(f"Boundary file is missing districts: {', '.join(missing)}")

    merged = unary_union(geometries)
    if merged.is_empty or not merged.is_valid:
        raise RuntimeError("Union of the seven OSM district polygons is invalid.")

    union_feature = {
        "type": "Feature",
        "properties": {
            "name": "Greater Karachi OSM district union",
            "source": "OpenStreetMap contributors",
            "license": "ODbL 1.0",
            "boundarySnapshot": data.get("metadata", {}).get("snapshot"),
            "districtRelations": found,
        },
        "geometry": mapping(merged),
    }
    collection = {
        "type": "FeatureCollection",
        "features": [union_feature],
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(collection, separators=(",", ":")), encoding="utf-8")

    bounds = merged.bounds
    print(
        "Boundary union: "
        f"{len(found)} districts; bounds W={bounds[0]:.6f}, S={bounds[1]:.6f}, "
        f"E={bounds[2]:.6f}, N={bounds[3]:.6f}"
    )
    return {
        "districtRelations": found,
        "districtCount": len(found),
        "boundarySnapshot": data.get("metadata", {}).get("snapshot"),
        "boundarySource": data.get("metadata", {}).get("source", "OpenStreetMap contributors"),
        "boundaryLicense": data.get("metadata", {}).get("license", "ODbL 1.0"),
        "bounds": {
            "west": bounds[0], "south": bounds[1],
            "east": bounds[2], "north": bounds[3],
        },
    }

def tags_dict(tags: Any) -> dict[str, str]:
    return {tag.k: tag.v for tag in tags}

def relevant_way(tags: dict[str, str]) -> bool:
    named_poi = bool(tags.get("name") or tags.get("name:en")) and any(
        tags.get(key) for key in POI_TAG_KEYS
    )
    if named_poi:
        return True
    if "highway" in tags:
        return True
    if "railway" in tags:
        return True
    if tags.get("natural") in {"coastline", "water"}:
        return True
    if tags.get("waterway") in {
        "river", "stream", "canal", "drain", "ditch",
        "tidal_channel", "riverbank",
    }:
        return True
    if "building" in tags or "building:part" in tags:
        return True
    if tags.get("leisure") in {"park", "garden", "playground"}:
        return True
    if tags.get("landuse") in {
        "grass", "recreation_ground", "forest", "meadow",
        "industrial", "commercial", "residential", "retail",
    }:
        return True
    return False

def coords_from_way(way: Any) -> list[dict[str, float]]:
    points: list[dict[str, float]] = []
    for node in way.nodes:
        if not node.location.valid():
            continue
        points.append({"lat": float(node.lat), "lon": float(node.lon)})
    return points

def is_polygon_feature(tags: dict[str, str]) -> bool:
    return (
        "building" in tags
        or "building:part" in tags
        or tags.get("leisure") in {"park", "garden", "playground"}
        or tags.get("landuse") in {
            "grass", "recreation_ground", "forest", "meadow", "basin",
            "industrial", "commercial", "residential", "retail", "port",
            "railway", "quarry", "cemetery", "allotments", "farmland",
        }
        or tags.get("natural") in {"water", "wetland"}
        or tags.get("waterway") == "riverbank"
        or "water" in tags
        or tags.get("area") == "yes"
    )


def line_parts(geometry: Any) -> list[Any]:
    if geometry.is_empty:
        return []
    if geometry.geom_type == "LineString":
        return [geometry]
    if geometry.geom_type in {"MultiLineString", "GeometryCollection"}:
        parts: list[Any] = []
        for child in geometry.geoms:
            parts.extend(line_parts(child))
        return parts
    return []


def polygon_parts(geometry: Any) -> list[Any]:
    if geometry.is_empty:
        return []
    if geometry.geom_type == "Polygon":
        return [geometry]
    if geometry.geom_type in {"MultiPolygon", "GeometryCollection"}:
        parts: list[Any] = []
        for child in geometry.geoms:
            parts.extend(polygon_parts(child))
        return parts
    return []


def piece_osm_id(source_id: int, piece_index: int) -> int:
    if piece_index == 0:
        return int(source_id)
    return -((abs(int(source_id)) * 1000) + piece_index + 1)


def polygon_has_valid_courtyards(polygon: Any) -> bool:
    """Require every interior ring to be strictly contained by its exterior shell."""
    from shapely.geometry import Polygon

    if polygon.is_empty or not polygon.is_valid:
        return False
    shell = Polygon(polygon.exterior)
    if shell.is_empty or not shell.is_valid:
        return False
    for interior in polygon.interiors:
        hole = Polygon(interior)
        if hole.is_empty or not hole.is_valid or not shell.contains(hole):
            return False
    return True


def repair_clipped_polygons(geometry: Any, stats: dict[str, int]) -> list[Any]:
    """Repair clip-created shell/hole contacts with GEOS buffer(0), or reject the feature."""
    from shapely.geometry import Polygon

    candidate = geometry
    if candidate.is_empty:
        return []
    if not candidate.is_valid:
        stats["polygonTopologyRepairAttempts"] += 1
        candidate = candidate.buffer(0)
    if candidate.is_empty or not candidate.is_valid:
        stats["polygonTopologyRejected"] += 1
        return []

    repaired_parts: list[Any] = []
    for part in polygon_parts(candidate):
        current = part
        if not polygon_has_valid_courtyards(current):
            stats["polygonTopologyRepairAttempts"] += 1
            current = current.buffer(0)
        if current.is_empty or not current.is_valid:
            stats["polygonTopologyRejected"] += 1
            return []

        subparts = polygon_parts(current)
        if not subparts:
            stats["polygonTopologyRejected"] += 1
            return []
        for subpart in subparts:
            if not polygon_has_valid_courtyards(subpart):
                stats["polygonTopologyRejected"] += 1
                return []
            repaired_parts.append(subpart)

    return repaired_parts


def emit_clipped_way(
    emit: Any,
    source_id: int,
    tags: dict[str, str],
    points: list[dict[str, float]],
    boundary: Any,
    stats: dict[str, int],
    force_polygon: bool | None = None,
    inner_rings: list[list[dict[str, float]]] | None = None,
) -> int:
    """Clip one OSM geometry while retaining every exterior component and courtyard ring."""
    from shapely.geometry import LineString, Polygon

    if len(points) < 2:
        stats["waysMissingGeometry"] += 1
        return 0

    coordinates = [(point["lon"], point["lat"]) for point in points]
    polygon_feature = is_polygon_feature(tags) if force_polygon is None else force_polygon

    if polygon_feature:
        if len(coordinates) < 4 or coordinates[0] != coordinates[-1]:
            stats["waysMissingGeometry"] += 1
            return 0
        hole_coordinates = []
        for ring in inner_rings or []:
            coords = [(point["lon"], point["lat"]) for point in ring]
            if len(coords) >= 4 and coords[0] == coords[-1]:
                hole_coordinates.append(coords)
        geometry = Polygon(coordinates, holes=hole_coordinates)
        if not geometry.is_valid:
            geometry = geometry.buffer(0)
        clipped = geometry.intersection(boundary)
        parts = repair_clipped_polygons(clipped, stats)
        if not parts:
            stats["waysClippedAway"] += 1
            return 0
        serialized_parts = []
        for part in parts:
            exterior = [
                {"lat": float(lat), "lon": float(lon)}
                for lon, lat in part.exterior.coords
            ]
            if len(exterior) < 4:
                continue
            holes = []
            for interior in part.interiors:
                hole = [
                    {"lat": float(lat), "lon": float(lon)}
                    for lon, lat in interior.coords
                ]
                if len(hole) >= 4:
                    holes.append(hole)
            serialized_parts.append({"outer": exterior, "holes": holes})
            stats["innerRingsPreserved"] += len(holes)

        if not serialized_parts:
            stats["waysClippedAway"] += 1
            return 0
        stats["polygonPieces"] += len(serialized_parts)
        if len(serialized_parts) > 1:
            stats["waysSplitByBoundary"] += 1
        geometry_data = serialized_parts[0] if len(serialized_parts) == 1 else {"parts": serialized_parts}
        emit({
            "type": "way",
            "id": piece_osm_id(source_id, 0),
            "tags": tags,
            "geometry": geometry_data,
        })
        return len(serialized_parts)

    geometry = LineString(coordinates)
    clipped = geometry.intersection(boundary)
    parts = line_parts(clipped)
    for index, part in enumerate(parts):
        line = [
            {"lat": float(lat), "lon": float(lon)}
            for lon, lat in part.coords
        ]
        if len(line) < 2:
            continue
        emit({
            "type": "way",
            "id": piece_osm_id(source_id, index),
            "tags": tags,
            "geometry": line,
        })
    if not parts:
        stats["waysClippedAway"] += 1
    if len(parts) > 1:
        stats["waysSplitByBoundary"] += 1
    stats["linePieces"] += len(parts)
    return len(parts)


def convert_pbf_to_osm_ndjson(
    pbf_path: Path,
    output_path: Path,
    boundary_geojson_path: Path,
) -> dict[str, int]:
    try:
        import osmium
        from shapely.geometry import Point, shape
    except ImportError as error:
        raise RuntimeError(
            "Install PyOsmium and Shapely first: python -m pip install osmium shapely"
        ) from error

    boundary_data = json.loads(boundary_geojson_path.read_text(encoding="utf-8"))
    boundary = shape(boundary_data["features"][0]["geometry"])
    if not boundary.is_valid:
        boundary = boundary.buffer(0)
    if boundary.is_empty or not boundary.is_valid:
        raise RuntimeError("The district union boundary is empty or invalid.")

    stats = {
        "poiNodes": 0,
        "lineWays": 0,
        "areaWays": 0,
        "multipolygonAreas": 0,
        "outerRings": 0,
        "innerRingsPreserved": 0,
        "polygonTopologyRepairAttempts": 0,
        "polygonTopologyRejected": 0,
        "waysMissingGeometry": 0,
        "waysClippedAway": 0,
        "waysSplitByBoundary": 0,
        "linePieces": 0,
        "polygonPieces": 0,
        "poiNodesOutsideBoundary": 0,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as output:
        def emit(element: dict[str, Any]) -> None:
            json.dump(element, output, separators=(",", ":"), ensure_ascii=False)
            output.write("\n")

        processor = osmium.FileProcessor(str(pbf_path)).with_locations().with_areas()
        for obj in processor:
            if obj.is_node():
                tags = tags_dict(obj.tags)
                if not tags.get("name") and not tags.get("name:en"):
                    continue
                if not any(tags.get(key) for key in POI_TAG_KEYS):
                    continue
                if not obj.location.valid():
                    continue
                if not boundary.covers(Point(float(obj.location.lon), float(obj.location.lat))):
                    stats["poiNodesOutsideBoundary"] += 1
                    continue
                emit({
                    "type": "node",
                    "id": int(obj.id),
                    "lat": float(obj.location.lat),
                    "lon": float(obj.location.lon),
                    "tags": tags,
                })
                stats["poiNodes"] += 1
                continue

            if obj.is_way():
                tags = tags_dict(obj.tags)
                if not relevant_way(tags):
                    continue
                points = coords_from_way(obj)
                if len(points) < 2:
                    stats["waysMissingGeometry"] += 1
                    continue
                if is_polygon_feature(tags) and not obj.is_closed():
                    stats["waysMissingGeometry"] += 1
                    continue
                is_area = obj.is_closed() and is_polygon_feature(tags)
                written = emit_clipped_way(
                    emit, int(obj.id), tags, points, boundary, stats, force_polygon=is_area
                )
                if is_area:
                    stats["areaWays"] += 1
                else:
                    stats["lineWays"] += 1
                continue

            if obj.is_area():
                # Closed ways were emitted above; relation areas are additional
                # OSM geometry and are split into outer rings for this project's
                # current single-ring polygon mesh schema.
                if obj.from_way():
                    continue
                tags = tags_dict(obj.tags)
                if not relevant_way(tags):
                    continue
                relation_id = int(obj.orig_id())
                ring_index = 0
                for outer in obj.outer_rings():
                    points = []
                    for node in outer:
                        if node.location.valid():
                            points.append({"lat": float(node.lat), "lon": float(node.lon)})
                    if len(points) < 4:
                        continue
                    inner_rings = []
                    for inner in obj.inner_rings(outer):
                        inner_points = []
                        for node in inner:
                            if node.location.valid():
                                inner_points.append({"lat": float(node.lat), "lon": float(node.lon)})
                        if len(inner_points) >= 4:
                            inner_rings.append(inner_points)
                    # Clipping is performed on the complete polygon so intersecting
                    # district boundaries preserve valid courtyard topology.
                    synthetic_id = -((relation_id * 1000) + ring_index + 1)
                    emit_clipped_way(
                        emit, synthetic_id, tags, points, boundary, stats,
                        force_polygon=True, inner_rings=inner_rings
                    )
                    stats["outerRings"] += 1
                    ring_index += 1
                stats["multipolygonAreas"] += 1

    print("Converted PBF feature counts:")
    for key, value in stats.items():
        print(f"  {key}: {value:,}")
    return stats

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--boundary",
        type=Path,
        default=Path("unity-karachi/Assets/Karachi/Data/Boundaries/karachi-districts.geojson"),
    )
    parser.add_argument("--pbf", type=Path, default=None, help="Use an existing Geofabrik-compatible Pakistan PBF.")
    parser.add_argument("--pbf-url", default=DEFAULT_PBF_URL)
    parser.add_argument("--work-dir", type=Path, default=Path("build/karachi-osm-work"))
    parser.add_argument("--out-json", type=Path, default=Path("build/karachi-division.osm.ndjson"))
    parser.add_argument("--keep-work", action="store_true")
    args = parser.parse_args()

    if shutil.which("osmium") is None:
        raise RuntimeError("The osmium-tool executable is required. Install osmium-tool first.")
    if not args.boundary.is_file():
        raise RuntimeError(f"Boundary GeoJSON does not exist: {args.boundary}")

    args.work_dir.mkdir(parents=True, exist_ok=True)
    source_pbf = args.pbf.resolve() if args.pbf else args.work_dir / "pakistan-latest.osm.pbf"
    modified = None
    checksum = None

    if not args.pbf:
        modified = download_file(args.pbf_url, source_pbf)
        checksum = verify_md5(source_pbf, args.pbf_url + ".md5")
    elif not source_pbf.is_file():
        raise RuntimeError(f"Supplied PBF does not exist: {source_pbf}")

    union_path = args.work_dir / "karachi-district-union.geojson"
    clipped_pbf = args.work_dir / "karachi-division.osm.pbf"
    boundary_info = load_union_boundary(args.boundary, union_path)

    run([
        "osmium", "extract",
        "--polygon", str(union_path),
        "--strategy", "smart",
        "--set-bounds",
        "--overwrite",
        "--output", str(clipped_pbf),
        str(source_pbf),
    ])

    feature_stats = convert_pbf_to_osm_ndjson(clipped_pbf, args.out_json, union_path)
    build_info = {
        "createdAt": datetime.now(timezone.utc).isoformat(),
        "sourceFormat": "Geofabrik Pakistan OSM PBF via PyOsmium NDJSON stream",
        "pbfUrl": args.pbf_url if not args.pbf else None,
        "pbfLastModified": modified,
        "pbfMd5": checksum,
        "boundary": boundary_info,
        "featureCounts": feature_stats,
        "license": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
    }
    build_info_path = args.out_json.with_suffix(args.out_json.suffix + ".metadata.json")
    build_info_path.write_text(json.dumps(build_info, indent=2), encoding="utf-8")
    print(f"OSM NDJSON stream written to: {args.out_json}")
    print(f"Build metadata written to: {build_info_path}")

    if not args.keep_work:
        # Retain the final JSON and metadata but remove the much larger source files.
        for path in (source_pbf, clipped_pbf, union_path):
            try:
                path.unlink()
            except FileNotFoundError:
                pass
    return 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"[karachi-osm-extract] ERROR: {error}", file=sys.stderr)
        sys.exit(1)
