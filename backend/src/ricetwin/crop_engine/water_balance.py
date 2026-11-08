"""Independent water accounting on the CONTRACT numbers only (no engine objects).

Balance for the combined storage S = soil water + ponded surface water (mm):

    S(t) - S(t-1) = P + Irr_to_field + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr

* Infiltration is an INTERNAL transfer between ponding and soil, so it is not a term (counting it would double-count).
* Irr_to_field = IrrDay x efficiency/100 for methods that apply irrigation as water at the surface (the engine passes
  only that fraction to infiltration); for the net-irrigation method the engine adds IrrDay directly to the soil.
* Transpiration includes the part taken from ponded water (engine: TrAct = TrAct_soil + TrAct_surface).
* Terms the engine does not output: none known. Water lost by application efficiency < 100 % never enters the field and
  is therefore not an input. Groundwater/capillary terms are zero unless a water table is configured (not supported here).
"""
from __future__ import annotations

import numpy as np

from .models import WaterBalanceCheck

EQUATION = "dS = P + Irr_to_field + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr   (S = soil water + ponded water; infiltration is internal)"

# Tolerance: all quantities are float64 mm with magnitudes <= ~1.2e3; one rounding step is ~1e-13 mm; a day sums <= 15 terms.
# Observed maximum residual in 13 configurations (Day 4 exploration): 2.9e-13 mm. 1e-9 mm leaves a >3000x margin and is
# still 6 orders of magnitude below any physically meaningful amount (0.001 mm).
TOLERANCE_MM = 1e-9

TERMS_INCLUDED = ("rain", "irrigation_to_field", "capillary_rise", "groundwater_inflow", "runoff", "deep_percolation", "tile_drainage",
                  "soil_evaporation", "transpiration", "soil_water_change", "ponded_water_change")
TERMS_NOT_AVAILABLE: tuple[str, ...] = ()


def soil_water_mm(theta: np.ndarray, thickness_m: np.ndarray) -> np.ndarray:
    """theta: [day, compartment] m3/m3 -> mm of water in the modelled profile."""
    return (theta * thickness_m[None, :] * 1000.0).sum(axis=1)


def initial_storage_mm(theta0: np.ndarray, thickness_m: np.ndarray, initial_ponding_mm: float) -> float:
    return float((theta0 * thickness_m * 1000.0).sum() + initial_ponding_mm)


def evaluate(
    *, rain: np.ndarray, irrigation_to_field: np.ndarray, capillary_rise: np.ndarray, groundwater_inflow: np.ndarray,
    runoff: np.ndarray, deep_percolation: np.ndarray, tile_drainage: np.ndarray, soil_evaporation: np.ndarray, transpiration: np.ndarray,
    theta: np.ndarray, thickness_m: np.ndarray, ponded_mm: np.ndarray, initial_storage: float,
) -> dict[str, np.ndarray]:
    soil = soil_water_mm(theta, thickness_m)
    total = soil + ponded_mm
    d_s = np.diff(np.concatenate([[initial_storage], total]))
    inp = rain + irrigation_to_field + capillary_rise + groundwater_inflow
    out = runoff + deep_percolation + tile_drainage + soil_evaporation + transpiration
    return {"soil_water_mm": soil, "total_storage_mm": total, "storage_change_mm": d_s, "external_input_mm": inp,
            "external_output_mm": out, "residual_mm": inp - out - d_s}


def summarize(residual: np.ndarray, inp: np.ndarray, out: np.ndarray, storage_change: np.ndarray) -> WaterBalanceCheck:
    mx = float(np.max(np.abs(residual)))
    return WaterBalanceCheck(
        equation=EQUATION, tolerance_mm=TOLERANCE_MM, max_abs_daily_residual_mm=mx, sum_residual_mm=float(residual.sum()),
        cumulative_input_mm=float(inp.sum()), cumulative_output_mm=float(out.sum()), storage_change_season_mm=float(storage_change.sum()),
        closes_within_tolerance=bool(mx <= TOLERANCE_MM), terms_included=TERMS_INCLUDED, terms_not_available=TERMS_NOT_AVAILABLE,
        notes=(
            "Engine soil-water and ponding states are end-of-day values; the initial state is computed from the selected initial water content and initial ponding.",
            "Irrigation efficiency < 100 % reduces the water entering the field; the lost fraction is not tracked by the engine and is not an input here.",
            "Transpiration includes water drawn from ponded storage by the engine (aeration-stress lag is numerically disabled for both rice crops).",
            "Groundwater table is not configured (no capillary rise or inflow); these terms are zero by construction, not by measurement.",
        ),
    )
