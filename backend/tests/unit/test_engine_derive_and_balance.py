"""Pure-function tests (hand-built numbers) for phenology, excess-water indicators, provenance and the water accounting."""
import numpy as np
import pytest

from ricetwin.crop_engine import derive, water_balance


# ----------------------------------------------------------------------------------------------- water accounting
def zeros(n):
    return np.zeros(n)


def test_balance_closes_on_a_hand_computed_three_day_example_and_infiltration_is_not_a_term():
    """One compartment of 0.2 m (1 mm of water = 0.005 m3/m3). Start: theta 0.30 -> 60 mm, no ponding.
    Day 1: 10 mm rain; 4 mm infiltrate (+0.02) and 6 mm pond.  Day 2: the ponded 6 mm infiltrate (+0.03).
    Day 3: Es 1 mm + Tr 2 mm leave the soil (-0.015)."""
    dz = np.array([0.2])
    theta = np.array([[0.32], [0.35], [0.335]])
    ponded = np.array([6.0, 0.0, 0.0])
    res = water_balance.evaluate(
        rain=np.array([10.0, 0.0, 0.0]), irrigation_to_field=zeros(3), capillary_rise=zeros(3), groundwater_inflow=zeros(3), runoff=zeros(3), deep_percolation=zeros(3),
        tile_drainage=zeros(3), soil_evaporation=np.array([0.0, 0.0, 1.0]), transpiration=np.array([0.0, 0.0, 2.0]),
        theta=theta, thickness_m=dz, ponded_mm=ponded, initial_storage=60.0,
    )
    assert res["soil_water_mm"].tolist() == pytest.approx([64.0, 70.0, 67.0])
    assert res["total_storage_mm"].tolist() == pytest.approx([70.0, 70.0, 67.0])
    assert res["storage_change_mm"].tolist() == pytest.approx([10.0, 0.0, -3.0])
    assert res["external_input_mm"].tolist() == [10.0, 0.0, 0.0] and res["external_output_mm"].tolist() == [0.0, 0.0, 3.0]
    assert np.abs(res["residual_mm"]).max() < 1e-12
    # counting the infiltration flux (4 mm on day 1, 6 mm on day 2) as an additional input double-counts and breaks closure
    wrong = res["external_input_mm"] + np.array([4.0, 6.0, 0.0])
    assert np.abs(wrong - res["external_output_mm"] - res["storage_change_mm"]).max() == pytest.approx(6.0)


def test_balance_residual_detects_a_missing_term():
    """If a real outflow is left out (here 2 mm of runoff), the residual equals that missing amount."""
    dz = np.array([0.2])
    res = water_balance.evaluate(
        rain=np.array([10.0]), irrigation_to_field=zeros(1), capillary_rise=zeros(1), groundwater_inflow=zeros(1), runoff=zeros(1), deep_percolation=zeros(1),
        tile_drainage=zeros(1), soil_evaporation=zeros(1), transpiration=zeros(1), theta=np.array([[0.34]]), thickness_m=dz, ponded_mm=np.array([0.0]), initial_storage=60.0,
    )  # soil gained 8 mm of 10 mm rain: 2 mm are unaccounted for
    assert res["residual_mm"].tolist() == pytest.approx([2.0])


def test_summary_flags_non_closure_instead_of_hiding_it():
    ok = water_balance.summarize(np.array([1e-12, -2e-12]), np.ones(2), np.ones(2), np.zeros(2))
    assert ok.closes_within_tolerance and ok.tolerance_mm == 1e-9 and "infiltration is internal" in ok.equation
    bad = water_balance.summarize(np.array([0.0, 0.01]), np.ones(2), np.ones(2), np.zeros(2))
    assert not bad.closes_within_tolerance and bad.max_abs_daily_residual_mm == pytest.approx(0.01)
    assert ok.terms_not_available == ()


def test_initial_storage_includes_ponding():
    assert water_balance.initial_storage_mm(np.array([0.5, 0.5]), np.array([0.1, 0.1]), 40.0) == pytest.approx(100.0 + 40.0)


def test_tolerance_is_derived_from_float_precision_not_tuned():
    # float64 rounding of ~1e3 mm quantities is ~1e-13; the tolerance must stay far above that and far below 1e-3 mm
    assert 1e-12 < water_balance.TOLERANCE_MM < 1e-6


# ----------------------------------------------------------------------------------------------- phenology
def test_phenology_milestones_from_a_synthetic_season():
    dap = np.arange(1, 11, dtype=float)
    cc = np.array([0, 0, 0.1, 0.4, 0.8, 0.9, 0.9, 0.85, 0.5, 0.1])
    root = np.array([0.3, 0.3, 0.4, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5])
    hi = np.array([0, 0, 0, 0, 0, 0, 0.05, 0.2, 0.4, 0.43])
    p = derive.phenology(dap, cc, root, hi)
    assert (p.first_green_canopy_dap, p.max_root_depth_reached_dap, p.peak_canopy_dap) == (3, 4, 6)
    assert (p.senescence_start_dap, p.harvest_index_build_start_dap, p.maturity_dap) == (8, 7, 10)
    assert p.peak_canopy_cover_fraction == 0.9 and p.max_root_depth_m == 0.5


def test_phenology_handles_missing_events_without_inventing_them():
    dap = np.arange(1, 5, dtype=float)
    p = derive.phenology(dap, np.zeros(4), np.full(4, 0.3), np.zeros(4))
    assert p.first_green_canopy_dap is None and p.harvest_index_build_start_dap is None and p.senescence_start_dap is None
    assert p.maturity_dap == 4


# ----------------------------------------------------------------------------------------------- excess-water indicators
def test_excess_indicators_hand_computed():
    ponded = np.array([0.0, 50.0, 150.0, 150.0, 100.0])
    rain = np.array([0.0, 60.0, 120.0, 10.0, 0.0])
    runoff = np.array([0.0, 0.0, 20.0, 10.0, 0.0])
    dperc = np.array([0.0, 5.0, 5.0, 5.0, 5.0])
    e = derive.excess_water_indicators(ponded, rain, runoff, dperc, 150.0, True)
    assert e.days_with_ponding == 4 and e.days_ponding_at_bund_capacity == 2
    assert e.max_ponded_depth_mm == 150.0 and e.mean_ponded_depth_mm == pytest.approx(90.0) and e.ponded_depth_mm_days == pytest.approx(450.0)
    assert e.overtopping_runoff_mm == 30.0 and e.deep_percolation_mm == 20.0
    assert e.rain_lost_to_runoff_and_percolation_fraction == pytest.approx(50.0 / 190.0)
    assert "NOT yield effects" in e.interpretation and "Aer=-1e10" in e.interpretation


def test_excess_indicators_without_bunds_have_no_capacity():
    e = derive.excess_water_indicators(np.zeros(3), np.array([10.0, 0, 0]), np.array([4.0, 0, 0]), np.zeros(3), 0.0, False)
    assert e.days_with_ponding == 0 and e.days_ponding_at_bund_capacity == 0 and e.bund_height_mm == 0.0


def test_excess_indicators_no_rain_gives_zero_fraction_not_nan():
    e = derive.excess_water_indicators(np.zeros(3), np.zeros(3), np.zeros(3), np.zeros(3), 100.0, True)
    assert e.rain_lost_to_runoff_and_percolation_fraction == 0.0
