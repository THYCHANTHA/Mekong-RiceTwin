"""Day 11: multi-year / planting-date robustness sweep (SCI-9, SCI-10) on the REAL engine through the API service path. Not a validation.
The registered baseline must be reproduced exactly; NOT_RUN cells must never be filled; synthetic weather must stay labelled."""
from __future__ import annotations

import json
import math
from datetime import date
from pathlib import Path

import pytest

from ricetwin.api.simulation_models import SimulationRunRequest
from ricetwin.api.simulation_service import SimulationService
from ricetwin.robustness import sweep
from ricetwin.scenarios.models import content_hash

ROOT = Path(__file__).resolve().parents[3]
WEATHER = ROOT / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"
EVIDENCE = ROOT / "docs" / "evidence" / "day11" / "robustness_report.json"
REGISTERED_BASELINE = json.loads((ROOT / "frontend" / "src" / "test-data" / "ospy_normal_2021_envelope.json").read_text(encoding="utf-8"))["result"]["result_sha256"]


# ---------------------------------------------------------------------------------------------------------------- pure statistics
def test_spread_known_values():
    s = sweep.spread([2.0, 4.0, 6.0], n_not_run=1)
    assert (s.n, s.n_not_run, s.mean, s.min, s.max, s.range) == (3, 1, 4.0, 2.0, 6.0, 4.0)
    assert s.sd == pytest.approx(2.0) and s.cv_pct == pytest.approx(50.0)


def test_spread_degenerate_inputs_are_explicit_not_filled():
    e = sweep.spread([], n_not_run=4)
    assert (e.n, e.n_not_run, e.mean, e.sd, e.cv_pct, e.min, e.max, e.range) == (0, 4, None, None, None, None, None, None)
    one = sweep.spread([3.5])
    assert one.mean == 3.5 and one.sd is None and one.cv_pct is None and one.range == 0.0
    zero = sweep.spread([0.0, 0.0])
    assert zero.sd == 0.0 and zero.cv_pct is None  # no division by a zero mean
    with pytest.raises(ValueError):
        sweep.spread([1.0, math.nan])


def test_unsupported_scenario_is_refused_before_any_run():
    class Boom:
        def engine_metadata(self):
            raise AssertionError("must not be reached")
    with pytest.raises(ValueError, match="excess_water"):
        sweep.run(Boom(), scenarios=("normal", "excess_water"))


# ---------------------------------------------------------------------------------------------------------------- small real sweep
@pytest.fixture(scope="module")
def service():
    return SimulationService(data_dir=WEATHER)


@pytest.fixture(scope="module")
def small(service):
    return sweep.run(service, years=(2020, 2021, 2023), planting_month_days=((6, 15), (8, 1)), scenarios=("normal", "drought"), engine_crops=("PaddyRice",),
                     qa_warning_dates=(date(2020, 6, 15), date(2022, 1, 1)))


def cell(report, cid):
    (c,) = [c for c in report.cells if c.cell_id == cid]
    return c


def test_grid_is_complete_and_late_2023_cells_are_not_run_never_filled(small):
    assert len(small.cells) == 3 * 2 * 2
    for sc in ("normal", "drought"):
        c = cell(small, f"PaddyRice_{sc}_2023-08-01")
        assert c.status == "NOT_RUN_INSUFFICIENT_WEATHER" and c.outputs is None and c.result_sha256 is None and "2023-12-31" in c.reason
    executed = [c for c in small.cells if c.status == "EXECUTED"]
    assert len(executed) == 10 and all(c.outputs is not None and len(c.result_sha256) == 64 for c in executed)


def test_baseline_cell_reproduces_the_registered_baseline(small):
    assert cell(small, "PaddyRice_normal_2021-06-15").result_sha256 == REGISTERED_BASELINE


def test_cells_equal_the_api_result_for_the_same_request(small):
    fresh = SimulationService(data_dir=WEATHER)  # independent service, ordinary run() path
    for cid, sc, d in (("PaddyRice_normal_2020-08-01", "normal", date(2020, 8, 1)), ("PaddyRice_drought_2023-06-15", "drought", date(2023, 6, 15))):
        r = fresh.run(SimulationRunRequest(source="local_scientific", scenario=sc, planting_date=d)).result
        c = cell(small, cid)
        assert (c.input_sha256, c.weather_series_sha256, c.result_sha256) == (r.input_sha256, r.weather_series_sha256, r.result_sha256)
        assert c.outputs.dry_yield_t_ha == r.summary.dry_yield_t_ha


def test_weather_kinds_are_labelled_and_synthetic_weather_differs(small):
    for c in small.cells:
        assert c.weather_kind == ("nasa_power_daily" if c.scenario == "normal" else "synthetic_transformation")
    n, d = cell(small, "PaddyRice_normal_2021-06-15"), cell(small, "PaddyRice_drought_2021-06-15")
    assert n.weather_series_sha256 != d.weather_series_sha256 and d.outputs.rain_mm < n.outputs.rain_mm


def test_different_years_and_dates_give_different_weather_and_season_dates(small):
    ex = [c for c in small.cells if c.status == "EXECUTED" and c.scenario == "normal"]
    assert len({c.weather_series_sha256 for c in ex}) == len(ex)
    for c in ex:
        assert c.outputs.season_length_days == 104  # PaddyRice is a calendar-day crop: duration does not follow the weather
        assert (c.outputs.harvest_date - c.planting_date).days == 104
        assert c.outputs.water_balance_closes


def test_qa_flags_only_seasons_that_contain_a_warning_day(small):
    assert cell(small, "PaddyRice_normal_2020-06-15").qa_warning_dates_in_season == (date(2020, 6, 15),)
    assert cell(small, "PaddyRice_normal_2020-08-01").qa_warning_dates_in_season == ()
    assert cell(small, "PaddyRice_normal_2021-06-15").qa_warning_dates_in_season == ()  # 2022-01-01 lies after the 2021 season
    assert set(small.qa_flagged_cells) == {"PaddyRice_normal_2020-06-15", "PaddyRice_drought_2020-06-15"}


def test_summaries_and_paired_effects_use_executed_cells_only(small):
    g = [s for s in small.summaries if (s.scenario, s.group_by, s.group_value) == ("normal", "planting_date_across_years", "08-01")]
    (g,) = g
    assert (g.dry_yield_t_ha.n, g.dry_yield_t_ha.n_not_run) == (2, 1)
    vals = [cell(small, f"PaddyRice_normal_{y}-08-01").outputs.dry_yield_t_ha for y in (2020, 2021)]
    assert g.dry_yield_t_ha.mean == pytest.approx(sum(vals) / 2) and g.dry_yield_t_ha.min == min(vals)
    assert len(small.drought_effects) == 5  # every executed (normal, drought) pair; the two NOT_RUN 2023-08-01 cells have no pair
    for e in small.drought_effects:
        assert e.change_pct == pytest.approx((e.drought_dry_yield_t_ha - e.normal_dry_yield_t_ha) / e.normal_dry_yield_t_ha * 100.0)


def test_report_hash_is_reproducible_and_covers_the_cells(service, small):
    again = sweep.run(service, years=(2020, 2021, 2023), planting_month_days=((6, 15), (8, 1)), scenarios=("normal", "drought"), engine_crops=("PaddyRice",),
                      qa_warning_dates=(date(2020, 6, 15), date(2022, 1, 1)))
    assert again.report_sha256 == small.report_sha256 == content_hash(small, {"report_sha256"})
    tampered = small.model_copy(update={"cells": small.cells[1:]})
    assert content_hash(tampered, {"report_sha256"}) != small.report_sha256


def test_gdd_crop_duration_follows_temperature(service):
    r = sweep.run(service, years=(2019, 2023), planting_month_days=((6, 15),), scenarios=("normal",), engine_crops=("PaddyRiceGDD",))
    lengths = {c.year: c.outputs.season_length_days for c in r.cells}
    assert all(c.status == "EXECUTED" for c in r.cells)
    assert lengths[2019] != lengths[2023] and 104 not in lengths.values()  # thermal time: the season length follows the year's temperatures (measured 100 vs 98 days)


def test_unstressed_yield_differences_between_years_are_the_co2_adjustment_only():
    """Day 11 finding, measured on the RAW engine (no adapter): with CO2 held constant, two fully ponded seasons of different years give the SAME yield, although their
    weather differs; with the default Mauna Loa series the later year yields more. AquaCrop normalises water productivity by ETo, so without water stress the weather
    cancels out. Documented in docs/robustness/ROBUSTNESS_METHOD.md."""
    from aquacrop import CO2, AquaCropModel, Crop, FieldMngt, InitialWaterContent, IrrigationManagement, Soil
    from raw_ospy import weather_df
    from ricetwin.crop_engine.weather import load_weather_series

    w = load_weather_series(WEATHER)

    def dry_yield(p: date, co2) -> float:
        fm = lambda: FieldMngt(bunds=True, z_bund=0.15, bund_water=40.0)  # noqa: E731 - the documented baseline field
        m = AquaCropModel(p.strftime("%Y/%m/%d"), f"{p.year}/12/31", weather_df(w, p, date(p.year, 12, 31)), Soil("Paddy"), Crop("PaddyRice", planting_date=f"{p.month:02d}/{p.day:02d}"),
                          InitialWaterContent(wc_type="Prop", method="Layer", depth_layer=[1, 2], value=["SAT", "SAT"]), irrigation_management=IrrigationManagement(irrigation_method=0),
                          field_management=fm(), fallow_field_management=fm(), co2_concentration=co2)
        m.run_model(till_termination=True)
        return float(m.get_simulation_results()["Dry yield (tonne/ha)"].iloc[0])

    a, b = date(2019, 6, 15), date(2022, 6, 15)
    assert dry_yield(a, CO2(constant_conc=True, current_concentration=415.0)) == pytest.approx(dry_yield(b, CO2(constant_conc=True, current_concentration=415.0)), abs=1e-9)
    assert dry_yield(b, CO2()) > dry_yield(a, CO2()) + 0.05  # default series: 2022 has more CO2 than 2019


# ---------------------------------------------------------------------------------------------------------------- committed evidence
@pytest.fixture(scope="module")
def committed():
    return sweep.RobustnessReport.model_validate_json(EVIDENCE.read_text(encoding="utf-8"))


def test_committed_report_is_self_consistent_and_meets_sci_10(committed):
    assert committed.report_sha256 == content_hash(committed, {"report_sha256"})
    assert len(committed.years) >= 5 and committed.years == sweep.YEARS  # SCI-10: >= 5 POWER years
    assert committed.status == "ROBUSTNESS_SWEEP_NOT_VALIDATION" and committed.calibration_status == "PROVISIONAL_NOT_LOCALLY_CALIBRATED"
    assert any("NOT A VALIDATION" in s for s in committed.statements) and any("SYNTHETIC" in s for s in committed.statements)
    assert len(committed.cells) == len(sweep.YEARS) * len(sweep.PLANTING_MONTH_DAYS) * len(sweep.SCENARIOS) * len(sweep.ENGINE_CROPS)
    assert cell(committed, "PaddyRice_normal_2021-06-15").result_sha256 == REGISTERED_BASELINE
    for c in committed.cells:
        assert c.weather_kind == sweep.WEATHER_KIND[c.scenario]
        if c.status == "EXECUTED":
            assert c.outputs.water_balance_closes and c.outputs.irrigation_to_field_mm == 0.0  # rainfed sweep
        else:
            assert c.status == "NOT_RUN_INSUFFICIENT_WEATHER" and c.outputs is None and c.planting_date.year == 2023


def test_committed_report_shows_weather_only_acts_through_water_stress(committed):
    """Measured property of the PROVISIONAL engine, stated in the report: within one year, NORMAL PaddyRice seasons that stayed ponded every day have the same yield
    (1e-9 t/ha) although their transpiration differs by up to tens of mm."""
    for y in sweep.YEARS:
        full = [c for c in committed.cells if c.engine_crop == "PaddyRice" and c.scenario == "normal" and c.year == y and c.status == "EXECUTED"
                and c.outputs.days_with_ponding == c.outputs.season_length_days]
        if len(full) < 2:
            continue
        ys = [c.outputs.dry_yield_t_ha for c in full]
        assert max(ys) - min(ys) < 1e-9, (y, ys)
        assert max(c.outputs.transpiration_mm for c in full) - min(c.outputs.transpiration_mm for c in full) > 5.0
    assert any("WATER STRESS" in s for s in committed.statements)


def test_committed_cells_reproduce_on_a_fresh_engine_run(committed):
    fresh = SimulationService(data_dir=WEATHER)
    for cid in ("PaddyRiceGDD_normal_2019-05-15", "PaddyRice_drought_2022-07-15", "PaddyRiceGDD_drought_2023-06-01"):
        c = cell(committed, cid)
        crop, sc, d = cid.split("_")
        r = fresh.run(SimulationRunRequest(source="local_scientific", scenario=sc, engine_crop=crop, planting_date=date.fromisoformat(d))).result
        assert (c.input_sha256, c.result_sha256) == (r.input_sha256, r.result_sha256)
