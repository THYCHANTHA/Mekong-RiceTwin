"""Scenario orchestration: runs the three scenarios SEQUENTIALLY through the existing `SimulationService` (in process; no HTTP between backend parts), checks that only
the documented rainfall transformation differs, computes metrics from the returned daily arrays, and assembles the report.

Safety is inherited, not re-implemented: the timeout, one-engine-job-at-a-time worker, provenance verification and local-only guard of the simulation service apply
to every scenario. A failed scenario fails the comparison: nothing is substituted and no partial report is returned.

Cache: results are cached by a CONTENT key (engine name + exact version, original and transformed weather hashes, the full input hash covering crop, soil, management, planting
date, and the scenario definition), so a result is never reused for another weather dataset, model version, configuration or scenario.
"""
from __future__ import annotations

import threading
from collections import OrderedDict
from dataclasses import dataclass

from ricetwin.api.simulation_models import SimulationProvenance, SimulationRunRequest
from ricetwin.api.simulation_service import SCIENTIFIC_LIMITATIONS, ApiError, SimulationService, build_provenance
from ricetwin.crop_engine.exceptions import InvalidConfigurationError, UnsupportedEngineVersionError, WeatherDataError
from ricetwin.crop_engine.models import EngineMetadata, SimulationResult, sha256_of
from ricetwin.scenarios import economics as eco
from ricetwin.scenarios.definitions import NO_FLOOD_DAMAGE_STATEMENT, STRESS_TEST_STATEMENT, definitions, resolve_dates, transformed_weather
from ricetwin.scenarios.metrics import compute_deltas, compute_metrics
from ricetwin.scenarios.models import (
    COMPARISON_API_VERSION, ComparisonReport, ComparisonRequest, ScenarioDefinition, ScenarioManifest, ScenarioManifestEntry, ScenarioOutcome,
    content_hash,
)
from ricetwin.scenarios.series import align

MAX_CACHED = 32
WEATHER_SOURCE = "NASA POWER daily reanalysis-based data (T2M_MAX, T2M_MIN, PRECTOTCORR; FAO-56 reference ET computed by this project), frozen and hash-checked"


def scenario_cache_key(engine: EngineMetadata, original_weather_sha256: str, transformed_weather_sha256: str, input_sha256: str, definition: ScenarioDefinition) -> str:
    """Content-based key. Changing ANY of these gives a different key: engine name/version, either weather hash, the full input (crop, soil, management, planting
    date, weather binding) or the scenario definition."""
    return sha256_of({
        "engine_name": engine.name, "engine_version": engine.version, "original_weather_sha256": original_weather_sha256,
        "transformed_weather_sha256": transformed_weather_sha256, "input_sha256": input_sha256, "definition": definition.model_dump(mode="json"),
    })


@dataclass(frozen=True)
class _Executed:
    result: SimulationResult
    provenance: SimulationProvenance
    simulation_id: str
    original_weather_sha256: str
    transformed_weather_sha256: str
    key: str


class ComparisonService:
    def __init__(self, simulations: SimulationService, *, max_cached: int = MAX_CACHED):
        self._sim = simulations
        self._max = max_cached
        self._lock = threading.RLock()
        self._cache: OrderedDict[str, _Executed] = OrderedDict()
        self.executions = 0  # engine executions requested through this service (for tests and monitoring)

    # ------------------------------------------------------------------------------------------ one scenario
    def _scenario(self, defn: ScenarioDefinition, req: ComparisonRequest, engine: EngineMetadata) -> _Executed:
        sim_req = SimulationRunRequest(source="local_scientific", scenario=defn.scenario_id, engine_crop=req.engine_crop, planting_date=req.planting_date)
        try:
            sreq, sw, original = self._sim.scenario_inputs(sim_req)  # validates the request and verifies the frozen dataset
        except WeatherDataError as exc:
            raise ApiError(503, "WEATHER_DATA_UNAVAILABLE", "the weather data cannot be used; nothing was executed", tuple({"field": e.field, "message": e.message} for e in exc.errors)) from exc
        except InvalidConfigurationError as exc:
            raise ApiError(422, "INVALID_CONFIGURATION", "the simulation configuration was rejected; nothing was executed", tuple({"field": e.field, "message": e.message} for e in exc.errors)) from exc
        planting = sreq.crop.planting_date
        # Independent check of the weather transformation: recompute it from the ORIGINAL series and the DEFINITION and require the engine's input to be identical.
        expected = transformed_weather(original, defn.rainfall, planting)
        if sw.series_sha256 != expected.series_sha256:
            raise ApiError(500, "WEATHER_TRANSFORMATION_MISMATCH", f"{defn.name}: the weather given to the engine differs from the documented transformation of the original series")
        if defn.rainfall.kind == "none" and sw.series_sha256 != original.series_sha256:
            raise ApiError(500, "WEATHER_TRANSFORMATION_MISMATCH", "NORMAL must use the unmodified weather")
        key = scenario_cache_key(engine, original.series_sha256, sw.series_sha256, sreq.input_sha256, defn)
        with self._lock:
            hit = self._cache.get(key)
            if hit is not None:
                self._cache.move_to_end(key)
                return hit
        outcome = self._sim.run(sim_req)  # sequential: the caller loops; timeout and local-only guard apply
        self.executions += 1
        result = outcome.result
        problems = []
        if result.input_sha256 != sreq.input_sha256:
            problems.append("the result was produced from a different input than the one prepared for this scenario")
        if result.weather_series_sha256 != sw.series_sha256:
            problems.append("the result's weather hash differs from the transformed weather prepared for this scenario")
        if result.engine.name != engine.name or result.engine.version != engine.version:
            problems.append("the result was produced by a different engine or version")
        if result.scenario_id != defn.scenario_id:
            problems.append("the result belongs to a different scenario")
        if problems:
            raise ApiError(500, "PROVENANCE_MISMATCH", f"{defn.name}: a result is inconsistent with its scenario inputs; it was refused", tuple({"problem": p} for p in problems))
        ex = _Executed(result, build_provenance(sim_req, result), f"sim_{result.result_sha256[:20]}", original.series_sha256, sw.series_sha256, key)
        with self._lock:
            self._cache[key] = ex
            while len(self._cache) > self._max:
                self._cache.popitem(last=False)
        return ex

    # ------------------------------------------------------------------------------------------ the comparison
    def compare(self, request: ComparisonRequest) -> ComparisonReport:
        try:
            engine = self._sim.engine_metadata()
        except UnsupportedEngineVersionError as exc:
            raise ApiError(503, "ENGINE_UNAVAILABLE", str(exc)) from exc
        defs = definitions()
        executed = [(defs[sid], self._scenario(defs[sid], request, engine)) for sid in request.scenarios]  # sequential; any failure aborts the whole comparison
        normal = executed[0][1].result
        # Input identity: ONLY the documented weather transformation may differ between scenarios.
        ref = normal.request.model_dump(mode="json", exclude={"scenario_id", "label", "weather"})
        for defn, ex in executed[1:]:
            if ex.result.request.model_dump(mode="json", exclude={"scenario_id", "label", "weather"}) != ref:
                raise ApiError(500, "SCENARIO_INPUT_MISMATCH", f"{defn.name}: inputs other than the documented rainfall transformation differ from NORMAL")
        inputs = request.economics or eco.EconomicsInputs()
        normal_metrics = compute_metrics(normal)
        outcomes, entries = [], []
        for defn, ex in executed:
            r = ex.result
            metrics = compute_metrics(r)
            first, last = resolve_dates(defn.rainfall, r.request.crop.planting_date, r.request.simulation_end)
            entry = ScenarioManifestEntry(
                scenario_id=defn.scenario_id, name=defn.name, description=defn.description, kind=defn.kind, engine_name=r.engine.name, engine_version=r.engine.version,
                engine_basis=r.engine.basis, model_status="PROVISIONAL", calibration_status=r.calibration_status, weather_dataset_id=r.request.weather.dataset_id,
                weather_source=WEATHER_SOURCE, weather_source_raw_sha256=r.weather_source_raw_sha256, original_weather_sha256=ex.original_weather_sha256,
                transformed_weather_sha256=ex.transformed_weather_sha256, crop=r.request.crop, soil=r.request.soil, field=r.request.field, irrigation=r.request.irrigation,
                initial_water=r.request.initial_water, co2=r.request.co2, planting_date=r.request.crop.planting_date, simulation_start=r.request.simulation_start,
                simulation_end=r.request.simulation_end, rainfall_transformation=defn.rainfall, transformation_first_date=first, transformation_last_date=last,
                input_sha256=r.input_sha256, result_sha256=r.result_sha256, cache_key=ex.key, limitations=ex.provenance.limitations,
            )
            entries.append(entry)
            outcomes.append(ScenarioOutcome(
                definition=defn, manifest=entry, simulation_id=ex.simulation_id, provenance=ex.provenance, result=r, metrics=metrics,
                deltas_vs_normal=compute_deltas(metrics, normal_metrics), economics=eco.evaluate(inputs, r.summary.dry_yield_t_ha, r.summary.fresh_yield_t_ha),
            ))
        manifest_body = ScenarioManifest(
            dataset_id=entries[0].weather_dataset_id, weather_source_raw_sha256=entries[0].weather_source_raw_sha256, engine_name=engine.name, engine_version=engine.version,
            entries=tuple(entries), manifest_sha256="",
        )
        manifest = manifest_body.model_copy(update={"manifest_sha256": content_hash(manifest_body, {"manifest_sha256"})})
        series = align({o.manifest.scenario_id: o.result for o in outcomes})
        draft = ComparisonReport(
            api_version=COMPARISON_API_VERSION, comparison_id="", request=request, economics_inputs=inputs, economics_inputs_are_defaults=request.economics is None,
            manifest=manifest, outcomes=tuple(outcomes), series=series, statements=(STRESS_TEST_STATEMENT, NO_FLOOD_DAMAGE_STATEMENT, eco.STATEMENT),
            limitations=SCIENTIFIC_LIMITATIONS, report_sha256="",
        )
        digest = content_hash(draft, {"report_sha256", "comparison_id"})
        return draft.model_copy(update={"report_sha256": digest, "comparison_id": f"cmp_{digest[:20]}"})
