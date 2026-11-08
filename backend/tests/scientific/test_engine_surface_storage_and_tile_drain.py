"""What does the engine's `surface_storage` (our `ponded_water_mm`) mean, and what does `TileDrain` do in aquacrop 3.1.0?

Conclusions encoded as tests (all derived from reading the installed source and verified numerically):
  * ponded_water_mm = depth (mm) of free water above the soil surface retained between bunds, end of day; >= 0; <= bund height;
  * it exists only when bunds are configured (without bunds the engine keeps no surface storage and excess leaves as runoff);
  * it rises only through rain or irrigation, falls through infiltration (<= Ksat of the top layer), evaporation and transpiration;
  * water above the bund top leaves as runoff (overtopping);
  * it is part of the total storage in the closed water balance (see test_engine_water_balance.py).
"""
from datetime import date, timedelta
from types import SimpleNamespace

import numpy as np
import pytest

from ricetwin.crop_engine.models import IrrigationEvent, IrrigationSpec
from ricetwin.crop_engine.scenarios import baseline_request, make_scenario

KSAT_TOP_MM_DAY = 15.0
EPS = 1e-9


@pytest.fixture(scope="module")
def normal(scenario_results):
    return scenario_results["PaddyRice"]["normal"]


def test_ponded_depth_is_non_negative_and_never_above_the_bund(scenario_results):
    for crop, by in scenario_results.items():
        for scn, r in by.items():
            p = np.array(r.daily.water.ponded_water_mm)
            assert p.min() >= 0 and p.max() <= r.resolved.bund_height_mm + EPS, (crop, scn)


def test_it_rises_only_when_water_enters_the_field(scenario_results):
    for crop, by in scenario_results.items():
        for scn, r in by.items():
            p = np.concatenate([[r.resolved.initial_ponding_mm], r.daily.water.ponded_water_mm])
            inflow = np.array(r.daily.weather.rain_mm) + np.array(r.daily.water.irrigation_to_field_mm)
            rising = np.diff(p) > EPS
            assert (inflow[rising] > 0).all(), (crop, scn)
            assert rising.sum() > 5  # the test is not vacuous


def test_it_falls_no_faster_than_infiltration_limit_plus_evaporation_plus_transpiration(scenario_results):
    """With no rain and no irrigation the pond can only lose water by infiltration (<= Ksat of the top layer, 15 mm/day), Es and Tr."""
    checked = 0
    for by in scenario_results.values():
        for r in by.values():
            p = np.concatenate([[r.resolved.initial_ponding_mm], r.daily.water.ponded_water_mm])
            w = r.daily.water
            dry = (np.array(r.daily.weather.rain_mm) == 0) & (np.array(w.irrigation_to_field_mm) == 0)
            drop = -np.diff(p)
            limit = KSAT_TOP_MM_DAY + np.array(w.soil_evaporation_mm) + np.array(w.transpiration_mm)
            assert (drop[dry] <= limit[dry] + EPS).all()
            checked += int((dry & (p[:-1] > 0)).sum())
    assert checked >= 15  # coverage floor for the standard runs (18 observed); the dedicated draining run below adds many more


def test_water_above_the_bund_leaves_as_runoff_and_the_pond_is_then_full(scenario_results):
    """Overtopping happens before evaporation/transpiration on the same day, so end-of-day depth >= bund - (Es + Tr)."""
    for by in scenario_results.values():
        for r in by.values():
            w = r.daily.water
            ro = np.array(w.runoff_mm)
            full = np.array(w.ponded_water_mm) >= r.resolved.bund_height_mm - np.array(w.soil_evaporation_mm) - np.array(w.transpiration_mm) - 1e-6
            assert full[ro > 0].all()
    ex = scenario_results["PaddyRice"]["excess_water"]
    assert (np.array(ex.daily.water.runoff_mm) > 0).sum() > 20 and ex.excess_water.overtopping_runoff_mm > 1000


def test_no_bunds_means_no_ponding_and_runoff_instead(adapter, weather_full):
    from ricetwin.crop_engine.models import FieldSpec

    req, w = baseline_request(weather_full)
    req = req.model_copy(update={"field": FieldSpec(bunds=False, bund_height_mm=0.0, initial_ponding_mm=0.0)})
    r = adapter.run(req, w)
    assert max(r.daily.water.ponded_water_mm) == 0.0 and r.excess_water.days_with_ponding == 0
    assert r.summary.runoff_mm > r.summary.rain_mm * 0.3  # curve-number runoff: far more water leaves than with bunds
    assert any(x.code == "NO_PONDING_WITHOUT_BUNDS" for x in r.warnings)


def test_initial_ponding_enters_the_storage_and_decays(adapter, weather_full):
    from ricetwin.crop_engine.models import FieldSpec

    req, w = baseline_request(weather_full)
    r0 = adapter.run(req.model_copy(update={"field": FieldSpec(bunds=True, bund_height_mm=150.0, initial_ponding_mm=0.0)}), w)
    r1 = adapter.run(req, w)  # 40 mm
    assert r1.summary.initial_storage_mm - r0.summary.initial_storage_mm == pytest.approx(40.0)
    assert r1.daily.water.ponded_water_mm[0] > r0.daily.water.ponded_water_mm[0] + 20.0
    assert r1.daily.water.ponded_water_mm[0] <= 40.0 + r1.daily.weather.rain_mm[0] + EPS
    assert r1.water_balance.closes_within_tolerance and r0.water_balance.closes_within_tolerance


def test_irrigation_raises_the_pond_on_the_day_it_is_applied(adapter, weather_full):
    req, w = baseline_request(weather_full)
    day = date(2021, 6, 20)
    ir = IrrigationSpec(method="schedule", schedule=(IrrigationEvent(date=day, depth_mm=25.0),))
    r_irr = adapter.run(req.model_copy(update={"irrigation": ir}), w)
    r_none = adapter.run(req, w)
    i = r_none.daily.dates.index(day)
    assert r_irr.daily.water.irrigation_reported_mm[i] == 25.0
    assert r_irr.daily.water.ponded_water_mm[i] > r_none.daily.water.ponded_water_mm[i] + 1.0
    assert r_irr.daily.water.ponded_water_mm[:i] == r_none.daily.water.ponded_water_mm[:i]  # nothing changes before the event
    assert r_irr.water_balance.closes_within_tolerance


def test_zero_pond_days_are_meaningful_standing_water_is_absent(normal):
    p = np.array(normal.daily.water.ponded_water_mm)
    assert (p == 0).sum() > 10 and (p > 0).sum() > 10
    # when the pond is empty the soil may still be wet: zero ponding does not mean a dry soil
    soil = np.array(normal.daily.water.soil_water_mm)
    assert soil[p == 0].min() > 0.5 * soil.max()


def test_surface_storage_semantics_are_reported_in_the_result_for_the_visual_layer(normal):
    e = normal.excess_water
    assert e.bund_height_mm == 150.0 and 0 < e.max_ponded_depth_mm <= 150.0 and e.days_with_ponding > 50
    assert max(normal.daily.water.ponded_water_mm) == e.max_ponded_depth_mm


# ------------------------------------------------------------------------------------------------ TileDrain (aquacrop 3.1.0)
def _profile():
    # 4 compartments of 0.25 m: mid-points 0.125, 0.375, 0.625, 0.875 m ; field capacity 0.40 m3/m3
    return SimpleNamespace(zMid=np.array([0.125, 0.375, 0.625, 0.875]), th_fc=np.full(4, 0.40), dz=np.full(4, 0.25))


def test_tile_drain_function_hand_computed():
    from aquacrop.solution.tile_drainage import tile_drainage

    th = np.array([0.50, 0.50, 0.46, 0.38])
    new, q = tile_drainage(_profile(), th, drain_depth=0.5, drain_target=None, drain_coeff=0.5)
    # only compartments whose mid-point is at/below 0.5 m (indices 2, 3); target defaults to field capacity (0.40)
    # comp 2: excess 0.06 -> removes 0.5*0.06 = 0.03 -> 0.43 ; comp 3: 0.38 < 0.40 -> untouched
    assert new.tolist() == pytest.approx([0.50, 0.50, 0.43, 0.38])
    assert q == pytest.approx(0.03 * 0.25 * 1000.0)  # 7.5 mm (m3/m3 x m x 1000 = mm)
    new2, q2 = tile_drainage(_profile(), th, drain_depth=0.5, drain_target=0.45, drain_coeff=1.0)
    assert new2.tolist() == pytest.approx([0.50, 0.50, 0.45, 0.38]) and q2 == pytest.approx(0.01 * 250)  # explicit target, full coefficient
    new3, q3 = tile_drainage(_profile(), th, drain_depth=2.0, drain_target=None, drain_coeff=1.0)
    assert q3 == 0.0 and new3.tolist() == th.tolist()  # drain deeper than the profile: nothing happens


def test_tile_drain_does_not_touch_ponded_water_and_is_off_by_default(runs_cache=None):
    import inspect

    import aquacrop
    from aquacrop.solution import tile_drainage as td

    src = inspect.getsource(td)
    assert "surface" not in src.lower() and "ponded" not in src.lower()  # it only works on soil compartments
    assert aquacrop.Soil("Paddy").tile_drainage is False
    with pytest.raises(TypeError):  # enabled without a depth fails inside the engine, which is why the adapter validates it first
        from ricetwin.crop_engine.exceptions import EngineExecutionError  # noqa: F401
        tile_drainage = td.tile_drainage
        tile_drainage(_profile(), np.full(4, 0.5), None, None, 1.0)


def test_tile_drainage_through_the_adapter(adapter, weather_full):
    from ricetwin.crop_engine.models import SoilSpec, TileDrainageSpec

    req, w = baseline_request(weather_full)
    off = adapter.run(req, w)
    on = adapter.run(req.model_copy(update={"soil": SoilSpec(tile_drainage=TileDrainageSpec(enabled=True, drain_depth_m=0.3, drain_coeff=0.5))}), w)
    assert off.summary.tile_drainage_mm == 0 and on.summary.tile_drainage_mm > 100
    assert on.water_balance.closes_within_tolerance and on.resolved.soil.tile_drainage.drain_depth_m == 0.3
    # ponded water is not removed directly by tile drains; it only drains through the soil afterwards
    assert max(on.daily.water.ponded_water_mm) <= 150.0


def test_a_full_pond_drains_at_most_at_the_top_layer_conductivity_when_nothing_enters(adapter, weather_full):
    """Start with a full 150 mm pond and switch the rain off for the whole season: the pond can only drain by infiltration, Es and Tr."""
    from ricetwin.crop_engine.models import FieldSpec, WeatherModification
    from ricetwin.crop_engine.weather import apply_modifications, binding_of

    req, w = baseline_request(weather_full)
    mod = WeatherModification(kind="rain_multiplier", start=req.simulation_start, end=req.simulation_end, factor=0.0, reason="no rain, to watch the pond drain")
    w0 = apply_modifications(w, (mod,))
    r = adapter.run(req.model_copy(update={"field": FieldSpec(bunds=True, bund_height_mm=150.0, initial_ponding_mm=150.0), "weather": binding_of(w0)}), w0)
    p = np.concatenate([[150.0], r.daily.water.ponded_water_mm])
    wat = r.daily.water
    drop = -np.diff(p)
    limit = KSAT_TOP_MM_DAY + np.array(wat.soil_evaporation_mm) + np.array(wat.transpiration_mm)
    assert (drop <= limit + EPS).all() and (drop >= -EPS).all()  # monotone decline, never faster than the limit
    draining_days = int((p[:-1] > 0).sum())
    assert draining_days >= 8 and p[-1] == 0.0
    # Saturated profile: infiltration from the pond is limited by the lower clay layer (Ksat 2 mm/day), so while water stands the pond falls by
    # EXACTLY evaporation + transpiration + deep percolation, and deep percolation equals that Ksat (verified in the engine source and here).
    ksat_layer2 = r.resolved.soil.layers[1].ksat_mm_day
    standing = p[:-1] > 20.0  # pond deeper than the daily demand at the start of the day (when it nearly empties, part of the demand is met from the soil)
    assert ksat_layer2 == 2.0 and standing.sum() >= 8
    assert np.allclose(np.array(wat.deep_percolation_mm)[standing], ksat_layer2, atol=1e-9)
    assert np.allclose(drop[standing], (np.array(wat.soil_evaporation_mm) + np.array(wat.transpiration_mm) + np.array(wat.deep_percolation_mm))[standing], atol=1e-6)
    assert drop[0] < KSAT_TOP_MM_DAY  # the top layer's conductivity (15 mm/day) is NOT the effective limit on a saturated profile
    assert r.water_balance.closes_within_tolerance and r.summary.rain_mm == 0.0


def test_adapter_applies_irrigation_efficiency_to_the_field_amount_and_keeps_the_balance_closed(adapter, weather_full):
    """Gross irrigation 3 x 25 mm at 70 % efficiency: 52.5 mm reaches the field; the 22.5 mm lost never enters (not a balance input).
    Method 'net' adds water directly to the soil, so efficiency is NOT applied there."""
    req, w = baseline_request(weather_full)
    events = tuple(IrrigationEvent(date=d, depth_mm=25.0) for d in (date(2021, 6, 20), date(2021, 7, 5), date(2021, 7, 20)))
    r = adapter.run(req.model_copy(update={"irrigation": IrrigationSpec(method="schedule", schedule=events, application_efficiency_pct=70.0)}), w)
    s = r.summary
    assert s.irrigation_reported_mm == pytest.approx(75.0) and s.irrigation_to_field_mm == pytest.approx(52.5)
    assert np.allclose(r.daily.water.irrigation_to_field_mm, 0.7 * np.array(r.daily.water.irrigation_reported_mm))
    assert r.water_balance.closes_within_tolerance and any(x.code == "IRRIGATION_LOSS_NOT_TRACKED" for x in r.warnings)
    net = adapter.run(req.model_copy(update={"irrigation": IrrigationSpec(method="net", application_efficiency_pct=70.0)}), w)
    assert net.daily.water.irrigation_to_field_mm == net.daily.water.irrigation_reported_mm and net.summary.irrigation_reported_mm > 0
    assert net.water_balance.closes_within_tolerance and any(x.code == "NET_IRRIGATION_ADDED_TO_SOIL" for x in net.warnings)
