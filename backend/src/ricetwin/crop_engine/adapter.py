"""OspyAdapter: runs ONE full season with AquaCrop-OSPy 3.1.0 and returns a `SimulationResult` (pure RiceTwin contracts).

Verified against the INSTALLED source of aquacrop==3.1.0 (see docs/SCIENTIFIC_METHOD.md, "AquaCrop-OSPy 3.1.0 facts"):
  * the weather array is built with `weather_df.values`, i.e. by COLUMN POSITION: MinTemp, MaxTemp, Precipitation, ReferenceET, Date;
  * at a season's planting date the engine resets soil water to the initial state, so the simulation starts ON the planting date;
  * `InitialWaterContent` leaves unspecified layers at 0 m3/m3, so every layer is set explicitly;
  * output arrays are allocated for the whole simulation window; rows after harvest are zero rows and are cut off here;
  * the model is executed completely before any getter is called.
"""
from __future__ import annotations

import time
from datetime import date, datetime, timedelta, timezone
from importlib import metadata as importlib_metadata

import numpy as np

from . import derive, water_balance
from .exceptions import (
    EngineExecutionError,
    FieldError,
    IncompleteOutputError,
    InvalidConfigurationError,
    UnsupportedEngineVersionError,
    WeatherDataError,
)
from .models import (
    CONTRACT_VERSION,
    DailyCrop,
    DailySeries,
    DailyWater,
    DailyWeatherUsed,
    EngineMetadata,
    Execution,
    ModelWarning,
    ResolvedConfig,
    SeasonSummary,
    SimulationRequest,
    SimulationResult,
    SoilLayerResolved,
    SoilResolved,
    WeatherSeries,
)
from .weather import validate_weather

EXPECTED_VERSION = "3.1.0"
WEATHER_COLUMN_ORDER = ("MinTemp", "MaxTemp", "Precipitation", "ReferenceET", "Date")  # positional contract of the engine
IRRIGATION_CODES = {"none": 0, "soil_moisture_threshold": 1, "schedule": 3, "net": 4, "constant_depth": 5}
SOIL_PRESET_LAYER_BOUNDARY_M = 0.5  # 'Paddy' preset: layer 1 is 0-0.5 m, layer 2 below (nominally to 2.0 m)
SOIL_PRESET_TOTAL_M = 2.0
STATE_TO_COLUMN = {"SAT": "th_s", "FC": "th_fc", "WP": "th_wp"}
# Day 10: crop parameters a sensitivity experiment may change (all are in the installed engine's Crop `allowed_keys`; verified in source and by test).
SENSITIVITY_PARAMETERS = ("WP", "HI0", "CCx", "CGC_CD", "CDC_CD", "MaturityCD", "HIstartCD", "SenescenceCD", "Kcb", "Zmax", "p_up2", "p_up3", "WPy", "dHI0")


def _t(a) -> tuple[float, ...]:
    return tuple(float(x) for x in np.asarray(a, dtype=float).ravel())


def _anniversary(d: date, years: int) -> date | None:
    try:
        return d.replace(year=d.year + years)
    except ValueError:
        return None


class OspyAdapter:
    name = "AquaCrop-OSPy"

    def __init__(self, crop_parameter_overrides: dict[str, float] | None = None):
        """Day 10: `crop_parameter_overrides` exists ONLY for sensitivity experiments (ricetwin.calibration.sensitivity). Default None: behaviour and every
        hash identical to Day 4. Names must be in SENSITIVITY_PARAMETERS (the engine itself silently ignores unknown names, so they are rejected here);
        any override is echoed in `resolved.crop_parameters` and recorded as a CROP_PARAMETERS_OVERRIDDEN warning inside the result (part of its hash)."""
        overrides = dict(crop_parameter_overrides or {})
        unknown = sorted(set(overrides) - set(SENSITIVITY_PARAMETERS))
        if unknown:
            raise InvalidConfigurationError([FieldError("crop_parameter_overrides", f"not an allowed sensitivity parameter: {', '.join(unknown)}")])
        for k, v in overrides.items():
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not np.isfinite(v):
                raise InvalidConfigurationError([FieldError(f"crop_parameter_overrides.{k}", "must be a finite number")])
        self._overrides = {k: float(overrides[k]) for k in sorted(overrides)}

    # ------------------------------------------------------------------------------------------ metadata
    def _import(self):
        try:
            import aquacrop  # noqa: PLC0415
        except Exception as exc:  # pragma: no cover - environment problem
            raise UnsupportedEngineVersionError(f"aquacrop could not be imported: {exc}") from exc
        version = importlib_metadata.version("aquacrop")
        if version != EXPECTED_VERSION:
            raise UnsupportedEngineVersionError(f"installed aquacrop is {version}; this adapter was verified only against {EXPECTED_VERSION}")
        return aquacrop

    def metadata(self) -> EngineMetadata:
        import platform

        import numpy
        import pandas

        self._import()
        return EngineMetadata(
            name=self.name,
            version=importlib_metadata.version("aquacrop"),
            basis="Independent open-source reimplementation of AquaCrop (README: mirrors FAO AquaCrop v7.1 except salinity, fertility, weeds, perennials); NOT the FAO AquaCrop 7.3 software",
            official_fao=False,
            python_version=platform.python_version(),
            numpy_version=numpy.__version__,
            pandas_version=pandas.__version__,
            license_note="Wheel METADATA classifier says MIT, wheel LICENSE file text is Apache-2.0 (discrepancy unresolved); used as an unmodified pip dependency, no source redistributed.",
        )

    # ------------------------------------------------------------------------------------------ validation
    def validate(self, request: SimulationRequest, weather: WeatherSeries) -> None:
        errs: list[FieldError] = []
        c, f, ir, soil = request.crop, request.field, request.irrigation, request.soil
        if request.schema_version != CONTRACT_VERSION:
            errs.append(FieldError("schema_version", f"unsupported {request.schema_version!r}; this adapter implements {CONTRACT_VERSION}"))
        if request.simulation_start != c.planting_date:
            errs.append(FieldError("simulation_start", "must equal crop.planting_date: the engine resets soil water to its initial state on the planting day, "
                                   "so any earlier fallow period would be silently discarded"))
        if request.simulation_end <= c.planting_date:
            errs.append(FieldError("simulation_end", "must be after the planting date"))
        if c.planting_date.month == 2 and c.planting_date.day == 29:
            errs.append(FieldError("crop.planting_date", "29 February is not supported (the engine builds MM/DD dates for every year)"))
        nxt = _anniversary(c.planting_date, 1)
        if nxt is not None and request.simulation_end >= nxt:
            errs.append(FieldError("simulation_end", f"must be before {nxt}: the engine would otherwise start a second season (one season per planting-date year)"))
        if c.harvest_date_latest is not None and not (c.planting_date < c.harvest_date_latest <= request.simulation_end):
            errs.append(FieldError("crop.harvest_date_latest", "must be after planting and not after simulation_end"))
        # soil
        cum = np.cumsum(soil.compartment_thickness_m)
        if not np.isclose(cum, SOIL_PRESET_LAYER_BOUNDARY_M, atol=1e-9).any():
            errs.append(FieldError("soil.compartment_thickness_m", f"compartment boundaries must coincide with the preset layer boundary at {SOIL_PRESET_LAYER_BOUNDARY_M} m"))
        if cum[-1] <= SOIL_PRESET_LAYER_BOUNDARY_M + 1e-9 or cum[-1] > SOIL_PRESET_TOTAL_M + 1e-9:
            errs.append(FieldError("soil.compartment_thickness_m", f"total depth must be > {SOIL_PRESET_LAYER_BOUNDARY_M} m and <= {SOIL_PRESET_TOTAL_M} m (both preset layers must be present)"))
        if len(request.initial_water.per_layer) != 2:
            errs.append(FieldError("initial_water.per_layer", "exactly 2 entries are required (one per preset layer); a missing layer would start at 0 m3/m3"))
        t = soil.tile_drainage
        if t.enabled and (t.drain_depth_m is None or t.drain_depth_m >= float(cum[-1])):
            errs.append(FieldError("soil.tile_drainage.drain_depth_m", "required and must be shallower than the modelled depth when tile drainage is enabled"))
        if not t.enabled and (t.drain_depth_m is not None or t.drain_target_m3_m3 is not None):
            errs.append(FieldError("soil.tile_drainage", "drain parameters given but enabled=false"))
        # field
        if f.bunds and f.bund_height_mm < 1.0:
            errs.append(FieldError("field.bund_height_mm", "bunds=true needs a height >= 1 mm (project rule; the engine itself ignores bunds below 0.001 mm); set bunds=false instead"))
        if not f.bunds and (f.bund_height_mm != 150.0 and f.bund_height_mm != 0.0):
            errs.append(FieldError("field.bund_height_mm", "must be 0 (or left at its default) when bunds=false"))
        if not f.bunds and f.initial_ponding_mm > 0:
            errs.append(FieldError("field.initial_ponding_mm", "standing water needs bunds (without bunds the engine keeps no surface storage)"))
        if f.bunds and f.initial_ponding_mm > f.bund_height_mm:
            errs.append(FieldError("field.initial_ponding_mm", "exceeds the bund height"))
        # irrigation
        if ir.method == "schedule":
            if not ir.schedule:
                errs.append(FieldError("irrigation.schedule", "required for method 'schedule'"))
            dates = [e.date for e in ir.schedule]
            if len(set(dates)) != len(dates):
                errs.append(FieldError("irrigation.schedule", "duplicate dates"))
            for e in ir.schedule:
                if not (c.planting_date <= e.date <= request.simulation_end):
                    errs.append(FieldError("irrigation.schedule", f"{e.date} is outside the season (the engine applies no irrigation outside the growing season)"))
                if e.depth_mm > ir.max_irrigation_mm_per_day:
                    errs.append(FieldError("irrigation.schedule", f"{e.date}: {e.depth_mm} mm exceeds max_irrigation_mm_per_day={ir.max_irrigation_mm_per_day} (the engine would silently cap it)"))
        elif ir.schedule:
            errs.append(FieldError("irrigation.schedule", f"given but method is {ir.method!r}"))
        if ir.method == "constant_depth":
            if ir.constant_depth_mm <= 0:
                errs.append(FieldError("irrigation.constant_depth_mm", "must be > 0 for method 'constant_depth'"))
            if ir.constant_depth_mm > ir.max_irrigation_mm_per_day:
                errs.append(FieldError("irrigation.constant_depth_mm", "exceeds max_irrigation_mm_per_day (the engine would silently cap it)"))
        elif ir.constant_depth_mm != 0:
            errs.append(FieldError("irrigation.constant_depth_mm", f"given but method is {ir.method!r}"))
        if errs:
            raise InvalidConfigurationError(errs)
        # weather
        werrs = validate_weather(weather, request.simulation_start, request.simulation_end)
        b = request.weather
        if (b.dataset_id, b.source_raw_sha256, b.source_table_sha256) != (weather.dataset_id, weather.source_raw_sha256, weather.source_table_sha256):
            werrs.append(FieldError("weather", "request.weather does not refer to the supplied weather series (dataset id / source hashes differ)"))
        try:
            series_hash = weather.series_sha256
        except ValueError:  # non-finite numbers cannot be hashed; they are already reported above
            series_hash = None
        if series_hash is not None and b.series_sha256 != series_hash:
            werrs.append(FieldError("weather.series_sha256", "request hash differs from the supplied series (series was changed after the request was built)"))
        if tuple(b.modifications) != tuple(weather.modifications):
            werrs.append(FieldError("weather.modifications", "request and series disagree about applied modifications"))
        if werrs:
            raise WeatherDataError(werrs)

    # ------------------------------------------------------------------------------------------ run
    def run(self, request: SimulationRequest, weather: WeatherSeries) -> SimulationResult:
        self.validate(request, weather)
        ac = self._import()
        import pandas as pd

        pl = request.crop.planting_date
        planting_mm_dd = f"{pl.month:02d}/{pl.day:02d}"
        i0 = (request.simulation_start - weather.dates[0]).days
        i1 = (request.simulation_end - weather.dates[0]).days + 1
        # Column ORDER is the engine's input contract (positional).
        wdf = pd.DataFrame({
            "MinTemp": np.array(weather.tmin_c[i0:i1], dtype=float), "MaxTemp": np.array(weather.tmax_c[i0:i1], dtype=float),
            "Precipitation": np.array(weather.rain_mm[i0:i1], dtype=float), "ReferenceET": np.array(weather.eto_mm[i0:i1], dtype=float),
            "Date": pd.to_datetime([d.isoformat() for d in weather.dates[i0:i1]]),
        })
        assert tuple(wdf.columns) == WEATHER_COLUMN_ORDER

        t = request.soil.tile_drainage
        soil = ac.Soil("Paddy", dz=list(request.soil.compartment_thickness_m), tile_drainage=t.enabled,
                       drain_depth=t.drain_depth_m, drain_target=t.drain_target_m3_m3, drain_coeff=t.drain_coeff)
        crop_kwargs = {}
        if request.crop.harvest_date_latest is not None:
            h = request.crop.harvest_date_latest
            crop_kwargs["harvest_date"] = f"{h.month:02d}/{h.day:02d}"
        crop_kwargs.update(self._overrides)  # empty unless this adapter was built for a sensitivity experiment
        crop = ac.Crop(request.crop.engine_crop, planting_date=planting_mm_dd, **crop_kwargs)
        for k, v in self._overrides.items():
            if not np.isclose(float(getattr(crop, k)), v, rtol=0, atol=1e-12):
                raise EngineExecutionError(f"crop parameter override {k}={v} was not applied by the engine (has {getattr(crop, k)!r})")
        iwc = ac.InitialWaterContent(wc_type="Prop", method="Layer", depth_layer=[1, 2], value=list(request.initial_water.per_layer))
        f = request.field
        field = lambda: ac.FieldMngt(bunds=f.bunds, z_bund=(f.bund_height_mm / 1000.0) if f.bunds else 0, bund_water=f.initial_ponding_mm)  # noqa: E731
        ir = request.irrigation
        code = IRRIGATION_CODES[ir.method]
        irr_kwargs: dict = {"MaxIrr": ir.max_irrigation_mm_per_day, "AppEff": ir.application_efficiency_pct, "MaxIrrSeason": ir.max_season_irrigation_mm}
        if code == 1:
            irr_kwargs["SMT"] = list(ir.soil_moisture_targets_pct)
        elif code == 3:
            irr_kwargs["Schedule"] = pd.DataFrame({"Date": pd.to_datetime([e.date.isoformat() for e in ir.schedule]), "Depth": [e.depth_mm for e in ir.schedule]})
        elif code == 4:
            irr_kwargs["NetIrrSMT"] = ir.net_target_pct_taw
        elif code == 5:
            irr_kwargs["depth"] = ir.constant_depth_mm
        irrigation = ac.IrrigationManagement(irrigation_method=code, **irr_kwargs)
        co2 = ac.CO2()

        t0 = time.perf_counter()
        try:
            model = ac.AquaCropModel(
                request.simulation_start.strftime("%Y/%m/%d"), request.simulation_end.strftime("%Y/%m/%d"), wdf, soil, crop, iwc,
                irrigation_management=irrigation, field_management=field(), fallow_field_management=field(), co2_concentration=co2,
            )
            finished = model.run_model(till_termination=True)  # the whole season runs BEFORE any getter below
        except Exception as exc:
            raise EngineExecutionError(f"{type(exc).__name__}: {exc}") from exc
        wall = time.perf_counter() - t0
        if finished is not True or not model.get_additional_information()["has_model_finished"]:
            raise IncompleteOutputError("the engine reported that the model did not finish")

        final = model.get_simulation_results()
        if final is False or len(final) != 1:
            raise IncompleteOutputError(f"expected exactly one season in the final statistics, got {0 if final is False else len(final)}; "
                                        "the crop probably did not reach harvest before simulation_end")
        flux, store, growth = model.get_water_flux(), model.get_water_storage(), model.get_crop_growth()
        step = int(final["Harvest Date (Step)"].iloc[0])
        n = step + 1
        total_days = (request.simulation_end - request.simulation_start).days + 1
        if not 0 < n <= total_days or len(flux) != total_days:
            raise IncompleteOutputError(f"inconsistent output length: harvest step {step}, simulation days {total_days}, flux rows {len(flux)}")
        for name, df in (("water_flux", flux), ("crop_growth", growth), ("water_storage", store)):
            if not np.array_equal(df["time_step_counter"].to_numpy()[:n], np.arange(n)):
                raise IncompleteOutputError(f"{name}: time_step_counter is not 0..{step}")
            if np.abs(df.to_numpy()[n:]).sum() != 0:
                raise IncompleteOutputError(f"{name}: non-zero rows after the harvest step (cannot cut safely)")
        flux, store, growth = flux.iloc[:n].reset_index(drop=True), store.iloc[:n].reset_index(drop=True), growth.iloc[:n].reset_index(drop=True)
        dates = tuple(request.simulation_start + timedelta(days=i) for i in range(n))
        harvest_engine = final["Harvest Date (YYYY/MM/DD)"].iloc[0].date()
        if harvest_engine != dates[-1] + timedelta(days=1):
            raise IncompleteOutputError(f"engine harvest date {harvest_engine} is not the day after the last simulated day {dates[-1]}")

        theta_cols = [c for c in store.columns if c.startswith("th")]
        theta = store[theta_cols].to_numpy(dtype=float)
        dz = np.array(request.soil.compartment_thickness_m, dtype=float)
        if theta.shape[1] != len(dz):
            raise IncompleteOutputError("number of soil-water columns differs from the number of compartments")
        arr = {k: flux[k].to_numpy(dtype=float) for k in ("Wr", "surface_storage", "IrrDay", "Infl", "Runoff", "DeepPerc", "TileDrain", "CR", "GwIn", "Es", "EsPot", "Tr", "TrPot")}
        g = {k: growth[k].to_numpy(dtype=float) for k in growth.columns}
        for k, v in {**arr, **g}.items():
            if not np.isfinite(v).all():
                raise IncompleteOutputError(f"non-finite values in engine output {k!r}")
        if not np.isfinite(theta).all():
            raise IncompleteOutputError("non-finite soil water content")

        rain = np.array(weather.rain_mm[i0:i0 + n], dtype=float)
        eff = ir.application_efficiency_pct / 100.0
        irr_field = arr["IrrDay"] * (1.0 if ir.method == "net" else eff)

        prof = soil.profile
        layer_of = prof["Layer"].to_numpy(dtype=int)
        col = {k: prof[v].to_numpy(dtype=float) for k, v in STATE_TO_COLUMN.items()}
        theta0 = np.array([col[request.initial_water.per_layer[layer_of[i] - 1]][i] for i in range(len(dz))])
        s0 = water_balance.initial_storage_mm(theta0, dz, f.initial_ponding_mm if f.bunds else 0.0)
        wb = water_balance.evaluate(
            rain=rain, irrigation_to_field=irr_field, capillary_rise=arr["CR"], groundwater_inflow=arr["GwIn"], runoff=arr["Runoff"],
            deep_percolation=arr["DeepPerc"], tile_drainage=arr["TileDrain"], soil_evaporation=arr["Es"], transpiration=arr["Tr"],
            theta=theta, thickness_m=dz, ponded_mm=arr["surface_storage"], initial_storage=s0,
        )
        if f.bunds and (arr["surface_storage"].min() < -1e-9 or arr["surface_storage"].max() > f.bund_height_mm + 1e-9):
            raise IncompleteOutputError("ponded water left the range [0, bund height]; refusing to publish it")
        if not f.bunds and np.abs(arr["surface_storage"]).max() != 0:
            raise IncompleteOutputError("surface storage is non-zero although no bunds are configured")

        # resolved configuration echo
        layers = []
        for ly in sorted(set(layer_of)):
            m = layer_of == ly
            layers.append(SoilLayerResolved(layer=int(ly), modelled_thickness_m=float(dz[m].sum()), theta_wp_m3_m3=float(prof["th_wp"][m].iloc[0]),
                                            theta_fc_m3_m3=float(prof["th_fc"][m].iloc[0]), theta_sat_m3_m3=float(prof["th_s"][m].iloc[0]), ksat_mm_day=float(prof["Ksat"][m].iloc[0])))
        soil_res = SoilResolved(preset="Paddy", curve_number=float(soil.cn), readily_evaporable_water_mm=float(soil.rew), compartment_thickness_m=tuple(float(x) for x in dz),
                                modelled_depth_m=float(dz.sum()), layers=tuple(layers), tile_drainage=request.soil.tile_drainage,
                                note="AquaCrop-OSPy preset 'Paddy' (same values as FAO PADDY.SOL). The preset nominally describes 2.0 m; only the compartments given are simulated.")
        crop_params = {k: (float(v) if isinstance(v, (float, np.floating)) else int(v) if isinstance(v, (int, np.integer, bool)) else v)
                       for k, v in vars(crop).items() if isinstance(v, (int, float, str, np.integer, np.floating, bool)) and k != "Name"}
        co2_year = None
        try:
            cd = co2.co2_data  # the engine linearly interpolates this table to the simulation year (np.interp in compute_variables.py)
            if cd["year"].min() <= pl.year <= cd["year"].max():
                co2_year = float(np.interp(pl.year, cd["year"].to_numpy(dtype=float), cd["ppm"].to_numpy(dtype=float)))
        except Exception:  # pragma: no cover
            co2_year = None
        resolved = ResolvedConfig(
            crop_name=request.crop.engine_crop, crop_parameters=crop_params, planting_mm_dd=planting_mm_dd, soil=soil_res, bunds=f.bunds,
            bund_height_mm=f.bund_height_mm if f.bunds else 0.0, initial_ponding_mm=f.initial_ponding_mm if f.bunds else 0.0, irrigation_method_code=code,
            irrigation=ir, initial_water=request.initial_water, initial_theta_m3_m3=_t(theta0), co2_reference_ppm=float(co2.ref_concentration),
            co2_ppm_for_simulation_year=co2_year, weather_column_order=WEATHER_COLUMN_ORDER,
        )

        dap = g["dap"].astype(int)
        growing = store["growing_season"].to_numpy(dtype=float) > 0.5
        daily = DailySeries(
            dates=dates,
            weather=DailyWeatherUsed(tmin_c=_t(weather.tmin_c[i0:i0 + n]), tmax_c=_t(weather.tmax_c[i0:i0 + n]), rain_mm=_t(rain), eto_mm=_t(weather.eto_mm[i0:i0 + n])),
            crop=DailyCrop(
                growing_season=tuple(bool(x) for x in growing), days_after_planting=tuple(int(x) for x in dap), gdd_c_day=_t(g["gdd"]), gdd_cumulative_c_day=_t(g["gdd_cum"]),
                root_depth_m=_t(g["z_root"]), canopy_cover_fraction=_t(g["canopy_cover"]), canopy_cover_no_stress_fraction=_t(g["canopy_cover_ns"]),
                biomass_g_m2=_t(g["biomass"]), biomass_no_stress_g_m2=_t(g["biomass_ns"]), harvest_index=_t(g["harvest_index"]),
                harvest_index_adjusted=_t(g["harvest_index_adj"]), dry_yield_t_ha=_t(g["DryYield"]), fresh_yield_t_ha=_t(g["FreshYield"]), yield_potential_t_ha=_t(g["YieldPot"]),
            ),
            water=DailyWater(
                ponded_water_mm=_t(arr["surface_storage"]), root_zone_water_mm=_t(arr["Wr"]), irrigation_reported_mm=_t(arr["IrrDay"]), irrigation_to_field_mm=_t(irr_field),
                infiltration_mm=_t(arr["Infl"]), runoff_mm=_t(arr["Runoff"]), deep_percolation_mm=_t(arr["DeepPerc"]), tile_drainage_mm=_t(arr["TileDrain"]),
                capillary_rise_mm=_t(arr["CR"]), groundwater_inflow_mm=_t(arr["GwIn"]), soil_evaporation_mm=_t(arr["Es"]), soil_evaporation_potential_mm=_t(arr["EsPot"]),
                transpiration_mm=_t(arr["Tr"]), transpiration_potential_mm=_t(arr["TrPot"]),
                soil_water_content_m3_m3=tuple(tuple(float(x) for x in row) for row in theta), soil_water_mm=_t(wb["soil_water_mm"]), total_storage_mm=_t(wb["total_storage_mm"]),
                storage_change_mm=_t(wb["storage_change_mm"]), external_input_mm=_t(wb["external_input_mm"]), external_output_mm=_t(wb["external_output_mm"]),
                water_balance_residual_mm=_t(wb["residual_mm"]),
            ),
        )
        dry, fresh, ypot = float(final["Dry yield (tonne/ha)"].iloc[0]), float(final["Fresh yield (tonne/ha)"].iloc[0]), float(final["Yield potential (tonne/ha)"].iloc[0])
        # consistency of the season statistics with the daily series (guards against a mis-cut or mis-indexed output)
        for name, final_v, daily_v in (("DryYield", dry, g["DryYield"][-1]), ("FreshYield", fresh, g["FreshYield"][-1]), ("YieldPot", ypot, g["YieldPot"][-1])):
            if not np.isclose(final_v, daily_v, rtol=1e-9, atol=1e-12):
                raise IncompleteOutputError(f"final statistic {name}={final_v} differs from the last daily value {daily_v}")
        et = float(arr["Es"].sum() + arr["Tr"].sum())
        applied = float(rain.sum() + arr["IrrDay"].sum())
        summary = SeasonSummary(
            planting_date=pl, last_simulated_date=dates[-1], harvest_date=harvest_engine, season_length_days=int(dap[-1]), harvest_step=step,
            dry_yield_t_ha=dry, fresh_yield_t_ha=fresh, yield_potential_t_ha=ypot, peak_biomass_g_m2=float(g["biomass"].max()),
            rain_mm=float(rain.sum()), irrigation_reported_mm=float(arr["IrrDay"].sum()), irrigation_to_field_mm=float(irr_field.sum()),
            soil_evaporation_mm=float(arr["Es"].sum()), transpiration_mm=float(arr["Tr"].sum()), evapotranspiration_mm=et, runoff_mm=float(arr["Runoff"].sum()),
            deep_percolation_mm=float(arr["DeepPerc"].sum()), tile_drainage_mm=float(arr["TileDrain"].sum()), capillary_rise_mm=float(arr["CR"].sum()),
            groundwater_inflow_mm=float(arr["GwIn"].sum()), initial_storage_mm=float(s0), final_storage_mm=float(wb["total_storage_mm"][-1]),
            water_productivity_kg_m3_rain_plus_irrigation=(dry * 100.0 / applied) if applied > 0 else 0.0,  # t/ha*1000 kg/t / (mm*10 m3/ha/mm)
            water_productivity_kg_m3_evapotranspiration=(dry * 100.0 / et) if et > 0 else 0.0,
            phenology=derive.phenology(dap.astype(float), g["canopy_cover"], g["z_root"], g["harvest_index"]),
        )
        wcheck = water_balance.summarize(wb["residual_mm"], wb["external_input_mm"], wb["external_output_mm"], wb["storage_change_mm"])
        excess = derive.excess_water_indicators(arr["surface_storage"], rain, arr["Runoff"], arr["DeepPerc"], f.bund_height_mm, f.bunds)
        provenance = derive.parameter_provenance(request, crop_params, max(0, len(crop_params) - len(derive.KEY_CROP_PARAMS)), co2_year)

        warns = [
            ModelWarning(code="AERATION_STRESS_DISABLED", message="Both rice crops have Aer=-1e10 and LagAer=1e10: waterlogging cannot reduce yield in this engine. Excess-water indicators are reported separately."),
            ModelWarning(code="NOT_CALIBRATED_NOT_LOCALLY_VALIDATED", message="Source-model defaults (Los Banos, Philippines). No Cambodian calibration or field validation exists; yields are not predictions for Cambodian farms."),
            ModelWarning(code="SINGLE_FIELD_WATER_BALANCE", message="One horizontal field, 1.2 m modelled soil depth, bund overflow as the only surface drainage; no pests, nutrients, salinity or lodging."),
        ]
        if ir.application_efficiency_pct < 100 and ir.method != "net":
            warns.append(ModelWarning(code="IRRIGATION_LOSS_NOT_TRACKED", message="Application efficiency < 100 %: the lost fraction never enters the field and is not tracked by the engine."))
        if not f.bunds:
            warns.append(ModelWarning(code="NO_PONDING_WITHOUT_BUNDS", message="Without bunds the engine keeps no surface storage: ponded depth is always 0 and excess rainfall leaves as runoff."))
        if request.weather.modifications:
            warns.append(ModelWarning(code="WEATHER_MODIFIED", message="Rainfall was changed by documented multipliers (see request.weather.modifications); this is a scenario, not observed weather."))
        if self._overrides:
            warns.append(ModelWarning(code="CROP_PARAMETERS_OVERRIDDEN", message="SENSITIVITY EXPERIMENT, not a calibration: crop parameters changed from the source-model defaults: "
                                      + ", ".join(f"{k}={v:g}" for k, v in self._overrides.items())))
        if ir.method == "net":
            warns.append(ModelWarning(code="NET_IRRIGATION_ADDED_TO_SOIL", message="Method 'net' adds water directly to the soil after transpiration; efficiency is not applied."))

        result = SimulationResult(
            engine=self.metadata(), scenario_id=request.scenario_id, label=request.label, request=request, resolved=resolved, input_sha256=request.input_sha256,
            weather_series_sha256=weather.series_sha256, weather_source_raw_sha256=weather.source_raw_sha256, daily=daily, summary=summary, water_balance=wcheck,
            excess_water=excess, parameter_provenance=provenance, warnings=tuple(warns),
            execution=Execution(executed_utc=datetime.now(timezone.utc).isoformat(), wall_seconds=wall),
        )
        return result.model_copy(update={"result_sha256": result.compute_hash()})
