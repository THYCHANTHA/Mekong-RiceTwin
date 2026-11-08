"""Controlled scenarios. Every scenario shares ONE baseline request; the only differences are documented weather multipliers.

Crop parameters are never touched. The drought and excess-water definitions below were fixed before any scenario was run
(Day 4) and are not tuned to produce a particular yield response.

  NORMAL        real NASA POWER weather of the baseline year, rainfed, bunds 150 mm, 40 mm initial ponding.
  DROUGHT       rainfall x 0 on days after planting 30..75 (late vegetative -> mid flowering window). Nothing else changes.
  EXCESS_WATER  rainfall x 2 on every day of the simulated period. Nothing else changes.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Literal

from .models import (
    CropSpec,
    FieldSpec,
    InitialWaterSpec,
    IrrigationSpec,
    SimulationRequest,
    SimulationResult,
    SoilSpec,
    WeatherModification,
    WeatherSeries,
)
from .weather import apply_modifications, binding_of, slice_weather

BASELINE_PLANTING = date(2021, 6, 15)  # wet-season transplanting; baseline year chosen because 2021 has no QA warning (2020 contains the 677 mm 2-day event)
BASELINE_END = date(2021, 12, 31)  # buffer: the model stops itself at maturity
BASELINE_BUND_MM = 150.0
BASELINE_INITIAL_PONDING_MM = 40.0
DROUGHT_DAP_FIRST, DROUGHT_DAP_LAST, DROUGHT_FACTOR = 30, 75, 0.0
EXCESS_FACTOR = 2.0

ScenarioKind = Literal["normal", "drought", "excess_water"]


def baseline_request(weather: WeatherSeries, engine_crop: str = "PaddyRice", *, planting: date = BASELINE_PLANTING, end: date = BASELINE_END,
                     bund_mm: float = BASELINE_BUND_MM, initial_ponding_mm: float = BASELINE_INITIAL_PONDING_MM, irrigation: IrrigationSpec | None = None,
                     label: str | None = None) -> tuple[SimulationRequest, WeatherSeries]:
    w = slice_weather(weather, planting, end)  # the series handed to the engine covers exactly the simulated window
    req = SimulationRequest(
        scenario_id="normal", label=label or f"{engine_crop} baseline {planting.year}", simulation_start=planting, simulation_end=end,
        crop=CropSpec(engine_crop=engine_crop, planting_date=planting), soil=SoilSpec(),
        field=FieldSpec(bunds=True, bund_height_mm=bund_mm, initial_ponding_mm=initial_ponding_mm),
        irrigation=irrigation or IrrigationSpec(), initial_water=InitialWaterSpec(per_layer=("SAT", "SAT")), weather=binding_of(w),
    )
    return req, w


def make_scenario(kind: ScenarioKind, base_request: SimulationRequest, base_weather: WeatherSeries) -> tuple[SimulationRequest, WeatherSeries]:
    """Derive a scenario from the baseline. The baseline weather/request are not modified (immutable)."""
    if kind == "normal":
        return base_request.model_copy(update={"scenario_id": "normal"}), base_weather
    p = base_request.crop.planting_date
    if kind == "drought":
        mod = WeatherModification(kind="rain_multiplier", start=p + timedelta(days=DROUGHT_DAP_FIRST - 1), end=p + timedelta(days=DROUGHT_DAP_LAST - 1),
                                  factor=DROUGHT_FACTOR, reason=f"drought scenario: no rainfall on days after planting {DROUGHT_DAP_FIRST}-{DROUGHT_DAP_LAST}")
        label = f"{base_request.label} - drought (rain x{DROUGHT_FACTOR:g}, DAP {DROUGHT_DAP_FIRST}-{DROUGHT_DAP_LAST})"
    elif kind == "excess_water":
        mod = WeatherModification(kind="rain_multiplier", start=base_request.simulation_start, end=base_request.simulation_end, factor=EXCESS_FACTOR,
                                  reason=f"excess-water scenario: rainfall x{EXCESS_FACTOR:g} on every simulated day")
        label = f"{base_request.label} - excess water (rain x{EXCESS_FACTOR:g})"
    else:  # pragma: no cover
        raise ValueError(f"unknown scenario {kind!r}")
    w = apply_modifications(base_weather, (mod,))
    req = base_request.model_copy(update={"scenario_id": kind, "label": label, "weather": binding_of(w)})
    return req, w


def deltas_vs_baseline(results: dict[str, SimulationResult], baseline_key: str = "normal") -> dict[str, dict[str, float]]:
    """Season-level differences relative to the baseline result (absolute and percent). Pure arithmetic on contract numbers."""
    b = results[baseline_key].summary
    out: dict[str, dict[str, float]] = {}
    for k, r in results.items():
        s = r.summary
        row = {}
        for field in ("dry_yield_t_ha", "rain_mm", "transpiration_mm", "soil_evaporation_mm", "evapotranspiration_mm", "runoff_mm", "deep_percolation_mm", "season_length_days"):
            bv, sv = getattr(b, field), getattr(s, field)
            row[f"{field}_delta"] = float(sv - bv)
            row[f"{field}_delta_pct"] = float((sv - bv) / bv * 100.0) if bv else 0.0
        out[k] = row
    return out
