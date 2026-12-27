#!/usr/bin/env python3
"""Generate a north-up Greater Karachi world-map atlas from the audited OSM sectors."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ORIGIN_LAT = 24.8615
ORIGIN_LNG = 67.0289
SCALE = 0.20
METRES_PER_DEG_LAT = 110766.0
METRES_PER_DEG_LNG = math.cos(math.radians(ORIGIN_LAT)) * 111320.0

BACKGROUND = (240, 238, 230, 255)
SEA = (181, 213, 222, 255)
WATER = (201, 224, 231, 255)
PARK = (199, 218, 179, 255)
INDUSTRIAL = (223, 215, 201, 255)
RESIDENTIAL = (232, 227, 216, 255)
ROAD_COLORS = {
    "motorway": (197, 105, 84, 255),
    "trunk": (201, 128, 97, 255),
    "primary": (225, 169, 115, 255),
    "secondary": (231, 201, 150, 255),
    "tertiary": (248, 245, 235, 255),
    "residential": (255, 253, 247, 255),
    "service": (252, 251, 246, 255),
    "footway": (213, 207, 194, 255),
}


def unity_from_wgs84(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - ORIGIN_LNG) * METRES_PER_DEG_LNG * SCALE
    z = (lat - ORIGIN_LAT) * METRES_PER_DEG_LAT * SCALE
    return x, z


def project(point: dict[str, Any], bounds: dict[str, float], width: int, height: int) -> tuple[int, int]:
    x = float(point.get("x", 0.0))
    unity_z = -float(point.get("z", 0.0))
    px = round((x - bounds["minX"]) / (bounds["maxX"] - bounds["minX"]) * (width - 1))
    py = round((bounds["maxZ"] - unity_z) / (bounds["maxZ"] - bounds["minZ"]) * (height - 1))
    return max(0, min(width - 1, px)), max(0, min(height - 1, py))


def project_wgs84(lat: float, lon: float, bounds: dict[str, float], width: int, height: int) -> tuple[int, int]:
    x, z = unity_from_wgs84(lat, lon)
    px = round((x - bounds["minX"]) / (bounds["maxX"] - bounds["minX"]) * (width - 1))
    py = round((bounds["maxZ"] - z) / (bounds["maxZ"] - bounds["minZ"]) * (height - 1))
    return max(0, min(width - 1, px)), max(0, min(height - 1, py))


def parse_geometry_polygons(geometry: dict[str, Any]):
    kind = geometry.get("type")
    coords = geometry.get("coordinates", [])
    polygons = [coords] if kind == "Polygon" else coords if kind == "MultiPolygon" else []

    for polygon in polygons:
        rings = []
        for ring in polygon:
            points = [
                (float(point[1]), float(point[0]))
                for point in ring
                if isinstance(point, list) and len(point) >= 2
            ]
            if len(points) >= 3:
                rings.append(points)
        if rings:
            yield rings


def road_width(highway: str, pixel_scale: float) -> int:
    base = {
        "motorway": 4.8,
        "trunk": 4.0,
        "primary": 3.6,
        "secondary": 2.8,
        "tertiary": 2.0,
        "residential": 1.25,
        "service": 1.0,
        "footway": 0.75,
    }.get(highway, 1.25)
    return max(1, min(7, round(base + pixel_scale * 8.0)))


def load_font(size: int):
    for name in ("DejaVuSans-Bold.ttf", "LiberationSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--osm-dir", type=Path, required=True)
    parser.add_argument("--boundary", type=Path, required=True)
    parser.add_argument("--output-png", type=Path, required=True)
    parser.add_argument("--manifest-out", type=Path, required=True)
    parser.add_argument("--long-side", type=int, default=2304)
    args = parser.parse_args()

    source_manifest_path = args.osm_dir / "manifest.json"
    manifest = json.loads(source_manifest_path.read_text(encoding="utf-8"))
    metadata = manifest.get("extractMetadata") or {}
    bounds_ll = (metadata.get("boundary") or {}).get("bounds")
    if not bounds_ll:
        raise RuntimeError("OSM manifest is missing verified seven-district boundary bounds.")

    west, south = float(bounds_ll["west"]), float(bounds_ll["south"])
    east, north = float(bounds_ll["east"]), float(bounds_ll["north"])
    min_x, min_z = unity_from_wgs84(south, west)
    max_x, max_z = unity_from_wgs84(north, east)
    world_bounds = {"minX": min_x, "maxX": max_x, "minZ": min_z, "maxZ": max_z}

    world_width = max_x - min_x
    world_height = max_z - min_z
    if world_width <= 0 or world_height <= 0:
        raise RuntimeError("Invalid district map bounds.")

    long_side = max(512, min(4096, args.long_side))
    if world_width >= world_height:
        width = long_side
        height = max(512, round(long_side * world_height / world_width))
    else:
        height = long_side
        width = max(512, round(long_side * world_width / world_height))

    image = Image.new("RGBA", (width, height), SEA)
    draw = ImageDraw.Draw(image, "RGBA")
    px_per_world = width / world_width

    boundary = json.loads(args.boundary.read_text(encoding="utf-8"))
    # Fill the selected administrative land area so coastline and Arabian Sea
    # remain visually distinct. Inner rings are preserved as water cutouts.
    for feature in boundary.get("features", []):
        for rings in parse_geometry_polygons(feature.get("geometry") or {}):
            outer = [project_wgs84(lat, lon, world_bounds, width, height) for lat, lon in rings[0]]
            if len(outer) >= 3:
                draw.polygon(outer, fill=BACKGROUND)
            for hole in rings[1:]:
                hole_points = [project_wgs84(lat, lon, world_bounds, width, height) for lat, lon in hole]
                if len(hole_points) >= 3:
                    draw.polygon(hole_points, fill=SEA)

    print(f"Rendering Greater Karachi map: {width}x{height}")
    sectors_dir = args.osm_dir / "sectors"
    sector_entries = manifest.get("sectors", [])
    totals = {
        "roads": 0, "railways": 0, "waterways": 0, "coastlines": 0,
        "parks": 0, "water": 0, "landuse": 0, "buildings": 0, "pois": 0,
    }
    place_candidates = []

    # Land use and open spaces are drawn first; roads stay visually on top.
    for index, entry in enumerate(sector_entries):
        sector_path = sectors_dir / f"{entry['sx']}_{entry['sz']}.json"
        if not sector_path.is_file():
            raise RuntimeError(f"Missing sector file while rendering map: {sector_path}")
        sector = json.loads(sector_path.read_text(encoding="utf-8"))

        for feature in sector.get("landuse", []):
            points = [project(p, world_bounds, width, height) for p in feature.get("polygon", [])]
            if len(points) < 3:
                continue
            kind = str(feature.get("kind", "")).lower()
            fill = INDUSTRIAL if kind in {"industrial", "port", "quarry", "railway"} else RESIDENTIAL
            draw.polygon(points, fill=fill)
            totals["landuse"] += 1

        for feature in sector.get("parks", []):
            points = [project(p, world_bounds, width, height) for p in feature.get("polygon", [])]
            if len(points) >= 3:
                draw.polygon(points, fill=PARK)
                totals["parks"] += 1

        for feature in sector.get("water", []):
            points = [project(p, world_bounds, width, height) for p in feature.get("polygon", [])]
            if len(points) >= 3:
                draw.polygon(points, fill=WATER)
                totals["water"] += 1

        if (index + 1) % 100 == 0:
            print(f"  styled polygons in {index + 1}/{len(sector_entries)} sectors")

    # Coastline reference data is kept in the dataset and drawn with a thin blue stroke.
    for entry in sector_entries:
        sector_path = sectors_dir / f"{entry['sx']}_{entry['sz']}.json"
        sector = json.loads(sector_path.read_text(encoding="utf-8"))
        for feature in sector.get("coastlines", []):
            points = [project(p, world_bounds, width, height) for p in feature.get("points", [])]
            if len(points) >= 2:
                draw.line(points, fill=(63, 129, 153, 255), width=2, joint="curve")
                totals["coastlines"] += 1

    # Road classes use a hierarchy of line weights to keep the map readable.
    roads_drawn = 0
    for entry in sector_entries:
        sector_path = sectors_dir / f"{entry['sx']}_{entry['sz']}.json"
        sector = json.loads(sector_path.read_text(encoding="utf-8"))
        for road in sector.get("roads", []):
            points = [project(p, world_bounds, width, height) for p in road.get("points", [])]
            if len(points) < 2:
                continue
            highway = str(road.get("highway", "residential")).lower()
            color = ROAD_COLORS.get(highway, ROAD_COLORS["residential"])
            draw.line(points, fill=color, width=road_width(highway, px_per_world), joint="curve")
            totals["roads"] += 1
            roads_drawn += 1
        for railway in sector.get("railways", []):
            points = [project(p, world_bounds, width, height) for p in railway.get("points", [])]
            if len(points) >= 2:
                draw.line(points, fill=(83, 79, 74, 255), width=2, joint="curve")
                totals["railways"] += 1
        for waterway in sector.get("waterways", []):
            points = [project(p, world_bounds, width, height) for p in waterway.get("points", [])]
            if len(points) >= 2:
                draw.line(points, fill=(105, 165, 185, 255), width=max(1, round(float(waterway.get("width", 1.0)) * px_per_world * 8)))
                totals["waterways"] += 1
        totals["buildings"] += len(sector.get("buildings", []))
        sector_pois = sector.get("pois", [])
        totals["pois"] += len(sector_pois)
        for poi in sector_pois:
            kind = str(poi.get("kind", "")).lower()
            if kind in {"city", "town", "suburb", "neighbourhood", "quarter", "locality", "village", "hamlet"}:
                name = str(poi.get("name", "")).strip()
                if name:
                    place_candidates.append({
                        "name": name,
                        "kind": kind,
                        "x": float(poi.get("x", 0.0)),
                        "z": float(poi.get("z", 0.0)),
                    })

    # Draw district outlines and labels from the exact boundary snapshot used by the extractor.
    label_font = load_font(max(14, round(long_side * 0.010)))
    small_font = load_font(max(12, round(long_side * 0.006)))
    district_labels = []
    for feature in boundary.get("features", []):
        props = feature.get("properties") or {}
        name = str(props.get("name") or props.get("osmName") or "District")
        polygon_groups = list(parse_geometry_polygons(feature.get("geometry") or {}))
        if not polygon_groups:
            continue
        projected_groups = [
            [
                [project_wgs84(lat, lon, world_bounds, width, height) for lat, lon in ring]
                for ring in rings
            ]
            for rings in polygon_groups
        ]
        for projected_group in projected_groups:
            for projected_ring in projected_group:
                if len(projected_ring) >= 2:
                    draw.line(projected_ring + [projected_ring[0]], fill=(122, 121, 114, 230), width=2)
        # Label position comes from the first outer ring of the district feature.
        projected = projected_groups[0][0]
        x_vals = [p[0] for p in projected]
        y_vals = [p[1] for p in projected]
        cx = int(sum(x_vals) / len(x_vals))
        cy = int(sum(y_vals) / len(y_vals))
        label = name.upper()
        bbox = draw.textbbox((0, 0), label, font=label_font)
        draw.rounded_rectangle(
            (cx - 5, cy - 5, cx + (bbox[2] - bbox[0]) + 5, cy + (bbox[3] - bbox[1]) + 5),
            radius=5,
            fill=(248, 247, 240, 210),
            outline=(130, 128, 119, 220),
            width=1,
        )
        draw.text((cx, cy), label, font=label_font, fill=(65, 63, 58, 255))
        district_labels.append({
            "name": name,
            "normalized": [cx / max(1, width - 1), 1.0 - cy / max(1, height - 1)],
        })

    # Add a restrained set of labelled OSM settlements/neighbourhoods.
    place_priority = {
        "city": 0, "suburb": 1, "neighbourhood": 2, "quarter": 3,
        "town": 4, "locality": 5, "village": 6, "hamlet": 7,
    }
    place_candidates.sort(key=lambda item: (place_priority.get(item["kind"], 99), item["name"].lower()))
    neighbourhood_labels = []
    seen_names = set()
    used_positions = []
    for item in place_candidates:
        key = item["name"].casefold()
        if key in seen_names:
            continue
        seen_names.add(key)
        px, py = project({"x": item["x"], "z": item["z"]}, world_bounds, width, height)
        # Avoid text collisions with district titles and already placed locality labels.
        if any(math.hypot(px - x, py - y) < 34 for x, y in used_positions):
            continue
        used_positions.append((px, py))
        label = item["name"]
        text_box = draw.textbbox((0, 0), label, font=small_font)
        text_w = text_box[2] - text_box[0]
        text_h = text_box[3] - text_box[1]
        draw.rounded_rectangle(
            (px - 3, py - 2, px + text_w + 5, py + text_h + 3),
            radius=3,
            fill=(248, 247, 240, 190),
        )
        draw.text((px + 1, py), label, font=small_font, fill=(82, 78, 70, 255))
        neighbourhood_labels.append({
            "name": item["name"],
            "kind": item["kind"],
            "normalized": [px / max(1, width - 1), 1.0 - py / max(1, height - 1)],
        })
        if len(neighbourhood_labels) >= 80:
            break

    attribution = "© OpenStreetMap contributors  ·  ODbL 1.0"
    attribution_box = draw.textbbox((0, 0), attribution, font=small_font)
    attribution_w = attribution_box[2] - attribution_box[0]
    attribution_h = attribution_box[3] - attribution_box[1]
    pad = 10
    draw.rounded_rectangle(
        (pad, height - attribution_h - 3 * pad, attribution_w + 3 * pad, height - pad),
        radius=6,
        fill=(248, 247, 240, 220),
    )
    draw.text(
        (2 * pad, height - attribution_h - 2 * pad),
        attribution,
        font=small_font,
        fill=(64, 62, 58, 255),
    )

    args.output_png.parent.mkdir(parents=True, exist_ok=True)
    image.convert("RGB").save(args.output_png, optimize=True)
    map_metadata = {
        "texture": str(args.output_png).replace("\\", "/"),
        "width": width,
        "height": height,
        "worldBounds": world_bounds,
        "origin": {"lat": ORIGIN_LAT, "lng": ORIGIN_LNG},
        "worldGeoScale": SCALE,
        "districtBoundsWgs84": bounds_ll,
        "districtLabels": district_labels,
        "neighborhoodLabels": neighbourhood_labels,
        "attribution": "© OpenStreetMap contributors",
        "license": "ODbL 1.0",
        "featureCounts": totals,
        "notes": "Static north-up atlas rendered from the audited OSM sector data. Not a substitute for street-level geometry or survey boundaries.",
    }
    args.manifest_out.parent.mkdir(parents=True, exist_ok=True)
    args.manifest_out.write_text(json.dumps(map_metadata, indent=2), encoding="utf-8")

    print(f"Saved map texture: {args.output_png}")
    print(f"Saved map metadata: {args.manifest_out}")
    print(f"Rendered roads={totals['roads']}, parks={totals['parks']}, water={totals['water']}, buildings={totals['buildings']}, POIs={totals['pois']}, neighbourhood labels={len(neighbourhood_labels)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
