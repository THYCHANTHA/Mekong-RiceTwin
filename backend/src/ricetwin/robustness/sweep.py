"""Multi-year and planting-date robustness sweep of the PROVISIONAL engine (requirements SCI-9 "planting date x rainfall" and SCI-10 "baseline across >= 5
POWER years; yield spread reported").

THIS IS NOT A CALIBRATION, NOT A VALIDATION AND NOT A FORECAST. It measures how the uncalibrated AquaCrop-OSPy 3.1.0 baseline responds when only the
weather year, the planting date, the rainfall scenario and the engine's crop-duration representation change. Nothing is fitted and no parameter changes.

Each cell runs through EXACTLY the path used by POST /api/simulations (SimulationService.scenario_inputs + run_prepared): same window rule, same
validation, same error codes, same provenance check. A cell therefore equals the API result for the same request (identical input and result hashes);
the documented 2021-06-15 NORMAL PaddyRice cell must reproduce the registered baseline result hash (checked by the caller).

Weather kinds (never mixed up):
  * nasa_power_daily         - NORMAL: NASA POWER daily values of the frozen dataset (2019-2023, study point 11.55 N, 105.47 E) as delivered. They are
                               reanalysis / satellite-derived estimates for a grid cell, NOT station observations and NOT field measurements.
  * synthetic_transformation - DROUGHT: the Day 4 synthetic transformation of that weather (rainfall x0 on days after planting 30-75). Not observed.
Crop representations: PaddyRice (calendar days: fixed 104-day season) and PaddyRiceGDD (thermal time: the season length follows temperature).
Planting dates are the sweep's wet-season transplanting dates, not a surveyed Cambodian crop calendar.
A cell whose planting date leaves less weather than the service minimum is NOT_RUN_INSUFFICIENT_WEATHER (never extrapolated or padded).
A cell whose season contains a weather-QA warning day of the frozen dataset is flagged, and listed in the report.
"""
from __future__ import annotations

import math
import statistics
from datetime import date
from typing import Callable, Literal

from pydantic import BaseModel, ConfigDict

from ricetwin.api.simulation_models import SimulationRunRequest
from ricetwin.api.simulation_service import ApiError, SimulationService
from ricetwin.crop_engine.models import SimulationResult
from ricetwin.scenarios.models import content_hash

YEARS: tuple[int, ...] = (2019, 2020, 2021, 2022, 2023)
PLANTING_MONTH_DAYS: tuple[tuple[int, int], ...] = ((5, 15), (6, 1), (6, 15), (7, 1), (7, 15), (8, 1))
SCENARIOS: tuple[str, ...] = ("normal", "drought")
ENGINE_CROPS: tuple[str, ...] = ("PaddyRice", "PaddyRiceGDD")
WEATHER_KIND = {"normal": "nasa_power_daily", "drought": "synthetic_transformation"}

CellStatus = Literal["EXECUTED", "NOT_RUN_INSUFFICIENT_WEATHER", "FAILED"]


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class CellOutputs(_Frozen):
    dry_yield_t_ha: float
    fresh_yield_t_ha: float
    season_length_days: int
    harvest_date: date
    rain_mm: float
    irrigation_to_field_mm: float
    evapotranspiration_mm: float
    transpiration_mm: float
    runoff_mm: float
    deep_percolation_mm: float
    peak_canopy_cover_fraction: float
    days_with_ponding: int
    max_ponded_depth_mm: float
    water_balance_closes: bool
    water_balance_max_abs_daily_residual_mm: float


class Cell(_Frozen):
    cell_id: str
    year: int
    planting_date: date
    engine_crop: str
    scenario: str
    weather_kind: Literal["nasa_power_daily", "synthetic_transformation"]
    status: CellStatus
    reason: str | None = None
    input_sha256: str | None = None
    weather_series_sha256: str | None = None
    result_sha256: str | None = None
    outputs: CellOutputs | None = None
    qa_warning_dates_in_season: tuple[date, ...] = ()


class Spread(_Frozen):
    """Descriptive statistics of EXECUTED cells only (n counts them). sd is the sample standard deviation (n-1); None when n < 2."""
    n: int
    n_not_run: int
    mean: float | None
    sd: float | None
    cv_pct: float | None
    min: float | None
    max: float | None
    range: float | None


class GroupSummary(_Frozen):
    engine_crop: str
    scenario: str
    group_by: Literal["planting_date_across_years", "year_across_planting_dates", "all_cells"]
    group_value: str
    dry_yield_t_ha: Spread
    season_length_days: Spread
    rain_mm: Spread
    evapotranspiration_mm: Spread


class DroughtEffect(_Frozen):
    """Paired difference for the same crop, year and planting date: DROUGHT (synthetic) minus NORMAL."""
    engine_crop: str
    year: int
    planting_date: date
    normal_dry_yield_t_ha: float
    drought_dry_yield_t_ha: float
    change_pct: float


class RobustnessReport(_Frozen):
    title: str
    status: Literal["ROBUSTNESS_SWEEP_NOT_VALIDATION"] = "ROBUSTNESS_SWEEP_NOT_VALIDATION"
    calibration_status: Literal["PROVISIONAL_NOT_LOCALLY_CALIBRATED"] = "PROVISIONAL_NOT_LOCALLY_CALIBRATED"
    engine_name: str
    engine_version: str
    weather_dataset_id: str
    weather_source_raw_sha256: str
    weather_first_date: date
    weather_last_date: date
    years: tuple[int, ...]
    planting_month_days: tuple[str, ...]
    scenarios: tuple[str, ...]
    engine_crops: tuple[str, ...]
    cells: tuple[Cell, ...]
    summaries: tuple[GroupSummary, ...]
    drought_effects: tuple[DroughtEffect, ...]
    qa_flagged_cells: tuple[str, ...]
    statements: tuple[str, ...]
    report_sha256: str


def spread(values: list[float], n_not_run: int = 0) -> Spread:
    """Pure descriptive statistics; nothing is filled for missing cells."""
    vals = [float(v) for v in values]
    for v in vals:
        if not math.isfinite(v):
            raise ValueError("non-finite value in a spread")
    n = len(vals)
    if n == 0:
        return Spread(n=0, n_not_run=n_not_run, mean=None, sd=None, cv_pct=None, min=None, max=None, range=None)
    mean = statistics.fmean(vals)
    sd = statistics.stdev(vals) if n >= 2 else None
    cv = (sd / mean * 100.0) if (sd is not None and mean != 0) else None
    return Spread(n=n, n_not_run=n_not_run, mean=mean, sd=sd, cv_pct=cv, min=min(vals), max=max(vals), range=max(vals) - min(vals))


def _outputs(r: SimulationResult) -> CellOutputs:
    s, x, wb = r.summary, r.excess_water, r.water_balance
    return CellOutputs(dry_yield_t_ha=s.dry_yield_t_ha, fresh_yield_t_ha=s.fresh_yield_t_ha, season_length_days=s.season_length_days, harvest_date=s.harvest_date,
                       rain_mm=s.rain_mm, irrigation_to_field_mm=s.irrigation_to_field_mm, evapotranspiration_mm=s.evapotranspiration_mm,
                       transpiration_mm=s.transpiration_mm, runoff_mm=s.runoff_mm, deep_percolation_mm=s.deep_percolation_mm,
                       peak_canopy_cover_fraction=s.phenology.peak_canopy_cover_fraction, days_with_ponding=x.days_with_ponding,
                       max_ponded_depth_mm=x.max_ponded_depth_mm, water_balance_closes=wb.closes_within_tolerance,
                       water_balance_max_abs_daily_residual_mm=wb.max_abs_daily_residual_mm)


def run_cell(service: SimulationService, year: int, month_day: tuple[int, int], engine_crop: str, scenario: str,
             qa_warning_dates: tuple[date, ...] = ()) -> tuple[Cell, SimulationResult | None]:
    planting = date(year, *month_day)
    cid = f"{engine_crop}_{scenario}_{planting.isoformat()}"
    common = dict(cell_id=cid, year=year, planting_date=planting, engine_crop=engine_crop, scenario=scenario, weather_kind=WEATHER_KIND[scenario])
    req = SimulationRunRequest(source="local_scientific", scenario=scenario, engine_crop=engine_crop, planting_date=planting)
    try:
        sreq, sw, _original = service.scenario_inputs(req)
    except ApiError as exc:
        if exc.code == "INVALID_CONFIGURATION" and any(d.get("field") == "planting_date" for d in exc.details):
            return Cell(**common, status="NOT_RUN_INSUFFICIENT_WEATHER", reason=exc.details[0]["message"]), None
        return Cell(**common, status="FAILED", reason=f"{exc.code}: {exc.message}"), None
    try:
        r = service.run_prepared(req, sreq, sw)
    except ApiError as exc:
        return Cell(**common, status="FAILED", reason=f"{exc.code}: {exc.message}", input_sha256=sreq.input_sha256, weather_series_sha256=sw.series_sha256), None
    season = (r.summary.planting_date, r.summary.last_simulated_date)
    flagged = tuple(d for d in qa_warning_dates if season[0] <= d <= season[1])
    return Cell(**common, status="EXECUTED", input_sha256=r.input_sha256, weather_series_sha256=r.weather_series_sha256, result_sha256=r.result_sha256,
                outputs=_outputs(r), qa_warning_dates_in_season=flagged), r


def _summaries(cells: list[Cell], crops, scenarios, years, mds) -> list[GroupSummary]:
    out = []

    def summarise(sel: list[Cell], crop: str, sc: str, by: str, value: str) -> GroupSummary:
        ex = [c for c in sel if c.status == "EXECUTED"]
        nr = len(sel) - len(ex)
        return GroupSummary(engine_crop=crop, scenario=sc, group_by=by, group_value=value,
                            dry_yield_t_ha=spread([c.outputs.dry_yield_t_ha for c in ex], nr), season_length_days=spread([c.outputs.season_length_days for c in ex], nr),
                            rain_mm=spread([c.outputs.rain_mm for c in ex], nr), evapotranspiration_mm=spread([c.outputs.evapotranspiration_mm for c in ex], nr))

    for crop in crops:
        for sc in scenarios:
            mine = [c for c in cells if c.engine_crop == crop and c.scenario == sc]
            for m, d in mds:
                out.append(summarise([c for c in mine if (c.planting_date.month, c.planting_date.day) == (m, d)], crop, sc, "planting_date_across_years", f"{m:02d}-{d:02d}"))
            for y in years:
                out.append(summarise([c for c in mine if c.year == y], crop, sc, "year_across_planting_dates", str(y)))
            out.append(summarise(mine, crop, sc, "all_cells", "all"))
    return out


def run(service: SimulationService, *, years: tuple[int, ...] = YEARS, planting_month_days: tuple[tuple[int, int], ...] = PLANTING_MONTH_DAYS,
        scenarios: tuple[str, ...] = SCENARIOS, engine_crops: tuple[str, ...] = ENGINE_CROPS, qa_warning_dates: tuple[date, ...] = (),
        progress: Callable[[Cell], None] | None = None) -> RobustnessReport:
    for sc in scenarios:
        if sc not in WEATHER_KIND:
            raise ValueError(f"scenario {sc!r} is not part of the robustness sweep (supported: {sorted(WEATHER_KIND)})")
    meta = service.engine_metadata()
    cells: list[Cell] = []
    for crop in engine_crops:
        for sc in scenarios:
            for y in years:
                for md in planting_month_days:
                    cell, _result = run_cell(service, y, md, crop, sc, qa_warning_dates)
                    cells.append(cell)
                    if progress:
                        progress(cell)
    if not any(c.status == "EXECUTED" for c in cells):
        raise RuntimeError("no cell executed: the sweep produced no result")
    w = service._load_weather()  # noqa: SLF001 - already loaded and verified by the service (site correspondence, hashes); only its identity is read here
    effects = []
    by_key = {(c.engine_crop, c.scenario, c.planting_date): c for c in cells}
    if "normal" in scenarios and "drought" in scenarios:
        for c in cells:
            if c.scenario != "normal" or c.status != "EXECUTED":
                continue
            d = by_key.get((c.engine_crop, "drought", c.planting_date))
            if d is None or d.status != "EXECUTED":
                continue
            n, dr = c.outputs.dry_yield_t_ha, d.outputs.dry_yield_t_ha
            effects.append(DroughtEffect(engine_crop=c.engine_crop, year=c.year, planting_date=c.planting_date, normal_dry_yield_t_ha=n, drought_dry_yield_t_ha=dr,
                                         change_pct=((dr - n) / n * 100.0) if n else 0.0))
    draft = RobustnessReport(
        title="Multi-year and planting-date robustness of the PROVISIONAL AquaCrop-OSPy baseline (not a validation)", engine_name=meta.name, engine_version=meta.version,
        weather_dataset_id=w.dataset_id, weather_source_raw_sha256=w.source_raw_sha256, weather_first_date=w.dates[0], weather_last_date=w.dates[-1],
        years=years, planting_month_days=tuple(f"{m:02d}-{d:02d}" for m, d in planting_month_days), scenarios=scenarios, engine_crops=engine_crops,
        cells=tuple(cells), summaries=tuple(_summaries(cells, engine_crops, scenarios, years, planting_month_days)), drought_effects=tuple(effects),
        qa_flagged_cells=tuple(c.cell_id for c in cells if c.qa_warning_dates_in_season),
        statements=(
            "ROBUSTNESS SWEEP, NOT A VALIDATION: no simulated value is compared with an observation; the spread describes the model's response to weather and planting date only.",
            "Yields are uncalibrated, potential-level engine outputs (about 2x the national CAS means; docs/calibration/DATA_COMPARABILITY.md); they are not forecasts for Cambodian farms.",
            "In this engine configuration weather changes yield ONLY THROUGH WATER STRESS: AquaCrop normalises water productivity by ETo, so seasons that stay ponded give the same "
            "yield whatever their radiation, temperature or ETo; the small rise from year to year is the engine's CO2 adjustment of the planting year (verified with constant CO2).",
            "NORMAL cells use NASA POWER daily estimates for one grid point (reanalysis / satellite-derived), not station observations or field measurements.",
            "DROUGHT cells use a SYNTHETIC rainfall transformation (rain x0 on days after planting 30-75); they are not observed droughts.",
            "Every cell is rainfed with the documented baseline field (bunds 150 mm, 40 mm initial ponding, Paddy soil); irrigation strategies are not swept here.",
            "No waterlogging, nutrient (fertilizer), pest, disease or lodging response is simulated; an EXCESS-WATER sweep would show no yield effect by construction and is not included.",
            "Cells without enough weather after planting are NOT_RUN (the frozen dataset ends 2023-12-31); nothing is extrapolated.",
        ),
        report_sha256="",
    )
    return draft.model_copy(update={"report_sha256": content_hash(draft, {"report_sha256"})})
