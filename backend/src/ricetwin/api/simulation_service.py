"""Runs a complete season for the API and returns the immutable result. No database, no worker system:
an in-process cache of finished results (immutable, deterministic), one in-flight run per configuration (repeated requests share it),
a single engine worker (runs are serialised) and a hard wait limit.

Two sources share ONE result contract:
  synthetic_demonstration : the deterministic fixture generator. NO crop model is executed. Labelled synthetic everywhere.
  local_scientific        : the OspyAdapter on the frozen weather dataset (documented baseline configuration). LOCAL ONLY: the model dependency
                            is never deployed publicly (AquaCrop-OSPy licensing is unresolved; see docs/licenses/third-party-notes.md).
A failure of the scientific source is reported as an error. It is NEVER answered with synthetic data.
"""
from __future__ import annotations

import logging
import os
import threading
from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from typing import Callable

from ricetwin.api.simulation_models import SimulationProvenance, SimulationRunRequest, SourceInfo
from ricetwin.crop_engine.adapter import OspyAdapter
from ricetwin.crop_engine.exceptions import (
    EngineError, FieldError, IncompleteOutputError, InvalidConfigurationError, UnsupportedEngineVersionError, WeatherDataError,
)
from ricetwin.crop_engine.models import InitialWaterSpec, IrrigationSpec, SimulationRequest, SimulationResult, WeatherSeries
from ricetwin.crop_engine.protocol import CropEngine
from ricetwin.crop_engine.scenarios import BASELINE_END, BASELINE_PLANTING, baseline_request, make_scenario
from ricetwin.crop_engine.weather import load_weather_series
from ricetwin.synthetic import demo_season
from ricetwin.weather.errors import WeatherError

log = logging.getLogger("ricetwin.api.simulation")

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[4] / "data" / "weather" / "prey_veng_angkor_tret_2019_2023"
DEFAULT_TIMEOUT_S = 120.0
MAX_CACHED_RESULTS = 16
ENV_DISABLE = "RICETWIN_DISABLE_LOCAL_SCIENTIFIC"
WINDOW_DAYS = 300  # weather window after planting for non-baseline planting dates
MIN_WINDOW_DAYS = 200  # below this the engine cannot complete a season (it failed with a window of 133 days; the 104-day crop needs margin)

SYNTHETIC_ENGINE_NAME = "synthetic-demo-fixture-generator"
SYNTHETIC_CODES = {"SYNTHETIC_FIXTURE", "NOT_ENGINE_OUTPUT"}

SOURCE_LABELS = {
    "synthetic_demonstration": "SYNTHETIC DEMONSTRATION - not engine output, not measured",
    "local_scientific": "LOCAL SCIENTIFIC SIMULATION - AquaCrop-OSPy, provisional, not calibrated",
}

SYNTHETIC_LIMITATIONS = (
    "Illustrative closed-form curves and a trivial pond bucket. No crop model was executed.",
    "Not AquaCrop, not AquaCrop-OSPy, not measured farm observations: the numbers carry no agronomic meaning.",
)
SCIENTIFIC_LIMITATIONS = (
    "AquaCrop-OSPy mirrors FAO AquaCrop 7.1 and is not the official FAO 7.3 software. The cross-check against FAO 7.3 is BLOCKED BY PERMISSION and has not been run.",
    "Not calibrated and not validated for Cambodia: no field observations exist.",
    "Yields are potential-level (about twice the national paddy average, secondary source). They are not forecasts.",
    "The crop file has no waterlogging response: excess water cannot reduce yield in this engine (surplus is reported separately).",
    "Initial ponding (40 mm) and bund height (150 mm) are synthetic project assumptions; one field-average result, no spatial detail.",
    "AquaCrop-OSPy licensing is unresolved: it is executed locally only and is not redistributed or deployed publicly.",
)
SCENARIO_LIMITATION = "This scenario multiplies the rainfall of the real weather series by a documented factor; it is not observed weather."


class ApiError(Exception):
    """An error with a stable machine-readable code. Rendered as {"error": {"code", "message", "details"}}."""

    def __init__(self, status: int, code: str, message: str, details: tuple[dict, ...] = ()):
        self.status, self.code, self.message, self.details = status, code, message, details
        super().__init__(f"{code}: {message}")


@dataclass(frozen=True)
class RunOutcome:
    result: SimulationResult
    cached: bool


def limitations_for(source: str, scenario: str) -> tuple[str, ...]:
    if source == "synthetic_demonstration":
        return SYNTHETIC_LIMITATIONS
    return SCIENTIFIC_LIMITATIONS + ((SCENARIO_LIMITATION,) if scenario != "normal" else ())


def build_provenance(request: SimulationRunRequest, result: SimulationResult) -> SimulationProvenance:
    synthetic = request.source == "synthetic_demonstration"
    return SimulationProvenance(
        source=request.source, source_label=SOURCE_LABELS[request.source], is_synthetic=synthetic, is_crop_model_output=not synthetic,
        engine_name=result.engine.name, engine_version=result.engine.version, engine_basis=result.engine.basis, official_fao=result.engine.official_fao,
        model_status="NOT_APPLICABLE_SYNTHETIC" if synthetic else "PROVISIONAL", calibration_status=result.calibration_status,
        scenario_id=result.scenario_id, weather_dataset_id=result.request.weather.dataset_id, weather_series_sha256=result.weather_series_sha256,
        weather_source_raw_sha256=result.weather_source_raw_sha256, simulation_start=result.request.simulation_start,
        simulation_end=result.request.simulation_end, input_sha256=result.input_sha256, result_sha256=result.result_sha256,
        contract_version=result.contract_version, executed_utc=result.execution.executed_utc, license_note=result.engine.license_note,
        limitations=limitations_for(request.source, request.scenario),
    )


def verify_provenance(request: SimulationRunRequest, result: SimulationResult) -> None:
    """The label must match what actually produced the numbers. Raises ApiError(500, PROVENANCE_MISMATCH) otherwise."""
    problems: list[str] = []
    codes = {w.code for w in result.warnings}
    if request.source == "synthetic_demonstration":
        if result.engine.name != SYNTHETIC_ENGINE_NAME:
            problems.append(f"synthetic source but engine is {result.engine.name!r}")
        if not SYNTHETIC_CODES <= codes:
            problems.append("synthetic result lacks the SYNTHETIC_FIXTURE / NOT_ENGINE_OUTPUT warnings")
        if "SYNTHETIC" not in result.label:
            problems.append("synthetic result label does not say SYNTHETIC")
    else:
        if result.engine.name != OspyAdapter.name:
            problems.append(f"scientific source but engine is {result.engine.name!r}, not {OspyAdapter.name!r}")
        if codes & SYNTHETIC_CODES or SYNTHETIC_ENGINE_NAME in result.engine.name:
            problems.append("scientific source returned a result marked synthetic")
        if result.scenario_id != request.scenario:
            problems.append(f"scenario {result.scenario_id!r} differs from the requested {request.scenario!r}")
        if result.request.crop.engine_crop != request.engine_crop:
            problems.append("engine crop differs from the request")
    if result.engine.official_fao:
        problems.append("a result claims to be the official FAO engine")
    if result.result_sha256 != result.compute_hash():
        problems.append("result_sha256 does not match the content")
    if result.input_sha256 != result.request.input_sha256:
        problems.append("input_sha256 does not match the request recorded in the result")
    if result.weather_series_sha256 != result.request.weather.series_sha256:
        problems.append("weather hash recorded in the result differs from the one in its request")
    if problems:
        raise ApiError(500, "PROVENANCE_MISMATCH", "the result's provenance is inconsistent; it was not returned", tuple({"problem": p} for p in problems))


def _field_details(errors) -> tuple[dict, ...]:
    return tuple({"field": e.field, "message": e.message} for e in errors)


def _scientific_description() -> str:
    """Local mode keeps the Day 7 wording; public mode (Day 21) says that the run happens on the shared server."""
    base = "Runs the AquaCrop-OSPy adapter on the frozen NASA POWER weather for the study point. Provisional and uncalibrated."
    if os.environ.get("RICETWIN_DEPLOYMENT_MODE", "").strip().lower() == "public":
        return base + " Runs on this public demo server, with limits on how many simulations can run."
    return base + " Local execution only."


class SimulationService:
    def __init__(
        self,
        *,
        data_dir: Path | str = DEFAULT_DATA_DIR,
        engine_factory: Callable[[], CropEngine] = OspyAdapter,
        timeout_s: float = DEFAULT_TIMEOUT_S,
        scientific_enabled: bool | None = None,
        max_cached: int = MAX_CACHED_RESULTS,
    ):
        self._data_dir = Path(data_dir)
        self._engine_factory = engine_factory
        self._timeout_s = timeout_s
        self._scientific_enabled = (os.environ.get(ENV_DISABLE, "") != "1") if scientific_enabled is None else scientific_enabled
        self._max_cached = max_cached
        self._lock = threading.RLock()
        self._cache: OrderedDict[str, SimulationResult] = OrderedDict()
        self._inflight: dict[str, Future] = {}
        self._weather: WeatherSeries | None = None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ricetwin-sim")  # one engine run at a time

    # ------------------------------------------------------------------------------------------ sources
    def _scientific_status(self) -> tuple[bool, str | None]:
        if not self._scientific_enabled:
            return False, f"disabled on this server ({ENV_DISABLE}=1)"
        try:
            from ricetwin.api.access import AccessConfigError, AccessPolicy  # local import: access has no dependency on this module

            if not AccessPolicy.from_env().engine_runs_enabled:
                return False, "switched off on this server (RICETWIN_DEPLOYMENT_MODE=server)"
        except AccessConfigError as exc:
            return False, f"the server's access configuration is unsafe: {exc}"
        if not self._data_dir.is_dir():
            return False, "the frozen weather dataset was not found"
        try:
            self._engine_factory().metadata()
        except Exception as exc:  # noqa: BLE001 - any failure to load the engine means "not available", with the reason
            return False, f"the crop engine is not available: {exc}"
        return True, None

    def sources(self) -> list[SourceInfo]:
        ok, why = self._scientific_status()
        return [
            SourceInfo(
                id="synthetic_demonstration", label="Synthetic demonstration", is_synthetic=True, runs_crop_model=False, available=True,
                scenarios=("normal",), description="A fixed, deterministic illustrative season. No crop model is executed. Not measured, not engine output.",
            ),
            SourceInfo(
                id="local_scientific", label="Local scientific simulation (AquaCrop-OSPy)", is_synthetic=False, runs_crop_model=True, available=ok,
                unavailable_reason=why, scenarios=("normal", "drought", "excess_water"),
                description=_scientific_description(),
            ),
        ]

    # ------------------------------------------------------------------------------------------ running
    def run(self, request: SimulationRunRequest) -> RunOutcome:
        if request.source == "local_scientific" and not self._scientific_enabled:
            raise ApiError(403, "LOCAL_SCIENTIFIC_DISABLED", f"local scientific simulation is disabled on this server ({ENV_DISABLE}=1)")
        key = request.cache_key
        with self._lock:
            hit = self._cache.get(key)
            if hit is not None:
                self._cache.move_to_end(key)
                return RunOutcome(hit, True)
            fut = self._inflight.get(key)
            if fut is None:  # repeated identical requests join the run that is already in flight
                fut = self._executor.submit(self._compute, request)
                self._inflight[key] = fut
                fut.add_done_callback(lambda f, k=key: self._finish(k, f))
        try:
            return RunOutcome(fut.result(timeout=self._timeout_s), False)
        except FutureTimeoutError:
            raise ApiError(504, "SIMULATION_TIMEOUT", f"the simulation did not finish within {self._timeout_s:g} s; it keeps running and an identical request will return it when ready") from None

    def _finish(self, key: str, fut: Future) -> None:
        with self._lock:
            self._inflight.pop(key, None)
            if not fut.cancelled() and fut.exception() is None:
                self._cache[key] = fut.result()
                while len(self._cache) > self._max_cached:
                    self._cache.popitem(last=False)

    # ------------------------------------------------------------------------------------------ computing (worker thread)
    def _load_weather(self) -> WeatherSeries:
        with self._lock:
            if self._weather is None:
                self._weather = load_weather_series(self._data_dir)  # verifies site correspondence and hashes; raises WeatherDataError
            return self._weather

    def _compute(self, request: SimulationRunRequest, prepared: tuple[SimulationRequest, WeatherSeries] | None = None) -> SimulationResult:
        try:
            if request.source == "synthetic_demonstration":
                result = demo_season.build()
            elif prepared is not None:  # Day 9: an engine request prepared by the caller (irrigation strategy); same worker, errors and checks as any run
                result = self._engine_factory().run(*prepared)
            else:
                result = self._compute_scientific(request)
        except ApiError:
            raise
        except InvalidConfigurationError as exc:
            raise ApiError(422, "INVALID_CONFIGURATION", "the simulation configuration was rejected; nothing was executed", _field_details(exc.errors)) from exc
        except WeatherDataError as exc:
            raise ApiError(503, "WEATHER_DATA_UNAVAILABLE", "the weather data cannot be used; nothing was executed", _field_details(exc.errors)) from exc
        except UnsupportedEngineVersionError as exc:
            raise ApiError(503, "ENGINE_UNAVAILABLE", str(exc)) from exc
        except IncompleteOutputError as exc:
            raise ApiError(422, "SIMULATION_INCOMPLETE", f"the crop did not complete a season under this configuration: {exc}") from exc
        except EngineError as exc:
            log.warning("engine error: %s", exc)
            raise ApiError(500, "ENGINE_ERROR", f"the crop engine failed: {exc}") from exc
        except Exception as exc:  # noqa: BLE001
            log.exception("unexpected simulation failure")
            raise ApiError(500, "ENGINE_ERROR", "the simulation failed unexpectedly (see the server log)") from exc
        if not result.daily.dates:
            raise ApiError(500, "EMPTY_RESULT", "the simulation returned no daily records")
        verify_provenance(request, result)
        return result

    def scenario_inputs(self, request: SimulationRunRequest, *, irrigation: IrrigationSpec | None = None, initial_ponding_mm: float | None = None,
                        initial_water: InitialWaterSpec | None = None) -> tuple[SimulationRequest, WeatherSeries, WeatherSeries]:
        """What the engine will be given for a scientific request: (engine request, weather it receives, ORIGINAL untransformed weather slice).
        No engine is run. Raises ApiError / WeatherDataError exactly as a run would.
        Day 9: `irrigation`, `initial_ponding_mm` and `initial_water` replace the documented baseline values (None keeps them, so every earlier caller is unchanged)."""
        try:
            weather = self._load_weather()
        except (OSError, KeyError, ValueError, WeatherError) as exc:  # missing / unreadable / tampered / malformed dataset (WeatherDataError is a ValueError)
            if isinstance(exc, WeatherDataError):
                raise
            raise WeatherDataError([FieldError("weather_dataset", f"cannot be read: {type(exc).__name__}: {exc}")]) from exc
        planting = request.planting_date or BASELINE_PLANTING
        # The documented baseline keeps its exact window (so its hashes stay those of the Day 4 evidence). Any other planting date gets a window of
        # WINDOW_DAYS after planting, capped at the dataset end; the engine stops itself at maturity and needs enough weather after planting.
        end = BASELINE_END if planting == BASELINE_PLANTING else min(planting + timedelta(days=WINDOW_DAYS), weather.dates[-1])
        if planting < weather.dates[0] or (end - planting).days + 1 < MIN_WINDOW_DAYS:
            raise ApiError(
                422, "INVALID_CONFIGURATION", "planting_date leaves too little weather data for a full season",
                ({"field": "planting_date", "message": f"needs at least {MIN_WINDOW_DAYS} days of weather from planting; the frozen dataset covers {weather.dates[0]} to {weather.dates[-1]}, so the latest accepted date is {weather.dates[-1] - timedelta(days=MIN_WINDOW_DAYS - 1)}"},),
            )
        extra = {} if initial_ponding_mm is None else {"initial_ponding_mm": initial_ponding_mm}
        base, w = baseline_request(weather, request.engine_crop, planting=planting, end=end, irrigation=irrigation, **extra)
        if initial_water is not None:
            base = base.model_copy(update={"initial_water": initial_water})
        sreq, sw = make_scenario(request.scenario, base, w)
        return sreq, sw, w

    def validate_prepared(self, sreq: SimulationRequest, sw: WeatherSeries) -> None:
        """Engine-side validation of a prepared request (nothing is executed). Raises ApiError(422/503) with field details."""
        try:
            self._engine_factory().validate(sreq, sw)
        except InvalidConfigurationError as exc:
            raise ApiError(422, "INVALID_CONFIGURATION", "the simulation configuration was rejected; nothing was executed", _field_details(exc.errors)) from exc
        except WeatherDataError as exc:
            raise ApiError(503, "WEATHER_DATA_UNAVAILABLE", "the weather data cannot be used; nothing was executed", _field_details(exc.errors)) from exc

    def run_prepared(self, request: SimulationRunRequest, sreq: SimulationRequest, sw: WeatherSeries) -> SimulationResult:
        """Execute a request prepared with `scenario_inputs` on the SAME single engine worker, with the same wait limit, error codes, provenance
        verification and disabled-source guard as `run`. No result cache here: callers key their own cache by content (input and weather hashes)."""
        if request.source != "local_scientific":
            raise ApiError(422, "INVALID_REQUEST", "only the local scientific source executes prepared engine requests")
        if not self._scientific_enabled:
            raise ApiError(403, "LOCAL_SCIENTIFIC_DISABLED", f"local scientific simulation is disabled on this server ({ENV_DISABLE}=1)")
        fut = self._executor.submit(self._compute, request, (sreq, sw))
        try:
            result = fut.result(self._timeout_s)  # same limit as run(); written positionally so each wait has its own mutation check
        except FutureTimeoutError:
            raise ApiError(504, "SIMULATION_TIMEOUT", f"the simulation did not finish within {self._timeout_s:g} s") from None
        if result.input_sha256 != sreq.input_sha256 or result.weather_series_sha256 != sw.series_sha256:
            raise ApiError(500, "PROVENANCE_MISMATCH", "the engine result does not belong to the prepared request; it was refused")
        return result

    def _compute_scientific(self, request: SimulationRunRequest) -> SimulationResult:
        sreq, sw, _original = self.scenario_inputs(request)
        return self._engine_factory().run(sreq, sw)

    def engine_metadata(self):
        """Name, exact version and basis of the engine that scientific runs use."""
        return self._engine_factory().metadata()
