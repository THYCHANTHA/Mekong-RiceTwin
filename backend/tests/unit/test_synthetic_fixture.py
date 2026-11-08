"""The synthetic demonstration season: schema validity, determinism, honesty flags, and the exported front-end schema."""
from __future__ import annotations

import hashlib
import json
from datetime import timedelta
from pathlib import Path

import pytest

from ricetwin.crop_engine.models import SimulationResult
from ricetwin.synthetic import demo_season as ds

ROOT = Path(__file__).resolve().parents[3]
FIX = ROOT / "frontend" / "src" / "fixtures"
SCHEMA = ROOT / "frontend" / "src" / "contracts" / "simulation_result.schema.json"


@pytest.fixture(scope="module")
def built() -> SimulationResult:
    return ds.build()


def test_committed_fixture_validates_against_the_real_pydantic_contract():
    text = (FIX / "synthetic_demo_season_v1.json").read_text(encoding="ascii")
    r = SimulationResult.model_validate_json(text)
    assert r.result_sha256 == r.compute_hash()
    assert r.input_sha256 == r.request.input_sha256


def test_generation_is_deterministic_and_matches_committed_bytes(built):
    again = ds.build()
    assert ds.to_json_text(built) == ds.to_json_text(again)
    assert ds.to_json_text(built) == (FIX / "synthetic_demo_season_v1.json").read_text(encoding="ascii")
    man = json.loads((FIX / "synthetic_demo_season_v1.manifest.json").read_text(encoding="ascii"))
    assert man == ds.manifest(built, ds.to_json_text(built))
    assert man["fixture_file_sha256"] == hashlib.sha256((FIX / "synthetic_demo_season_v1.json").read_bytes()).hexdigest()


def test_fixture_declares_itself_synthetic_everywhere_it_can(built):
    assert built.engine.official_fao is False
    assert "NOT AquaCrop" in built.engine.basis
    assert "SYNTHETIC" in built.label
    assert {w.code for w in built.warnings} >= {"SYNTHETIC_FIXTURE", "NOT_ENGINE_OUTPUT"}
    assert ds.NOTICE in [w.message for w in built.warnings]
    assert built.calibration_status == "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"
    assert all(p.category == "synthetic_assumption" and p.calibrated is False for p in built.parameter_provenance)
    man = json.loads((FIX / "synthetic_demo_season_v1.manifest.json").read_text(encoding="ascii"))
    assert man["is_measured_observation"] is False and man["is_engine_output"] is False and man["kind"] == "SYNTHETIC_DEMONSTRATION"


def test_dates_are_consecutive_and_in_a_future_year(built):
    d = built.daily.dates
    assert len(d) == ds.N_DAYS and d[0] == ds.PLANTING
    assert all(b - a == timedelta(days=1) for a, b in zip(d, d[1:]))
    assert d[0].year > 2026, "the synthetic season must not look like an observed one"
    assert built.summary.last_simulated_date == d[-1] and built.summary.harvest_date == d[-1] + timedelta(days=1)
    assert list(built.daily.crop.days_after_planting) == list(range(1, ds.N_DAYS + 1))


def test_every_daily_series_has_one_value_per_date(built):
    n = len(built.daily.dates)
    for group in (built.daily.weather, built.daily.crop, built.daily.water):
        for name, v in group:
            assert len(v) == n, f"{name} has {len(v)} values, expected {n}"
    assert all(len(row) == 12 for row in built.daily.water.soil_water_content_m3_m3)


def test_units_and_ranges_are_physically_consistent(built):
    c, w = built.daily.crop, built.daily.water
    assert all(0.0 <= x <= 1.0 for x in c.canopy_cover_fraction)
    assert all(0.0 <= x <= ds.BUND_MM for x in w.ponded_water_mm)
    assert all(x >= 0 for x in (*w.runoff_mm, *w.transpiration_mm, *w.soil_evaporation_mm, *w.deep_percolation_mm))
    assert all(b >= a for a, b in zip(c.biomass_g_m2, c.biomass_g_m2[1:])), "biomass must not decrease"
    assert all(t <= p + 1e-9 for t, p in zip(w.transpiration_mm, w.transpiration_potential_mm))
    assert max(c.harvest_index) == pytest.approx(ds.HI_FINAL)
    for b, h, y in zip(c.biomass_g_m2, c.harvest_index_adjusted, c.dry_yield_t_ha):
        assert y == pytest.approx(b / 100.0 * h, abs=1e-5)


def test_the_synthetic_water_balance_closes_by_the_project_equation(built):
    assert built.water_balance.closes_within_tolerance
    assert built.water_balance.max_abs_daily_residual_mm <= 1e-9


def test_fixture_exercises_the_visual_states_the_scene_must_handle(built):
    p = built.daily.water.ponded_water_mm
    assert any(x == 0.0 for x in p), "zero ponding must occur"
    assert any(x >= 0.99 * ds.BUND_MM for x in p), "bund-capacity ponding must occur"
    assert any(x > 0 for x in built.daily.water.runoff_mm), "overtopping runoff must occur"
    ph = built.summary.phenology
    assert ph.harvest_index_build_start_dap is not None and ph.senescence_start_dap is not None
    assert 1 < ph.harvest_index_build_start_dap < ph.senescence_start_dap < ph.maturity_dap


def test_exported_json_schema_matches_the_models_so_the_frontend_cannot_drift():
    expected = json.dumps(SimulationResult.model_json_schema(mode="serialization"), indent=1, sort_keys=True) + "\n"
    assert SCHEMA.read_text(encoding="utf-8") == expected
