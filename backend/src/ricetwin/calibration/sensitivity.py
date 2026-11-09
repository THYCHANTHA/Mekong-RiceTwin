"""Controlled sensitivity experiments on crop parameters exposed by the installed engine. THIS IS NOT CALIBRATION: no value is chosen, fitted or kept;
the experiment only measures how outputs respond, so that a future calibration with field observations knows which parameters matter.

Design:
  * baseline  : the documented Day 4 configuration with the engine's default parameters; its result hash must equal the registered baseline hash
                (it is preserved, never replaced);
  * OAT       : one parameter at a time at the low and high end of its range, all others at default;
  * LHS       : optional Latin hypercube over all ranges (deterministic seed), for interaction screening.
Ranges: WP has a LITERATURE range (AquaCrop 7.3 Reference Manual, Ch. 1: C3 crops WP* about 15-20 g/m2). Every other range is an EXPLORATORY window
around the engine default (stated percentage), NOT a literature range; timing windows respect the crop's phenology ordering. Combinations that violate the
ordering are recorded as REJECTED_CONSTRAINT and not executed.
Every experiment records: configuration hash (engine input + overrides + engine version), weather hash, engine version, parameter changes, result hash,
execution time. Same inputs -> same result hashes (tested).
"""
from __future__ import annotations

import math
import time
from datetime import datetime, timezone
from typing import Literal

import numpy as np
from pydantic import BaseModel, ConfigDict

from ricetwin.crop_engine.adapter import OspyAdapter
from ricetwin.crop_engine.exceptions import EngineError, InvalidConfigurationError
from ricetwin.crop_engine.models import SimulationRequest, SimulationResult, WeatherSeries, sha256_of
from ricetwin.scenarios.models import content_hash

RangeKind = Literal["literature", "exploratory"]


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ParameterSpec(_Frozen):
    name: str
    meaning: str
    unit: str
    low: float
    high: float
    range_kind: RangeKind
    range_source: str
    integer: bool = False
    observations_that_constrain_it: str
    expected_influence: str


class Outputs(_Frozen):
    dry_yield_t_ha: float
    fresh_yield_t_ha: float
    biomass_at_harvest_g_m2: float
    season_length_days: int
    evapotranspiration_mm: float
    transpiration_mm: float
    peak_canopy_cover_fraction: float
    harvest_index_at_harvest: float


class Experiment(_Frozen):
    experiment_id: str
    design: Literal["baseline", "oat", "lhs"]
    parameter_changes: dict[str, float]
    status: Literal["EXECUTED", "FAILED", "REJECTED_CONSTRAINT"]
    reason: str | None = None
    configuration_sha256: str
    input_sha256: str
    weather_series_sha256: str
    engine_name: str
    engine_version: str
    result_sha256: str | None
    outputs: Outputs | None
    relative_change_vs_baseline: dict[str, float] | None  # output -> (value - baseline) / baseline
    normalized_sensitivity: dict[str, float] | None  # OAT only: (dY/Y0) / (dP/P0) for each output
    executed_utc: str
    wall_seconds: float


class SensitivityReport(_Frozen):
    title: str
    status: Literal["SENSITIVITY_EXPERIMENT_NOT_CALIBRATION"] = "SENSITIVITY_EXPERIMENT_NOT_CALIBRATION"
    calibration_status: Literal["PROVISIONAL_NOT_LOCALLY_CALIBRATED"] = "PROVISIONAL_NOT_LOCALLY_CALIBRATED"
    engine_name: str
    engine_version: str
    input_sha256: str
    weather_series_sha256: str
    baseline_result_sha256: str
    baseline_parameters: dict[str, float]
    parameters: tuple[ParameterSpec, ...]
    lhs_samples: int
    lhs_seed: int
    experiments: tuple[Experiment, ...]
    ranking_by_abs_yield_sensitivity: tuple[str, ...]
    statements: tuple[str, ...]
    report_sha256: str


LIT_WP = "FAO AquaCrop 7.3 Reference Manual, Chapter 1 (Raes et al.): 'C3 crops with a WP* of about 15 to 20 g/m2' (rice is a C3 crop)"


def _expl(pct: int) -> str:
    return f"EXPLORATORY window of +/-{pct} % around the engine default; no verified literature range for Cambodian rice (see DATA_GAP_REGISTER)"


PARAMETERS: tuple[ParameterSpec, ...] = (
    ParameterSpec(name="WP", meaning="Normalised water productivity WP* (biomass per unit transpiration, normalised for ETo and CO2)", unit="g/m2", low=15.0, high=20.0,
                  range_kind="literature", range_source=LIT_WP, observations_that_constrain_it="Biomass samples over the season + transpiration/ET estimates",
                  expected_influence="Biomass and yield roughly proportional"),
    ParameterSpec(name="HI0", meaning="Reference harvest index", unit="fraction", low=0.387, high=0.473, range_kind="exploratory", range_source=_expl(10),
                  observations_that_constrain_it="Grain dry weight and above-ground biomass at harvest (crop cuts)", expected_influence="Yield proportional; biomass unchanged"),
    ParameterSpec(name="CCx", meaning="Maximum canopy cover", unit="fraction", low=0.855, high=0.99, range_kind="exploratory", range_source=_expl(10) + " (upper end capped at 0.99)",
                  observations_that_constrain_it="Canopy cover time series (photos / NDVI) near flowering", expected_influence="Transpiration, biomass, yield"),
    ParameterSpec(name="CGC_CD", meaning="Canopy growth coefficient (calendar days)", unit="fraction/day", low=0.110313, high=0.134827, range_kind="exploratory", range_source=_expl(10),
                  observations_that_constrain_it="Early-season canopy cover time series", expected_influence="Speed of canopy closure; early transpiration"),
    ParameterSpec(name="CDC_CD", meaning="Canopy decline coefficient (calendar days)", unit="fraction/day", low=0.08397, high=0.10263, range_kind="exploratory", range_source=_expl(10),
                  observations_that_constrain_it="Late-season canopy cover", expected_influence="Late transpiration; small yield effect"),
    ParameterSpec(name="MaturityCD", meaning="Days from sowing/transplanting to maturity", unit="days", low=101, high=110, integer=True, range_kind="exploratory",
                  range_source="EXPLORATORY window -3/+6 days around 104 (kept >= HIstartCD + YldFormCD = 101 to respect phenology); variety-specific in reality",
                  observations_that_constrain_it="Observed transplanting and harvest dates, phenology notes", expected_influence="Season length, ET, yield"),
    ParameterSpec(name="HIstartCD", meaning="Days to start of yield formation (flowering)", unit="days", low=62, high=68, integer=True, range_kind="exploratory",
                  range_source="EXPLORATORY window -3/+3 days around 65 (kept <= MaturityCD - YldFormCD)", observations_that_constrain_it="Observed heading/flowering dates",
                  expected_influence="Length of grain filling; yield"),
    ParameterSpec(name="Kcb", meaning="Crop transpiration coefficient at full canopy", unit="-", low=0.99, high=1.21, range_kind="exploratory", range_source=_expl(10),
                  observations_that_constrain_it="ET measurements (eddy covariance, lysimeter) or water-balance studies", expected_influence="Transpiration and water use; biomass"),
    ParameterSpec(name="Zmax", meaning="Maximum effective rooting depth", unit="m", low=0.4, high=0.6, range_kind="exploratory", range_source=_expl(20),
                  observations_that_constrain_it="Root sampling; soil-moisture profiles", expected_influence="Drought response (small under ponding)"),
    ParameterSpec(name="p_up2", meaning="Upper soil-water depletion threshold for stomatal closure stress", unit="fraction TAW", low=0.4, high=0.6, range_kind="exploratory",
                  range_source=_expl(20), observations_that_constrain_it="Soil moisture and stress responses in drought periods", expected_influence="Water-stress sensitivity"),
)
OUTPUT_FIELDS = tuple(Outputs.model_fields)


def _outputs(r: SimulationResult) -> Outputs:
    s = r.summary
    return Outputs(dry_yield_t_ha=s.dry_yield_t_ha, fresh_yield_t_ha=s.fresh_yield_t_ha, biomass_at_harvest_g_m2=r.daily.crop.biomass_g_m2[-1], season_length_days=s.season_length_days,
                   evapotranspiration_mm=s.evapotranspiration_mm, transpiration_mm=s.transpiration_mm, peak_canopy_cover_fraction=s.phenology.peak_canopy_cover_fraction,
                   harvest_index_at_harvest=r.daily.crop.harvest_index_adjusted[-1])


def configuration_sha256(req: SimulationRequest, overrides: dict[str, float], engine_version: str) -> str:
    return sha256_of({"input_sha256": req.input_sha256, "overrides": {k: overrides[k] for k in sorted(overrides)}, "engine_version": engine_version})


def phenology_ok(params: dict[str, float]) -> str | None:
    if params["HIstartCD"] + params["YldFormCD"] > params["MaturityCD"]:
        return f"HIstartCD + YldFormCD = {params['HIstartCD'] + params['YldFormCD']:g} > MaturityCD = {params['MaturityCD']:g}"
    if params["SenescenceCD"] >= params["MaturityCD"]:
        return "SenescenceCD >= MaturityCD"
    return None


def lhs(n: int, specs: tuple[ParameterSpec, ...], seed: int) -> list[dict[str, float]]:
    """Latin hypercube: each range split into n equal strata, one draw per stratum, strata permuted independently per parameter (numpy Generator, fixed seed)."""
    rng = np.random.default_rng(seed)
    cols = []
    for sp in specs:
        u = (rng.permutation(n) + rng.random(n)) / n
        v = sp.low + u * (sp.high - sp.low)
        cols.append(np.rint(v) if sp.integer else v)
    return [{sp.name: float(cols[j][i]) for j, sp in enumerate(specs)} for i in range(n)]


def run(request: SimulationRequest, weather: WeatherSeries, *, expected_baseline_sha256: str | None = None, lhs_samples: int = 0, lhs_seed: int = 20261109,
        specs: tuple[ParameterSpec, ...] = PARAMETERS, adapter_factory=OspyAdapter) -> SensitivityReport:
    meta = adapter_factory().metadata()

    def execute(eid: str, design: str, changes: dict[str, float], base: Outputs | None, base_params: dict[str, float] | None) -> tuple[Experiment, SimulationResult | None]:
        cfg = configuration_sha256(request, changes, meta.version)
        common = dict(experiment_id=eid, design=design, parameter_changes=changes, configuration_sha256=cfg, input_sha256=request.input_sha256,
                      weather_series_sha256=weather.series_sha256, engine_name=meta.name, engine_version=meta.version)
        if base_params is not None:
            why = phenology_ok({**base_params, **changes})
            if why:
                return Experiment(**common, status="REJECTED_CONSTRAINT", reason=why, result_sha256=None, outputs=None, relative_change_vs_baseline=None,
                                  normalized_sensitivity=None, executed_utc=datetime.now(timezone.utc).isoformat(), wall_seconds=0.0), None
        t0 = time.perf_counter()
        try:
            r = adapter_factory(changes or None).run(request, weather)
        except (EngineError, InvalidConfigurationError) as exc:
            return Experiment(**common, status="FAILED", reason=f"{type(exc).__name__}: {exc}", result_sha256=None, outputs=None, relative_change_vs_baseline=None,
                              normalized_sensitivity=None, executed_utc=datetime.now(timezone.utc).isoformat(), wall_seconds=time.perf_counter() - t0), None
        wall = time.perf_counter() - t0
        out = _outputs(r)
        rel = norm = None
        if base is not None:
            rel = {k: ((getattr(out, k) - getattr(base, k)) / getattr(base, k)) if getattr(base, k) else math.nan for k in OUTPUT_FIELDS}
            rel = {k: v for k, v in rel.items() if math.isfinite(v)}
            if design == "oat" and len(changes) == 1:
                (p, v), = changes.items()
                dp = (v - base_params[p]) / base_params[p]
                norm = {k: rel[k] / dp for k in rel} if dp else None
        return Experiment(**common, status="EXECUTED", result_sha256=r.result_sha256, outputs=out, relative_change_vs_baseline=rel, normalized_sensitivity=norm,
                          executed_utc=datetime.now(timezone.utc).isoformat(), wall_seconds=wall), r

    base_exp, base_res = execute("baseline", "baseline", {}, None, None)
    if base_res is None:
        raise RuntimeError(f"baseline failed: {base_exp.reason}")
    if expected_baseline_sha256 is not None and base_res.result_sha256 != expected_baseline_sha256:
        raise RuntimeError(f"baseline result hash {base_res.result_sha256} differs from the registered baseline {expected_baseline_sha256}: refusing to continue")
    params = {k: float(v) for k, v in base_res.resolved.crop_parameters.items() if isinstance(v, (int, float)) and not isinstance(v, bool)}
    for sp in specs:
        if sp.name not in params:
            raise RuntimeError(f"{sp.name} is not a resolved engine parameter")
    base_params = {sp.name: params[sp.name] for sp in specs} | {k: params[k] for k in ("YldFormCD", "SenescenceCD", "HIstartCD", "MaturityCD")}
    exps = [base_exp]
    for sp in specs:
        for tag, v in (("low", sp.low), ("high", sp.high)):
            exps.append(execute(f"oat_{sp.name}_{tag}", "oat", {sp.name: float(v)}, base_exp.outputs, base_params)[0])
    for i, sample in enumerate(lhs(lhs_samples, specs, lhs_seed) if lhs_samples else []):
        exps.append(execute(f"lhs_{i:03d}", "lhs", sample, base_exp.outputs, base_params)[0])
    score = {}
    for sp in specs:
        vals = [abs(e.normalized_sensitivity["dry_yield_t_ha"]) for e in exps if e.design == "oat" and sp.name in e.parameter_changes and e.normalized_sensitivity
                and "dry_yield_t_ha" in e.normalized_sensitivity]
        score[sp.name] = max(vals) if vals else 0.0
    draft = SensitivityReport(
        title="Crop-parameter sensitivity of the PROVISIONAL AquaCrop-OSPy PaddyRice baseline (not a calibration)", engine_name=meta.name, engine_version=meta.version,
        input_sha256=request.input_sha256, weather_series_sha256=weather.series_sha256, baseline_result_sha256=base_res.result_sha256,
        baseline_parameters={sp.name: params[sp.name] for sp in specs}, parameters=specs, lhs_samples=lhs_samples, lhs_seed=lhs_seed, experiments=tuple(exps),
        ranking_by_abs_yield_sensitivity=tuple(sorted(score, key=lambda k: (-score[k], k))),
        statements=("SENSITIVITY EXPERIMENT, NOT A CALIBRATION: no parameter value from these runs is adopted; the baseline and its result are unchanged.",
                    "Ranges other than WP are exploratory windows, not literature ranges for Cambodian rice.",
                    "Results describe the model's response for ONE configuration (2021 weather, Prey Veng point, 15 June planting); they are not field evidence."),
        report_sha256="",
    )
    return draft.model_copy(update={"report_sha256": content_hash(draft, {"report_sha256"})})
