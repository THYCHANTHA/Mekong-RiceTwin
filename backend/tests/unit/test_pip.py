import math

import pytest

from ricetwin.geo.pip import distance_to_boundary_m, locate_in_geometry, locate_in_polygon, locate_in_ring

SQUARE = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]
HOLE = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]
CONCAVE_U = [[0, 0], [10, 0], [10, 10], [7, 10], [7, 3], [3, 3], [3, 10], [0, 10], [0, 0]]


def test_inside_outside_boundary_vertex():
    assert locate_in_ring(5, 5, SQUARE) == "inside"
    assert locate_in_ring(15, 5, SQUARE) == "outside"
    assert locate_in_ring(-1, 5, SQUARE) == "outside"
    assert locate_in_ring(0, 5, SQUARE) == "boundary"  # on an edge
    assert locate_in_ring(10, 10, SQUARE) == "boundary"  # on a vertex


def test_ray_through_vertex_is_not_double_counted():
    diamond = [[5, 0], [10, 5], [5, 10], [0, 5]]
    assert locate_in_ring(5, 5, diamond) == "inside"
    assert locate_in_ring(2, 5, diamond) == "inside"  # ray passes exactly through vertex (10,5)
    assert locate_in_ring(-3, 5, diamond) == "outside"  # ray passes through both side vertices


def test_concave_polygon():
    assert locate_in_ring(5, 8, CONCAVE_U) == "outside"  # inside the notch of the U
    assert locate_in_ring(5, 1, CONCAVE_U) == "inside"
    assert locate_in_ring(1, 8, CONCAVE_U) == "inside"


def test_hole_excluded():
    poly = [SQUARE, HOLE]
    assert locate_in_polygon(5, 5, poly) == "outside"
    assert locate_in_polygon(2, 2, poly) == "inside"
    assert locate_in_polygon(4, 5, poly) == "boundary"


def test_multipolygon_and_unsupported_type():
    mp = {"type": "MultiPolygon", "coordinates": [[SQUARE], [[[20, 20], [30, 20], [30, 30], [20, 30]]]]}
    assert locate_in_geometry(25, 25, mp) == "inside"
    assert locate_in_geometry(15, 15, mp) == "outside"
    assert locate_in_geometry(0, 3, mp) == "boundary"
    with pytest.raises(ValueError, match="unsupported"):
        locate_in_geometry(1, 1, {"type": "Point", "coordinates": [1, 1]})


def test_degenerate_ring_rejected():
    with pytest.raises(ValueError, match="at least 3"):
        locate_in_ring(0, 0, [[0, 0], [1, 1]])


def test_distance_to_boundary_one_degree_square_at_equator():
    geom = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]}
    # point 0.5 deg from the nearest edge: ~ 0.5 deg of latitude = 55.6 km
    d = distance_to_boundary_m(0.5, 0.5, geom)
    assert d == pytest.approx(math.radians(0.5) * 6371008.8, rel=1e-3)
    assert distance_to_boundary_m(0.0, 0.5, geom) == pytest.approx(0.0, abs=1e-6)
