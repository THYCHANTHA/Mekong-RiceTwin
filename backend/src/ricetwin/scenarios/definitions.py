"""The three controlled scenarios. The numbers come from `crop_engine.scenarios` (defined and fixed on Day 4 before any scenario was run); they are imported,
not copied, so there is ONE definition. DROUGHT and EXCESS_WATER are synthetic stress tests of the real 2021 weather, not forecasts and not observed weather."""
from __future__ import annotations

from datetime import date, timedelta

from ricetwin.crop_engine.models import WeatherSeries
from ricetwin.crop_engine.scenarios import DROUGHT_DAP_FIRST, DROUGHT_DAP_LAST, DROUGHT_FACTOR, EXCESS_FACTOR
from ricetwin.scenarios.models import RainfallTransformation, ScenarioDefinition, ScenarioId

STRESS_TEST_STATEMENT = (
    "DROUGHT and EXCESS WATER are controlled synthetic perturbations of the real 2021 weather record (rainfall multiplied by a documented factor). "
    "They are stress-test scenarios: not weather forecasts and not observed weather."
)
NO_FLOOD_DAMAGE_STATEMENT = (
    "The selected engine has no validated paddy waterlogging yield response: excess water cannot reduce simulated yield here. "
    "Flood damage is NOT simulated and NOT claimed; surplus water appears only as runoff, deep percolation and ponding."
)


def definitions() -> dict[ScenarioId, ScenarioDefinition]:
    return {
        "normal": ScenarioDefinition(
            scenario_id="normal", name="NORMAL", kind="BASELINE_REFERENCE",
            description="The approved baseline: the frozen 2021 NASA POWER weather for the study point, unchanged.",
            rainfall=RainfallTransformation(kind="none", factor=1.0, description="No change: rainfall as recorded."),
        ),
        "drought": ScenarioDefinition(
            scenario_id="drought", name="DROUGHT", kind="CONTROLLED_STRESS_TEST",
            description=f"Rainfall multiplied by {DROUGHT_FACTOR:g} on growing-season days {DROUGHT_DAP_FIRST} to {DROUGHT_DAP_LAST} inclusive. All other weather variables and inputs are unchanged.",
            rainfall=RainfallTransformation(
                kind="multiplier", factor=DROUGHT_FACTOR, first_day_after_planting=DROUGHT_DAP_FIRST, last_day_after_planting=DROUGHT_DAP_LAST,
                description=f"rain x {DROUGHT_FACTOR:g} on days after planting {DROUGHT_DAP_FIRST}-{DROUGHT_DAP_LAST} (planting day = day 1), inclusive",
            ),
        ),
        "excess_water": ScenarioDefinition(
            scenario_id="excess_water", name="EXCESS WATER", kind="CONTROLLED_STRESS_TEST",
            description=f"Rainfall multiplied by {EXCESS_FACTOR:g} on every day of the simulated season. All other weather variables and inputs are unchanged.",
            rainfall=RainfallTransformation(
                kind="multiplier", factor=EXCESS_FACTOR, first_day_after_planting=1, last_day_after_planting=None,
                description=f"rain x {EXCESS_FACTOR:g} on every day from planting to the end of the simulated window (the engine stops itself at maturity)",
            ),
        ),
    }


def resolve_dates(t: RainfallTransformation, planting: date, window_end: date) -> tuple[date | None, date | None]:
    """Calendar dates of the transformation window (None, None for 'none')."""
    if t.kind == "none":
        return None, None
    first = planting + timedelta(days=(t.first_day_after_planting or 1) - 1)
    last = window_end if t.last_day_after_planting is None else planting + timedelta(days=t.last_day_after_planting - 1)
    return first, last


def transformed_rain(original: WeatherSeries, t: RainfallTransformation, planting: date) -> tuple[float, ...]:
    """INDEPENDENT re-computation of the transformed rainfall from the original series and the definition (not from the engine request). Only rain changes."""
    out = []
    for d, rain in zip(original.dates, original.rain_mm):
        dap = (d - planting).days + 1
        lo = t.first_day_after_planting or 1
        hi = t.last_day_after_planting if t.last_day_after_planting is not None else 10**9
        out.append(rain * t.factor if (t.kind == "multiplier" and lo <= dap <= hi) else rain)
    return tuple(out)


def transformed_weather(original: WeatherSeries, t: RainfallTransformation, planting: date) -> WeatherSeries:
    return original.model_copy(update={"rain_mm": transformed_rain(original, t, planting)})
