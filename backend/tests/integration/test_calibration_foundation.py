"""Day 10 (G9): the committed reference data, the comparability assessment and the sensitivity framework on the REAL engine.
No field observation exists; nothing here calibrates the model. The baseline must stay byte-identical."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from ricetwin.calibration import sensitivity
from ricetwin.crop_engine.adapter import SENSITIVITY_PARAMETERS, OspyAdapter
from ricetwin.crop_engine.exceptions import InvalidConfigurationError

ROOT = Path(__file__).resolve().parents[3]
PROC = ROOT / "data" / "processed" / "cambodia_agriculture"
REGISTERED_BASELINE = json.loads((ROOT / "frontend" / "src" / "test-data" / "ospy_normal_2021_envelope.json").read_text(encoding="utf-8"))["result"]["result_sha256"]


@pytest.fixture(scope="module")
def stats():
    return json.loads((PROC / "cas_rice_reference_statistics.json").read_text(encoding="utf-8"))["records"]


@pytest.fixture(scope="module")
def comp():
    return json.loads((PROC / "comparability_assessment.json").read_text(encoding="utf-8"))


def rec(stats, sid, geo, rice):
    (r,) = [x for x in stats if (x["source_id"], x["geography"], x["rice_type"]) == (sid, geo, rice)]
    return r


# ---------------------------------------------------------------------------------------------------------------- committed reference data
def test_reference_records_are_complete_typed_and_traceable(stats):
    assert len(stats) == 2 * 30 * 3  # 2 surveys x (Cambodia + 4 zones + 25 provinces) x 3 paddy types
    for r in stats:
        assert r["yield_basis"] == "paddy_as_reported" and r["moisture_basis"] == "unknown" and r["season"] == "agricultural_year_all_seasons"
        assert r["data_status"] == "OFFICIAL_PUBLISHED_STATISTIC" and len(r["source_file_sha256"]) == 64 and r["cell_reference"].startswith("CropProdInput!")
        if r["yield_published_t_ha"] is not None and r["yield_from_quantity_t_ha"] is not None:
            assert abs(r["yield_published_t_ha"] - r["yield_from_quantity_t_ha"]) <= 0.005 + 1e-9  # published yields rounded to 10 kg/ha
    assert {r["rice_type"] for r in stats} == {"non_aromatic_paddy", "aromatic_paddy", "sticky_paddy"}  # never merged


def test_national_and_prey_veng_values_as_published(stats):
    # values read from the published tables (CAS 2023 report text gives the same national yields: 3,140 and 2,620 kg/ha)
    assert rec(stats, "nis_cas_2023", "Cambodia", "non_aromatic_paddy")["yield_published_t_ha"] == pytest.approx(3.14)
    assert rec(stats, "nis_cas_2023", "Cambodia", "aromatic_paddy")["yield_published_t_ha"] == pytest.approx(2.62)
    assert rec(stats, "nis_cas_2024", "Cambodia", "non_aromatic_paddy")["yield_published_t_ha"] == pytest.approx(3.20)
    pv = rec(stats, "nis_cas_2024", "Prey Veng", "non_aromatic_paddy")
    assert pv["geography_level"] == "province" and pv["yield_published_t_ha"] == pytest.approx(3.74)
    assert pv["quantity_paddy_t"] / pv["area_harvested_ha"] == pytest.approx(pv["yield_from_quantity_t_ha"])
    sticky = rec(stats, "nis_cas_2024", "Prey Veng", "sticky_paddy")
    assert sticky["yield_published_t_ha"] is None and sticky["area_harvested_ha"] is None  # not published -> missing, never 0


def test_quality_report_keeps_the_source_inconsistencies_visible():
    q = json.loads((PROC / "quality_report.json").read_text(encoding="utf-8"))
    by = {t["source_id"]: t for t in q["tables"]}
    for sid in ("nis_cas_2023", "nis_cas_2024"):
        codes = [i["code"] for i in by[sid]["issues"]]
        assert "REFERENCE_PERIOD_LABEL_MISMATCH" in codes and "MISSING_VALUE" in codes
        assert "DUPLICATE" not in codes and "UNKNOWN_GEOGRAPHY" not in codes and "YIELD_INCONSISTENT" not in codes
    assert any("impossible period" in i["message"] for i in by["nis_cas_2023"]["issues"])


def test_comparability_assessment_labels_and_no_calibration_use(comp):
    a = {x["reference"]["reference_id"]: x for x in comp["assessments"]}
    assert all(x["usable_for_calibration"] is False for x in a.values())
    assert not any(x["label"] == "COMPARABLE" for x in a.values())  # nothing matches on every dimension
    for k, x in a.items():
        if "aromatic_paddy" in k and "non_aromatic" not in k or k.endswith("_aromatic") and "non_aromatic" not in k:
            assert x["label"] == "NOT_COMPARABLE" and x["ratio_model_to_reference"] is None, k
    assert a["usda_gain_dry_season_my2024_25"]["label"] == "NOT_COMPARABLE" and a["usda_gain_milled_production"]["label"] == "NOT_COMPARABLE"
    pv = a["nis_cas_2024_prey_veng_non_aromatic_paddy"]
    assert pv["label"] == "PARTIALLY_COMPARABLE"
    lo, hi = pv["model_at_reference_basis_t_ha"]
    dry = comp["model"]["value_t_ha"]
    assert lo == pytest.approx(dry / 0.88) and hi == pytest.approx(dry / 0.86)  # screening range 12-14 % moisture from dry matter
    assert comp["model_result_sha256"] == REGISTERED_BASELINE  # the assessed value is the unchanged baseline
    assert comp["model_fresh_yield_engine_t_ha"] == pytest.approx(dry / 0.9)  # engine FreshYield = DryYield / (YldWC/100), YldWC = 90


# ---------------------------------------------------------------------------------------------------------------- adapter overrides (sensitivity only)
def test_default_adapter_is_unchanged_and_overrides_are_guarded(scenario_results, adapter, baseline):
    assert scenario_results["PaddyRice"]["normal"].result_sha256 == REGISTERED_BASELINE
    with pytest.raises(InvalidConfigurationError, match="not an allowed"):
        OspyAdapter({"Bogus": 1.0})
    with pytest.raises(InvalidConfigurationError, match="finite"):
        OspyAdapter({"HI0": float("nan")})
    req, w = baseline
    r = OspyAdapter({"HI0": 0.40}).run(req, w)
    assert r.resolved.crop_parameters["HI0"] == 0.40 and r.result_sha256 != REGISTERED_BASELINE and r.input_sha256 == req.input_sha256
    assert any(x.code == "CROP_PARAMETERS_OVERRIDDEN" and "HI0=0.4" in x.message for x in r.warnings)
    import inspect, re
    import aquacrop
    allowed = set(re.findall(r'"(\w+)"', inspect.getsource(aquacrop.entities.crop.Crop.__init__).split("allowed_keys = {")[1].split("}")[0]))
    assert set(SENSITIVITY_PARAMETERS) <= allowed  # every exposed parameter is one the installed engine accepts


# ---------------------------------------------------------------------------------------------------------------- sensitivity framework
SMALL = tuple(p for p in sensitivity.PARAMETERS if p.name in ("WP", "HI0", "MaturityCD"))


def test_sensitivity_is_reproducible_and_preserves_the_baseline(baseline):
    req, w = baseline
    a = sensitivity.run(req, w, expected_baseline_sha256=REGISTERED_BASELINE, lhs_samples=3, specs=SMALL)
    b = sensitivity.run(req, w, expected_baseline_sha256=REGISTERED_BASELINE, lhs_samples=3, specs=SMALL)
    assert a.report_sha256 == b.report_sha256 and [e.result_sha256 for e in a.experiments] == [e.result_sha256 for e in b.experiments]
    assert a.baseline_result_sha256 == REGISTERED_BASELINE and a.status == "SENSITIVITY_EXPERIMENT_NOT_CALIBRATION"
    assert a.calibration_status == "PROVISIONAL_NOT_LOCALLY_CALIBRATED"
    base = a.experiments[0]
    assert base.design == "baseline" and base.parameter_changes == {} and base.result_sha256 == REGISTERED_BASELINE
    cfgs = [e.configuration_sha256 for e in a.experiments]
    assert len(set(cfgs)) == len(cfgs) and all(e.input_sha256 == req.input_sha256 for e in a.experiments)  # overrides are part of the configuration hash
    for e in a.experiments:
        assert e.engine_version == "3.1.0" and e.weather_series_sha256 == w.series_sha256
    hi = next(e for e in a.experiments if e.experiment_id == "oat_HI0_high")
    assert hi.normalized_sensitivity["dry_yield_t_ha"] == pytest.approx(1.0, abs=1e-6)  # yield = biomass x HI: elasticity 1 (an independent check of the framework)
    assert hi.relative_change_vs_baseline["biomass_at_harvest_g_m2"] == pytest.approx(0.0, abs=1e-12)
    assert a.ranking_by_abs_yield_sensitivity[0] in {"WP", "HI0", "MaturityCD"}


def test_sensitivity_rejects_constraint_violations_and_a_changed_baseline(baseline):
    req, w = baseline
    bad = (sensitivity.PARAMETERS[0].model_copy(update={"name": "MaturityCD", "low": 90, "high": 104, "integer": True}),)
    r = sensitivity.run(req, w, specs=bad)
    low = next(e for e in r.experiments if e.experiment_id == "oat_MaturityCD_low")
    assert low.status == "REJECTED_CONSTRAINT" and low.result_sha256 is None and "MaturityCD" in low.reason
    with pytest.raises(RuntimeError, match="registered baseline"):
        sensitivity.run(req, w, expected_baseline_sha256="0" * 64, specs=SMALL)
    assert sensitivity.lhs(5, SMALL, 1) == sensitivity.lhs(5, SMALL, 1) != sensitivity.lhs(5, SMALL, 2)
    samples = sensitivity.lhs(6, SMALL, 7)
    for sp in SMALL:  # one sample per stratum
        strata = sorted(int((s[sp.name] - sp.low) / (sp.high - sp.low) * 6 - 1e-9) for s in samples)
        assert sp.integer or strata == list(range(6))
