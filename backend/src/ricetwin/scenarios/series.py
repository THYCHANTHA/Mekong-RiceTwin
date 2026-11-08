"""Date-aligned daily series for comparing scenarios.

Transformations applied (and nothing else):
  1. JOIN ON CALENDAR DATE. The aligned axis is the union of all scenarios' dates, ascending. Arrays are never compared by raw position.
  2. Where a scenario has no record for a date (its season ended earlier) the value is None. It is not zero-filled, carried forward or interpolated.
  3. Cumulative channels are running sums over the scenario's own active rows (None after its season ends).
The day number after planting is carried for every date and must agree between scenarios that share a date; if it does not, the scenarios do not share a season calendar
and the series is refused.
"""
from __future__ import annotations

from datetime import date

from ricetwin.crop_engine.models import SimulationResult
from ricetwin.scenarios.metrics import active_rows
from ricetwin.scenarios.models import ComparisonSeries, ScenarioId, ScenarioValues, SeriesChannel

ALIGNMENT_NOTE = (
    "Joined on calendar date (union of dates, ascending); a date a scenario has no record for is null, never zero. Cumulative channels are running sums over each scenario's own "
    "active season rows. No interpolation, smoothing or resampling is applied."
)

# id, label, unit, transformation, extractor(result) -> list[float] aligned with result.daily rows
CHANNELS: tuple[tuple[str, str, str, str], ...] = (
    ("biomass_g_m2", "Biomass", "g/m2", "none"),
    ("canopy_cover_fraction", "Canopy cover", "fraction (0-1)", "none"),
    ("ponded_water_mm", "Ponded water depth", "mm", "none"),
    ("rainfall_mm", "Rainfall", "mm/day", "none"),
    ("transpiration_mm", "Transpiration (Tr)", "mm/day", "none"),
    ("soil_evaporation_mm", "Soil evaporation (Es)", "mm/day", "none"),
    ("runoff_mm", "Runoff", "mm/day", "none"),
    ("deep_percolation_mm", "Deep percolation", "mm/day", "none"),
    ("dry_yield_t_ha", "Dry yield to date", "t/ha", "none"),
    ("cumulative_rainfall_mm", "Cumulative rainfall", "mm", "cumulative_sum"),
    ("cumulative_evapotranspiration_mm", "Cumulative evapotranspiration (Tr + Es)", "mm", "cumulative_sum"),
    ("cumulative_runoff_mm", "Cumulative runoff", "mm", "cumulative_sum"),
    ("cumulative_deep_percolation_mm", "Cumulative deep percolation", "mm", "cumulative_sum"),
)


def _daily(r: SimulationResult, channel: str) -> list[float]:
    c, w, wx = r.daily.crop, r.daily.water, r.daily.weather
    if channel == "biomass_g_m2":
        return list(c.biomass_g_m2)
    if channel == "canopy_cover_fraction":
        return list(c.canopy_cover_fraction)
    if channel == "ponded_water_mm":
        return list(w.ponded_water_mm)
    if channel == "rainfall_mm":
        return list(wx.rain_mm)
    if channel == "transpiration_mm":
        return list(w.transpiration_mm)
    if channel == "soil_evaporation_mm":
        return list(w.soil_evaporation_mm)
    if channel == "runoff_mm":
        return list(w.runoff_mm)
    if channel == "deep_percolation_mm":
        return list(w.deep_percolation_mm)
    if channel == "dry_yield_t_ha":
        return list(c.dry_yield_t_ha)
    if channel == "cumulative_rainfall_mm":
        return list(wx.rain_mm)
    if channel == "cumulative_evapotranspiration_mm":
        return [a + b for a, b in zip(w.transpiration_mm, w.soil_evaporation_mm)]
    if channel == "cumulative_runoff_mm":
        return list(w.runoff_mm)
    if channel == "cumulative_deep_percolation_mm":
        return list(w.deep_percolation_mm)
    raise KeyError(channel)


def align(results: dict[ScenarioId, SimulationResult]) -> ComparisonSeries:
    if not results:
        raise ValueError("no results to align")
    # per scenario: date -> (row index) over ACTIVE rows only
    rows: dict[str, dict[date, int]] = {}
    for sid, r in results.items():
        idx = active_rows(r)
        if not idx:
            raise ValueError(f"{sid}: no active season rows")
        rows[sid] = {r.daily.dates[i]: i for i in idx}
    axis = sorted(set().union(*[set(m) for m in rows.values()]))
    dap: list[int | None] = []
    for d in axis:
        seen = {results[s].daily.crop.days_after_planting[m[d]] for s, m in rows.items() if d in m}
        if len(seen) > 1:
            raise ValueError(f"scenarios disagree on the day after planting for {d}: {sorted(seen)}; they do not share a season calendar")
        dap.append(next(iter(seen)) if seen else None)
    channels = []
    for cid, label, unit, transformation in CHANNELS:
        per: list[ScenarioValues] = []
        for sid, r in results.items():
            daily = _daily(r, cid)
            running = 0.0
            by_date: dict[date, float] = {}
            for i in sorted(rows[sid].values()):
                if transformation == "cumulative_sum":
                    running += daily[i]
                    by_date[r.daily.dates[i]] = running
                else:
                    by_date[r.daily.dates[i]] = daily[i]
            per.append(ScenarioValues(scenario_id=sid, values=tuple(by_date.get(d) for d in axis)))
        channels.append(SeriesChannel(id=cid, label=label, unit=unit, transformation=transformation, by_scenario=tuple(per)))  # type: ignore[arg-type]
    return ComparisonSeries(dates=tuple(axis), day_after_planting=tuple(dap), channels=tuple(channels), alignment_note=ALIGNMENT_NOTE)
