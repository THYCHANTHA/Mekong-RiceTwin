"""Agricultural metrics, computed from the daily arrays the engine returned (NOT copied from `summary`; tests compare the two).

Season rows: the engine's output has one row per simulated day from planting to the LAST SIMULATED DAY (the harvest day); the adapter has already removed the
all-zero rows the engine writes after harvest. Metrics use the rows flagged `growing_season` (all of them), so no inactive post-harvest row can enter a growth metric.
Harvest-day handling: the last active row is the harvest day; its end-of-day state (yield, biomass) is the harvest value, and its fluxes are included in the totals.
ET = Tr + Es (transpiration + soil evaporation). Percent differences are computed only where the NORMAL value is a valid non-zero number.
"""
from __future__ import annotations

import math

from ricetwin.crop_engine.models import SimulationResult
from ricetwin.scenarios.models import MetricDelta, MetricValue

MM_TO_M3_PER_HA = 10.0  # 1 mm of water over 1 ha = 10 m3
KG_PER_TONNE = 1000.0

# id, label, group, unit, definition
SPECS: tuple[tuple[str, str, str, str, str], ...] = (
    ("dry_yield_t_ha", "Dry grain yield", "crop", "t/ha", "Dry grain yield on the harvest day (last simulated day), as returned by the engine."),
    ("biomass_at_harvest_g_m2", "Biomass at harvest", "crop", "g/m2", "Above-ground dry biomass on the harvest day."),
    ("crop_duration_days", "Crop duration", "crop", "days", "Days after planting on the last simulated day (planting day = day 1)."),
    ("peak_canopy_cover_fraction", "Peak canopy cover", "canopy", "fraction (0-1)", "Maximum daily green canopy cover over the season."),
    ("peak_canopy_day_after_planting", "Day of peak canopy", "canopy", "days after planting", "Day after planting of the first day with the maximum canopy cover."),
    ("mean_canopy_cover_fraction", "Mean canopy cover", "canopy", "fraction (0-1)", "Arithmetic mean of the daily canopy cover over the active season rows."),
    ("total_rainfall_mm", "Total rainfall", "water", "mm", "Sum of the daily rainfall given to the engine (after the scenario transformation) over the active season rows."),
    ("total_irrigation_mm", "Total irrigation", "water", "mm", "Sum of the water actually entering the field from irrigation (0 for the rainfed baseline)."),
    ("total_transpiration_mm", "Total transpiration (Tr)", "water", "mm", "Sum of daily transpiration, including water drawn from ponded storage."),
    ("total_soil_evaporation_mm", "Total soil evaporation (Es)", "water", "mm", "Sum of daily soil evaporation."),
    ("total_evapotranspiration_mm", "Total evapotranspiration (ET = Tr + Es)", "water", "mm", "Total transpiration plus total soil evaporation."),
    ("total_runoff_mm", "Total runoff", "water", "mm", "Sum of daily runoff (bund overtopping)."),
    ("total_deep_percolation_mm", "Total deep percolation", "water", "mm", "Sum of daily drainage below the modelled profile."),
    ("mean_ponded_depth_mm", "Mean ponded depth", "water", "mm", "Mean of the daily end-of-day ponded depth over the active season rows (days without ponding count as 0 mm)."),
    ("max_ponded_depth_mm", "Maximum ponded depth", "water", "mm", "Largest daily end-of-day ponded depth."),
    ("et_water_productivity_kg_m3", "ET water productivity", "productivity", "kg/m3", "Dry grain yield (kg/ha) divided by total ET converted to m3/ha (1 mm = 10 m3/ha). Defined only when ET > 0."),
    ("irrigation_water_productivity_kg_m3", "Irrigation water productivity", "productivity", "kg/m3", "Dry grain yield (kg/ha) divided by irrigation applied (m3/ha). Defined only when irrigation > 0."),
)
METRIC_IDS: tuple[str, ...] = tuple(s[0] for s in SPECS)


def active_rows(r: SimulationResult) -> list[int]:
    """Indices of the rows flagged as growing season. Rows must be contiguous from the first day: otherwise the series is not a single season."""
    idx = [i for i, g in enumerate(r.daily.crop.growing_season) if g]
    if idx and idx != list(range(idx[0], idx[0] + len(idx))):
        raise ValueError("growing-season rows are not contiguous; refusing to compute season metrics")
    return idx


def _fsum(values, idx) -> float:
    return math.fsum(values[i] for i in idx)


def compute_metrics(r: SimulationResult) -> tuple[MetricValue, ...]:
    idx = active_rows(r)
    spec = {s[0]: s for s in SPECS}

    def mv(mid: str, value: float | None, reason: str | None = None) -> MetricValue:
        _, label, group, unit, definition = spec[mid]
        ok = value is not None and math.isfinite(value)
        return MetricValue(id=mid, label=label, group=group, unit=unit, value=float(value) if ok else None, available=ok,
                           unavailable_reason=None if ok else (reason or "value is not finite"), definition=definition)

    if not idx:
        return tuple(mv(m, None, "the result has no active growing-season rows") for m in METRIC_IDS)
    c, w, wx, last = r.daily.crop, r.daily.water, r.daily.weather, idx[-1]
    tr, es = _fsum(w.transpiration_mm, idx), _fsum(w.soil_evaporation_mm, idx)
    et = tr + es
    irrigation = _fsum(w.irrigation_to_field_mm, idx)
    yield_t = c.dry_yield_t_ha[last]
    canopy = [c.canopy_cover_fraction[i] for i in idx]
    peak = max(canopy)
    ponded = [w.ponded_water_mm[i] for i in idx]
    wp_et = (yield_t * KG_PER_TONNE) / (et * MM_TO_M3_PER_HA) if et > 0.0 else None
    wp_irr = (yield_t * KG_PER_TONNE) / (irrigation * MM_TO_M3_PER_HA) if irrigation > 0.0 else None
    return (
        mv("dry_yield_t_ha", yield_t), mv("biomass_at_harvest_g_m2", c.biomass_g_m2[last]), mv("crop_duration_days", float(c.days_after_planting[last])),
        mv("peak_canopy_cover_fraction", peak), mv("peak_canopy_day_after_planting", float(c.days_after_planting[idx[canopy.index(peak)]])),
        mv("mean_canopy_cover_fraction", math.fsum(canopy) / len(canopy)),
        mv("total_rainfall_mm", _fsum(wx.rain_mm, idx)), mv("total_irrigation_mm", irrigation), mv("total_transpiration_mm", tr),
        mv("total_soil_evaporation_mm", es), mv("total_evapotranspiration_mm", et), mv("total_runoff_mm", _fsum(w.runoff_mm, idx)),
        mv("total_deep_percolation_mm", _fsum(w.deep_percolation_mm, idx)), mv("mean_ponded_depth_mm", math.fsum(ponded) / len(ponded)),
        mv("max_ponded_depth_mm", max(ponded)),
        mv("et_water_productivity_kg_m3", wp_et, "total evapotranspiration is zero: productivity per unit of ET is undefined"),
        mv("irrigation_water_productivity_kg_m3", wp_irr, "no irrigation was applied (rainfed): productivity per unit of irrigation is undefined, not infinite"),
    )


def compute_deltas(metrics: tuple[MetricValue, ...], normal: tuple[MetricValue, ...]) -> tuple[MetricDelta, ...]:
    """Absolute and percent difference relative to NORMAL. Nothing is substituted: an invalid denominator or an unavailable value gives None plus the reason."""
    out = []
    for m, n in zip(metrics, normal):
        if m.id != n.id:
            raise ValueError("metric lists are not aligned")
        if not m.available:
            out.append(MetricDelta(id=m.id, absolute=None, absolute_unavailable_reason="this scenario's value is unavailable", percent=None,
                                   percent_unavailable_reason="this scenario's value is unavailable"))
            continue
        if not n.available:
            out.append(MetricDelta(id=m.id, absolute=None, absolute_unavailable_reason="the NORMAL value is unavailable", percent=None,
                                   percent_unavailable_reason="the NORMAL value is unavailable"))
            continue
        absolute = m.value - n.value  # type: ignore[operator]
        if n.value == 0.0:
            out.append(MetricDelta(id=m.id, absolute=absolute, percent=None, percent_unavailable_reason="the NORMAL value is zero: a percentage of zero is undefined"))
        else:
            out.append(MetricDelta(id=m.id, absolute=absolute, percent=absolute / abs(n.value) * 100.0))  # type: ignore[arg-type]
    return tuple(out)
