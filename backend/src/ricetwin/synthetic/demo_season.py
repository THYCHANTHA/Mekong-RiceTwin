"""SYNTHETIC DEMONSTRATION SEASON. NOT MEASURED FARM OBSERVATIONS. NOT AquaCrop-OSPy OUTPUT. NOT A CROP MODEL.

Purpose: give the 3D front end a full-season `SimulationResult` that obeys the real crop-engine contract (`ricetwin.crop_engine.models`)
while the real engine's licensing is unresolved. Every number is produced by closed-form, hand-chosen *illustrative shapes* and a trivial
deterministic bucket for the ponded water. Nothing here is agronomically calibrated, and none of it should be quoted as a yield or water use.

Deterministic: integer arithmetic for the pseudo-random choices, `math` (not NumPy RNG) for curves, and every stored number rounded to 6 decimals,
so the committed JSON is byte-reproducible (a test regenerates it and compares).
"""
from __future__ import annotations

import hashlib
import json
import math
from datetime import date, timedelta

import numpy as np

from ricetwin.crop_engine import water_balance as wb
from ricetwin.crop_engine.derive import excess_water_indicators, phenology
from ricetwin.crop_engine.models import (
    CONTRACT_VERSION, CropSpec, DailyCrop, DailySeries, DailyWater, DailyWeatherUsed, EngineMetadata, Execution, FieldSpec, InitialWaterSpec,
    IrrigationSpec, ModelWarning, ParameterProvenance, ResolvedConfig, SeasonSummary, SimulationRequest, SimulationResult, SoilLayerResolved,
    SoilResolved, SoilSpec, TileDrainageSpec, WeatherSeries, sha256_of,
)

FIXTURE_ID = "synthetic_demo_season_v1"
FIXTURE_VERSION = "1.0.0"
NOTICE = "SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS."
PLANTING = date(2030, 6, 15)  # a future year on purpose: it cannot be mistaken for an observed season
N_DAYS = 104  # same season length as the PaddyRice calendar crop, so the timeline looks familiar (this is NOT model output)
BUND_MM = 150.0
INITIAL_PONDING_MM = 40.0
DEEP_PERC_MM_DAY = 2.0  # the clay layer's Ksat of the Paddy soil preset (a documented preset value, reused as a constant)
KC_SHAPE = 1.1  # illustrative crop-coefficient-like constant for the shapes below
BIOMASS_FINAL_G_M2 = 1800.0  # illustrative scale of the biomass curve
HI_FINAL = 0.43
HI_START_DAP, HI_FULL_DAP = 65, 84
SENESCENCE_FROM_DAP = 73
SOIL_THETA = tuple([0.54] * 5 + [0.55] * 7)  # held constant (saturated) in the fixture: soil storage never changes
THICKNESS_M = (0.1,) * 12
HEAVY_RAIN_DAP, HEAVY_RAIN_MM = 56, 125.0  # one deliberate event so that bund overtopping (runoff) can be seen
DRY_SPELL_DAP = (28, 50)  # inclusive: no rain, the ponded water falls to zero (zero-ponding state)
DRY_END_DAP_FROM = 85  # no rain until the end (pre-harvest drain-down)
_RAIN_DEPTHS = (2.0, 5.0, 9.0, 14.0, 22.0, 35.0, 48.0)


def r6(x: float) -> float:
    return round(float(x), 6)


def _smoothstep(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3.0 - 2.0 * x)


def _weather() -> tuple[list[float], list[float], list[float], list[float]]:
    tmin, tmax, rain, eto = [], [], [], []
    for i in range(N_DAYS):
        dap = i + 1
        phase = 2.0 * math.pi * i / N_DAYS
        tmin.append(r6(24.5 + 1.5 * math.sin(phase) + ((i * 7) % 5 - 2) * 0.2))
        tmax.append(r6(33.0 - 2.0 * math.cos(phase) + ((i * 3) % 7 - 3) * 0.3))
        eto.append(r6(3.9 + 0.6 * math.sin(phase + 1.0) + ((i * 11) % 7 - 3) * 0.1))
        if DRY_SPELL_DAP[0] <= dap <= DRY_SPELL_DAP[1] or dap >= DRY_END_DAP_FROM:
            rain.append(0.0)
        elif dap == HEAVY_RAIN_DAP:
            rain.append(HEAVY_RAIN_MM)
        else:
            wet = ((i * 37 + 11) % 100) < 42
            rain.append(_RAIN_DEPTHS[(i * 13 + 5) % len(_RAIN_DEPTHS)] if wet else 0.0)
    return tmin, tmax, rain, eto


def build() -> SimulationResult:
    dates = tuple(PLANTING + timedelta(days=i) for i in range(N_DAYS))
    dap = np.arange(1, N_DAYS + 1)
    tmin, tmax, rain, eto = _weather()

    # --- illustrative crop curves (closed forms; see module docstring)
    cc = np.array([r6(0.95 / (1.0 + math.exp(-0.13 * (d - 30)))) for d in dap])
    for k, d in enumerate(dap):
        if d > SENESCENCE_FROM_DAP - 1:
            cc[k] = r6(cc[k] * (1.0 - 0.45 * ((d - (SENESCENCE_FROM_DAP - 1)) / (N_DAYS - (SENESCENCE_FROM_DAP - 1))) ** 1.5))
    eto_a = np.array(eto)
    scale = BIOMASS_FINAL_G_M2 / float((cc * eto_a).sum())
    biomass = np.array([r6(v) for v in np.cumsum(cc * eto_a * scale)])
    hi = np.array([r6(HI_FINAL * _smoothstep((d - (HI_START_DAP - 1)) / (HI_FULL_DAP - (HI_START_DAP - 1)))) for d in dap])
    dry_yield = np.array([r6(b / 100.0 * h) for b, h in zip(biomass, hi)])
    fresh_yield = np.array([r6(v / 0.9) for v in dry_yield])
    gdd = np.array([r6(max(0.0, min((a + b) / 2.0, 30.0) - 8.0)) for a, b in zip(tmin, tmax)])
    gdd_cum = np.array([r6(v) for v in np.cumsum(gdd)])
    root = np.array([r6(min(0.5, 0.3 + 0.2 * d / 21.0)) for d in dap])

    # --- ponded water: a trivial bucket. Soil water is held constant, so all outflows are drawn from the pond.
    pond_prev = INITIAL_PONDING_MM
    pond, runoff, dperc, es, tr, es_pot, tr_pot = ([] for _ in range(7))
    for i in range(N_DAYS):
        tp = KC_SHAPE * eto[i] * float(cc[i])
        ep = 0.9 * eto[i] * (1.0 - float(cc[i]))
        avail = r6(pond_prev + rain[i])
        demand = tp + ep + DEEP_PERC_MM_DAY
        f = min(1.0, avail / demand) if demand > 0 else 0.0  # outflows cannot exceed the water that is there
        t_, e_, d_ = r6(tp * f), r6(ep * f), r6(DEEP_PERC_MM_DAY * f)
        after = r6(avail - t_ - e_ - d_)
        ro = r6(max(0.0, after - BUND_MM))
        p_ = r6(after - ro)
        tr.append(t_); es.append(e_); dperc.append(d_); runoff.append(ro); pond.append(p_); tr_pot.append(r6(tp)); es_pot.append(r6(ep))
        pond_prev = p_

    z = [0.0] * N_DAYS
    arr = lambda xs: np.array(xs, dtype=float)  # noqa: E731
    theta = np.tile(np.array(SOIL_THETA), (N_DAYS, 1))
    theta0 = np.array(SOIL_THETA)
    thick = np.array(THICKNESS_M)
    init_store = wb.initial_storage_mm(theta0, thick, INITIAL_PONDING_MM)
    bal = wb.evaluate(
        rain=arr(rain), irrigation_to_field=arr(z), capillary_rise=arr(z), groundwater_inflow=arr(z), runoff=arr(runoff), deep_percolation=arr(dperc),
        tile_drainage=arr(z), soil_evaporation=arr(es), transpiration=arr(tr), theta=theta, thickness_m=thick, ponded_mm=arr(pond), initial_storage=init_store,
    )
    wcheck = wb.summarize(bal["residual_mm"], bal["external_input_mm"], bal["external_output_mm"], bal["storage_change_mm"])

    weather = WeatherSeries(
        dataset_id="synthetic-demo-weather-v1", latitude=11.55, longitude=105.47,
        source_raw_sha256=hashlib.sha256(b"synthetic-demo-weather-v1:no-raw-source").hexdigest(),
        source_table_sha256=hashlib.sha256(b"synthetic-demo-weather-v1:table").hexdigest(),
        column_map={"MinTemp": "synthetic", "MaxTemp": "synthetic", "Precipitation": "synthetic", "ReferenceET": "synthetic"},
        dates=dates, tmin_c=tuple(tmin), tmax_c=tuple(tmax), rain_mm=tuple(rain), eto_mm=tuple(eto),
    )
    request = SimulationRequest(
        scenario_id="custom", label="SYNTHETIC DEMONSTRATION SEASON (not measured, not engine output)", simulation_start=PLANTING, simulation_end=dates[-1],
        crop=CropSpec(engine_crop="PaddyRice", planting_date=PLANTING), soil=SoilSpec(),
        field=FieldSpec(bunds=True, bund_height_mm=BUND_MM, initial_ponding_mm=INITIAL_PONDING_MM), irrigation=IrrigationSpec(),
        initial_water=InitialWaterSpec(per_layer=("SAT", "SAT")), weather=weather.binding(),
    )
    soil = SoilResolved(
        preset="Paddy", curve_number=77.0, readily_evaporable_water_mm=10.0, compartment_thickness_m=THICKNESS_M, modelled_depth_m=1.2,
        layers=(SoilLayerResolved(layer=1, modelled_thickness_m=0.5, theta_wp_m3_m3=0.32, theta_fc_m3_m3=0.50, theta_sat_m3_m3=0.54, ksat_mm_day=15.0),
                SoilLayerResolved(layer=2, modelled_thickness_m=0.7, theta_wp_m3_m3=0.39, theta_fc_m3_m3=0.54, theta_sat_m3_m3=0.55, ksat_mm_day=2.0)),
        tile_drainage=TileDrainageSpec(),
        note="Descriptive copy of the Paddy preset values. The synthetic fixture does not use them to compute anything except the 2 mm/day deep-percolation constant.",
    )
    resolved = ResolvedConfig(
        crop_name="NONE (synthetic curves; no engine crop file was used)",
        crop_parameters={"synthetic_canopy_peak": 0.95, "synthetic_canopy_logistic_midpoint_dap": 30, "synthetic_canopy_logistic_rate_per_day": 0.13,
                         "synthetic_senescence_from_dap": SENESCENCE_FROM_DAP, "synthetic_hi_start_dap": HI_START_DAP, "synthetic_hi_full_dap": HI_FULL_DAP,
                         "synthetic_hi_final": HI_FINAL, "synthetic_biomass_final_g_m2": BIOMASS_FINAL_G_M2},
        planting_mm_dd="06/15", soil=soil, bunds=True, bund_height_mm=BUND_MM, initial_ponding_mm=INITIAL_PONDING_MM, irrigation_method_code=0,
        irrigation=IrrigationSpec(), initial_water=InitialWaterSpec(per_layer=("SAT", "SAT")), initial_theta_m3_m3=SOIL_THETA,
        co2_reference_ppm=0.0, co2_ppm_for_simulation_year=None, weather_column_order=("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date"),
    )
    daily = DailySeries(
        dates=dates,
        weather=DailyWeatherUsed(tmin_c=tuple(tmin), tmax_c=tuple(tmax), rain_mm=tuple(rain), eto_mm=tuple(eto)),
        crop=DailyCrop(
            growing_season=(True,) * N_DAYS, days_after_planting=tuple(int(d) for d in dap), gdd_c_day=tuple(gdd), gdd_cumulative_c_day=tuple(gdd_cum),
            root_depth_m=tuple(root), canopy_cover_fraction=tuple(float(v) for v in cc), canopy_cover_no_stress_fraction=tuple(float(v) for v in cc),
            biomass_g_m2=tuple(float(v) for v in biomass), biomass_no_stress_g_m2=tuple(float(v) for v in biomass), harvest_index=tuple(float(v) for v in hi),
            harvest_index_adjusted=tuple(float(v) for v in hi), dry_yield_t_ha=tuple(float(v) for v in dry_yield), fresh_yield_t_ha=tuple(float(v) for v in fresh_yield),
            yield_potential_t_ha=tuple(float(v) for v in dry_yield),
        ),
        water=DailyWater(
            ponded_water_mm=tuple(pond), root_zone_water_mm=tuple(r6(v) for v in bal["soil_water_mm"]), irrigation_reported_mm=tuple(z), irrigation_to_field_mm=tuple(z),
            infiltration_mm=tuple(dperc), runoff_mm=tuple(runoff), deep_percolation_mm=tuple(dperc), tile_drainage_mm=tuple(z), capillary_rise_mm=tuple(z),
            groundwater_inflow_mm=tuple(z), soil_evaporation_mm=tuple(es), soil_evaporation_potential_mm=tuple(es_pot), transpiration_mm=tuple(tr),
            transpiration_potential_mm=tuple(tr_pot), soil_water_content_m3_m3=tuple(tuple(r) for r in SOIL_THETA_ROWS()),
            soil_water_mm=tuple(r6(v) for v in bal["soil_water_mm"]), total_storage_mm=tuple(r6(v) for v in bal["total_storage_mm"]),
            storage_change_mm=tuple(float(v) for v in bal["storage_change_mm"]), external_input_mm=tuple(float(v) for v in bal["external_input_mm"]),
            external_output_mm=tuple(float(v) for v in bal["external_output_mm"]), water_balance_residual_mm=tuple(float(v) for v in bal["residual_mm"]),
        ),
    )
    ph = phenology(dap, cc, root, hi)
    ex = excess_water_indicators(arr(pond), arr(rain), arr(runoff), arr(dperc), BUND_MM, True)
    et = float(arr(es).sum() + arr(tr).sum())
    rain_sum = float(arr(rain).sum())
    dy = float(dry_yield[-1])
    summary = SeasonSummary(
        planting_date=PLANTING, last_simulated_date=dates[-1], harvest_date=dates[-1] + timedelta(days=1), season_length_days=N_DAYS, harvest_step=N_DAYS - 1,
        dry_yield_t_ha=dy, fresh_yield_t_ha=float(fresh_yield[-1]), yield_potential_t_ha=dy, peak_biomass_g_m2=float(biomass.max()), rain_mm=rain_sum,
        irrigation_reported_mm=0.0, irrigation_to_field_mm=0.0, soil_evaporation_mm=float(arr(es).sum()), transpiration_mm=float(arr(tr).sum()),
        evapotranspiration_mm=et, runoff_mm=float(arr(runoff).sum()), deep_percolation_mm=float(arr(dperc).sum()), tile_drainage_mm=0.0, capillary_rise_mm=0.0,
        groundwater_inflow_mm=0.0, initial_storage_mm=init_store, final_storage_mm=float(bal["total_storage_mm"][-1]),
        water_productivity_kg_m3_rain_plus_irrigation=dy * 1000.0 / (10.0 * rain_sum) if rain_sum else 0.0,
        water_productivity_kg_m3_evapotranspiration=dy * 1000.0 / (10.0 * et) if et else 0.0, phenology=ph,
    )
    prov = tuple(
        ParameterProvenance(name=n, value=v, category="synthetic_assumption", calibrated=False, note="Hand-chosen illustrative constant of the synthetic fixture; see docs/visualization/synthetic_demo_data.md.")
        for n, v in (("all daily series", "closed-form illustrative curves + trivial pond bucket"), ("rainfall pattern", "integer-hash pseudo-pattern + 1 heavy event + 1 dry spell"),
                     ("deep percolation", f"{DEEP_PERC_MM_DAY} mm/day (Paddy preset clay Ksat, reused as a constant)"), ("co2", "not applicable (reference value 0.0 is a placeholder)"))
    )
    engine = EngineMetadata(
        name="synthetic-demo-fixture-generator", version=FIXTURE_VERSION, basis="Deterministic closed-form illustrative curves. NOT AquaCrop, NOT AquaCrop-OSPy, NOT a crop model.",
        official_fao=False, python_version="n/a", numpy_version="n/a", pandas_version="n/a", license_note="Original project code. No third-party source or data is included.",
    )
    result = SimulationResult(
        engine=engine, scenario_id="custom", label=request.label, request=request, resolved=resolved, input_sha256=request.input_sha256,
        weather_series_sha256=weather.series_sha256, weather_source_raw_sha256=weather.source_raw_sha256, daily=daily, summary=summary, water_balance=wcheck,
        excess_water=ex, parameter_provenance=prov,
        warnings=(ModelWarning(code="SYNTHETIC_FIXTURE", message=NOTICE),
                  ModelWarning(code="NOT_ENGINE_OUTPUT", message="These numbers were not produced by AquaCrop-OSPy or FAO AquaCrop and carry no agronomic meaning.")),
        execution=Execution(executed_utc="1970-01-01T00:00:00+00:00", wall_seconds=0.0),
    )
    return result.model_copy(update={"result_sha256": result.compute_hash()})


def SOIL_THETA_ROWS() -> list[tuple[float, ...]]:  # noqa: N802 - tiny helper kept next to the constant it expands
    return [SOIL_THETA for _ in range(N_DAYS)]


def to_json_text(result: SimulationResult) -> str:
    return json.dumps(result.model_dump(mode="json"), separators=(",", ":"), ensure_ascii=True, allow_nan=False) + "\n"


def manifest(result: SimulationResult, json_text: str) -> dict:
    return {
        "fixture_id": FIXTURE_ID, "fixture_version": FIXTURE_VERSION, "contract_version": CONTRACT_VERSION, "notice": NOTICE,
        "kind": "SYNTHETIC_DEMONSTRATION", "is_measured_observation": False, "is_engine_output": False,
        "generator": "backend/src/ricetwin/synthetic/demo_season.py", "generation_command": "backend\\.venv\\Scripts\\python.exe backend\\scripts\\generate_synthetic_fixture.py",
        "days": N_DAYS, "first_date": result.daily.dates[0].isoformat(), "last_date": result.daily.dates[-1].isoformat(),
        "fixture_file": "synthetic_demo_season_v1.json", "fixture_file_sha256": hashlib.sha256(json_text.encode("ascii")).hexdigest(),
        "result_sha256": result.result_sha256, "input_sha256": result.input_sha256, "request_hash_check": sha256_of(result.request.model_dump(mode="json")) == result.input_sha256,
    }
