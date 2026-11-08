"""Point-in-polygon on WGS84 lon/lat GeoJSON geometries (pure Python, no GIS dependency).

Planar even-odd ray casting in lon/lat degrees. That is adequate for administrative areas
far from the poles and the antimeridian (Cambodia); it is NOT a general geodesic algorithm.
"""
from __future__ import annotations

import math
from typing import Literal, Sequence

Position = Sequence[float]
Ring = Sequence[Position]
Where = Literal["inside", "boundary", "outside"]

_EPS = 1e-12


def _on_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> bool:
    cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax)
    if abs(cross) > _EPS * max(1.0, abs(bx - ax) + abs(by - ay)):
        return False
    return min(ax, bx) - _EPS <= px <= max(ax, bx) + _EPS and min(ay, by) - _EPS <= py <= max(ay, by) + _EPS


def locate_in_ring(lon: float, lat: float, ring: Ring) -> Where:
    """Even-odd test against one linear ring (closed or not)."""
    if len(ring) < 3:
        raise ValueError("a ring needs at least 3 positions")
    inside = False
    n = len(ring)
    for i in range(n):
        ax, ay = ring[i][0], ring[i][1]
        bx, by = ring[(i + 1) % n][0], ring[(i + 1) % n][1]
        if ax == bx and ay == by:
            continue  # closing duplicate vertex
        if _on_segment(lon, lat, ax, ay, bx, by):
            return "boundary"
        # half-open rule on y avoids double counting when the ray passes exactly through a vertex
        if (ay > lat) != (by > lat):
            x_cross = ax + (lat - ay) * (bx - ax) / (by - ay)
            if x_cross > lon:
                inside = not inside
    return "inside" if inside else "outside"


def locate_in_polygon(lon: float, lat: float, polygon: Sequence[Ring]) -> Where:
    """polygon = [outer_ring, hole1, hole2, ...] (GeoJSON Polygon coordinates)."""
    if not polygon:
        raise ValueError("empty polygon")
    outer = locate_in_ring(lon, lat, polygon[0])
    if outer != "inside":
        return outer
    for hole in polygon[1:]:
        h = locate_in_ring(lon, lat, hole)
        if h == "boundary":
            return "boundary"
        if h == "inside":
            return "outside"
    return "inside"


def locate_in_geometry(lon: float, lat: float, geometry: dict) -> Where:
    """GeoJSON Polygon or MultiPolygon geometry."""
    gtype = geometry.get("type")
    if gtype == "Polygon":
        return locate_in_polygon(lon, lat, geometry["coordinates"])
    if gtype == "MultiPolygon":
        result: Where = "outside"
        for poly in geometry["coordinates"]:
            w = locate_in_polygon(lon, lat, poly)
            if w == "inside":
                return "inside"
            if w == "boundary":
                result = "boundary"
        return result
    raise ValueError(f"unsupported geometry type: {gtype!r}")


def _iter_rings(geometry: dict):
    gtype = geometry.get("type")
    if gtype == "Polygon":
        yield from geometry["coordinates"]
    elif gtype == "MultiPolygon":
        for poly in geometry["coordinates"]:
            yield from poly
    else:
        raise ValueError(f"unsupported geometry type: {gtype!r}")


def distance_to_boundary_m(lon: float, lat: float, geometry: dict) -> float:
    """Approximate minimum distance (metres) from a point to any ring edge.

    Local equirectangular projection around the point; error is negligible for distances of a few km.
    """
    r = 6371008.8
    kx = math.radians(1.0) * r * math.cos(math.radians(lat))
    ky = math.radians(1.0) * r
    best = math.inf
    for ring in _iter_rings(geometry):
        n = len(ring)
        for i in range(n):
            ax = (ring[i][0] - lon) * kx
            ay = (ring[i][1] - lat) * ky
            bx = (ring[(i + 1) % n][0] - lon) * kx
            by = (ring[(i + 1) % n][1] - lat) * ky
            dx, dy = bx - ax, by - ay
            seg2 = dx * dx + dy * dy
            t = 0.0 if seg2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / seg2))
            best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best
