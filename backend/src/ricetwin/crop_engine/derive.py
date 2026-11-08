"""Quantities derived from the daily contract arrays: phenology milestones, excess-water indicators, parameter provenance.

Everything here uses only contract numbers (no engine objects) and is unit-tested against hand-built series.
"""
from __future__ import annotations

import numpy as np

from .models import ExcessWaterIndicators, ParameterProvenance, Phenology, SimulationRequest

SENESCENCE_DROP = 0.001  # canopy cover must fall this far (absolute fraction) below its peak to call senescence started
BUND_CAPACITY_FRACTION = 0.99  # ponded depth >= 99 % of the bund height counts as "at bund capacity"
PONDING_EPS_MM = 1e-6  # ponded depth above this counts as standing water


def _first(mask: np.ndarray) -> int | None:
    return int(np.argmax(mask)) if bool(mask.any()) else None


def phenology(dap: np.ndarray, cc: np.ndarray, root: np.ndarray, hi: np.ndarray) -> Phenology:
    """Milestones from daily outputs. Definitions (also in docs/SCIENTIFIC_METHOD.md):
    first green canopy = first day with CC > 0; max root depth = first day the (final) maximum depth is reached;
    peak canopy = first day of maximum CC; senescence start = first day after the peak with CC < peak - 0.001;
    harvest-index build start = first day with harvest index > 0; maturity = last simulated day."""
    def at(i: int | None) -> int | None:
        return None if i is None else int(dap[i])

    pk = int(np.argmax(cc))
    after = cc[pk:] < cc[pk] - SENESCENCE_DROP
    sen = None if not after.any() else pk + int(np.argmax(after))
    return Phenology(
        first_green_canopy_dap=at(_first(cc > 0)),
        max_root_depth_reached_dap=at(_first(root >= root.max() - 1e-9)),
        peak_canopy_dap=at(pk),
        senescence_start_dap=at(sen),
        harvest_index_build_start_dap=at(_first(hi > 0)),
        maturity_dap=int(dap[-1]),
        peak_canopy_cover_fraction=float(cc[pk]),
        max_root_depth_m=float(root.max()),
    )


def excess_water_indicators(ponded_mm: np.ndarray, rain_mm: np.ndarray, runoff_mm: np.ndarray, deep_perc_mm: np.ndarray, bund_height_mm: float, bunds: bool) -> ExcessWaterIndicators:
    """Water-surplus indicators, deliberately NOT fed into yield (the source crop file has no waterlogging response)."""
    ponded = ponded_mm > PONDING_EPS_MM
    at_cap = (ponded_mm >= BUND_CAPACITY_FRACTION * bund_height_mm) & bunds & (bund_height_mm > 0)
    rain = float(rain_mm.sum())
    lost = float(runoff_mm.sum() + deep_perc_mm.sum())
    return ExcessWaterIndicators(
        days_with_ponding=int(ponded.sum()),
        days_ponding_at_bund_capacity=int(at_cap.sum()),
        max_ponded_depth_mm=float(ponded_mm.max()),
        mean_ponded_depth_mm=float(ponded_mm.mean()),
        ponded_depth_mm_days=float(ponded_mm.sum()),
        overtopping_runoff_mm=float(runoff_mm.sum()),
        deep_percolation_mm=float(deep_perc_mm.sum()),
        rain_lost_to_runoff_and_percolation_fraction=(lost / rain) if rain > 0 else 0.0,
        bund_height_mm=float(bund_height_mm if bunds else 0.0),
        interpretation=(
            "Surplus-water indicators from the simulated daily state. They are NOT yield effects: the AquaCrop-OSPy PaddyRice/PaddyRiceGDD crops "
            "have aeration stress numerically disabled (Aer=-1e10, LagAer=1e10), so excess water cannot reduce their yield in this engine. "
            "Real flood damage (seedling submergence, lodging, disease) is not modelled."
        ),
    )


# Crop parameters named individually in the provenance table (all others are covered by one bulk entry).
KEY_CROP_PARAMS = ("CCx", "CGC_CD", "CDC_CD", "WP", "HI0", "Zmax", "Zmin", "PlantPop", "Tbase", "Tupp", "MaturityCD", "SenescenceCD",
                   "FloweringCD", "HIstartCD", "EmergenceCD", "MaxRootingCD", "Kcb", "Aer", "LagAer", "Maturity", "Senescence", "CGC", "CDC")


def parameter_provenance(request: SimulationRequest, crop_params: dict, n_other_params: int, co2_ppm: float | None) -> tuple[ParameterProvenance, ...]:
    src = ("AquaCrop-OSPy 3.1.0 built-in crop file; its FAO origin file PaddyRice.CRO is headed 'Default Paddy Rice, Calendar (LosBanos, 15Jan04)' "
           "(Philippines). Not calibrated to Cambodia.")
    out: list[ParameterProvenance] = []
    for k in KEY_CROP_PARAMS:
        if k in crop_params:
            note = src
            if k in ("Aer", "LagAer"):
                note = "Aeration-stress switches: Aer=-1e10 and LagAer=1e10 numerically disable waterlogging stress in the source crop (matches FAO file 'anaerobiotic point = 0')."
            out.append(ParameterProvenance(name=f"crop.{k}", value=str(crop_params[k]), category="source_model_default", calibrated=False, note=note))
    out.append(ParameterProvenance(name="crop.(other parameters)", value=f"{n_other_params} further numeric parameters", category="source_model_default", calibrated=False,
                                   note="All remaining crop parameters are the unmodified source-model defaults (full list in resolved.crop_parameters)."))
    out.append(ParameterProvenance(name="soil.preset", value="Paddy (heavy clay: 0.5 m silty-clay + clay, Ksat 15/2 mm/day, CN 77)", category="source_model_default", calibrated=False,
                                   note="Generic AquaCrop paddy soil identical to FAO PADDY.SOL values; not a Cambodian soil survey."))
    out.append(ParameterProvenance(name="soil.compartments", value=f"{len(request.soil.compartment_thickness_m)} x {request.soil.compartment_thickness_m[0]} m", category="engine_internal", calibrated=False,
                                   note="Engine default 12 x 0.1 m = 1.2 m modelled depth (the preset nominally describes 2.0 m)."))
    out.append(ParameterProvenance(name="simulation.planting_date", value=request.crop.planting_date.isoformat(), category="synthetic_assumption", calibrated=False,
                                   note="Illustrative wet-season transplanting date; not an observed Cambodian planting date."))
    out.append(ParameterProvenance(name="field.bund_height_mm", value=str(request.field.bund_height_mm), category="synthetic_assumption", calibrated=False,
                                   note="Illustrative; the FAO example soil-bund file uses 250 mm for a different purpose. No Cambodian measurement."))
    out.append(ParameterProvenance(name="field.initial_ponding_mm", value=str(request.field.initial_ponding_mm), category="synthetic_assumption", calibrated=False,
                                   note="Illustrative initial standing water at transplanting."))
    out.append(ParameterProvenance(name="initial_water.per_layer", value=",".join(request.initial_water.per_layer), category="synthetic_assumption", calibrated=False,
                                   note="Assumed saturated puddled soil at transplanting. Every layer is set explicitly (the engine would start unspecified layers at 0)."))
    out.append(ParameterProvenance(name="irrigation", value=request.irrigation.method, category="synthetic_assumption", calibrated=False,
                                   note="Scenario management choice, not an observed practice."))
    out.append(ParameterProvenance(name="co2", value="package default Mauna Loa series" + (f" ({co2_ppm} ppm for the planting year)" if co2_ppm else ""), category="source_model_default", calibrated=False,
                                   note="Engine default atmospheric CO2 series; identical across compared runs."))
    out.append(ParameterProvenance(name="weather", value=request.weather.dataset_id, category="external_gridded_data", calibrated=False,
                                   note="NASA POWER gridded estimates (MERRA-2 / CERES) for the grid cell containing the verified Prey Veng point; ETo computed with FAO-56. Not farm measurements."))
    out.append(ParameterProvenance(name="site.location", value="11.55 N, 105.47 E - Prey Veng / Svay Antor / Angkor Tret", category="cambodia_specific", calibrated=False,
                                   note="Verified by point-in-polygon; approved by the user as a representative point. Only the weather and ETo elevation are site-specific."))
    out.append(ParameterProvenance(name="calibration", value="none", category="calibrated", calibrated=False,
                                   note="No parameter has been calibrated to Cambodian data."))
    out.append(ParameterProvenance(name="field_observations", value="none", category="measured_observation", calibrated=False,
                                   note="No measured yield, phenology, soil-moisture or ponding observations exist in this project."))
    return tuple(out)
