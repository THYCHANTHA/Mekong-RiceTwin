"""Day 11: how the installed engine ends a PaddyRice season (closes data gap G-8). Measured on the REAL engine through the adapter's experiment-only overrides.

Mechanism (aquacrop/solution/canopy_cover.py: canopy cover < 0.001 -> crop_dead; timestep/run_single_timestep.py: harvest when mature OR dead):
lengthening MaturityCD without moving SenescenceCD lets the canopy decline to zero first, so the season ends on that day; the harvest index has already reached
HI0 at HIstartCD + YldFormCD, so the yield does not change. Consequence for calibration: maturity cannot be fitted on its own (CALIBRATION_PROTOCOL.md)."""
from __future__ import annotations

import pytest

from ricetwin.crop_engine.adapter import OspyAdapter


def _run(weather_full, overrides):
    from ricetwin.crop_engine.scenarios import baseline_request

    req, w = baseline_request(weather_full)
    return OspyAdapter(overrides).run(req, w)


def test_default_season_ends_at_calendar_maturity(weather_full):
    r = _run(weather_full, None)
    p = r.resolved.crop_parameters
    assert r.summary.season_length_days == int(p["MaturityCD"]) == 104
    assert r.daily.crop.canopy_cover_fraction[-1] > 0.001  # still green: ended by maturity, not by canopy death
    assert r.daily.crop.harvest_index_adjusted[-1] == pytest.approx(p["HI0"])


def test_longer_maturity_alone_ends_when_the_canopy_dies_and_changes_nothing(weather_full):
    base, longer = _run(weather_full, None), _run(weather_full, {"MaturityCD": 110.0})
    p = longer.resolved.crop_parameters
    assert p["MaturityCD"] == 110.0 and p["SenescenceCD"] == base.resolved.crop_parameters["SenescenceCD"]
    assert longer.summary.season_length_days < 110  # the engine stopped before the calendar maturity
    assert longer.daily.crop.canopy_cover_fraction[-1] == 0.0  # ... on the day the canopy reached zero (crop_dead)
    assert all(c > 0 for c in longer.daily.crop.canopy_cover_fraction[:-1][-10:])
    assert p["HIstartCD"] + p["YldFormCD"] <= base.summary.season_length_days  # harvest index was complete before either season ended
    assert longer.summary.dry_yield_t_ha == pytest.approx(base.summary.dry_yield_t_ha, abs=1e-9)
    assert any(w.code == "CROP_PARAMETERS_OVERRIDDEN" for w in longer.warnings)  # experiment, recorded as such


def test_shorter_maturity_truncates_yield_formation(weather_full):
    base, shorter = _run(weather_full, None), _run(weather_full, {"MaturityCD": 101.0})
    assert shorter.summary.season_length_days == 101
    assert shorter.daily.crop.harvest_index_adjusted[-1] < base.daily.crop.harvest_index_adjusted[-1]
    assert shorter.summary.dry_yield_t_ha < base.summary.dry_yield_t_ha
