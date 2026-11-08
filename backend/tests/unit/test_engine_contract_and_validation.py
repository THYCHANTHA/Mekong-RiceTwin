"""Engine contract (immutability, hashing, protocol) and input validation. Nothing is executed unless stated."""
from datetime import date, timedelta
from importlib import metadata as importlib_metadata

import pytest
from pydantic import ValidationError

from ricetwin.crop_engine.adapter import OspyAdapter
from ricetwin.crop_engine.exceptions import InvalidConfigurationError, UnsupportedEngineVersionError, WeatherDataError
from ricetwin.crop_engine.models import (
    FieldSpec,
    InitialWaterSpec,
    IrrigationEvent,
    IrrigationSpec,
    SimulationRequest,
    SoilSpec,
    TileDrainageSpec,
    WeatherModification,
    WeatherSeries,
)
from ricetwin.crop_engine.protocol import CropEngine
from ricetwin.crop_engine.scenarios import baseline_request
from ricetwin.crop_engine.weather import apply_modifications, slice_weather, validate_weather

PL = date(2021, 6, 15)


# ----------------------------------------------------------------------------------------------- contract
def test_adapter_implements_the_protocol_and_names_itself_honestly(adapter):
    assert isinstance(adapter, CropEngine)
    m = adapter.metadata()
    assert (m.name, m.version, m.official_fao) == ("AquaCrop-OSPy", "3.1.0", False)
    assert "NOT the FAO AquaCrop 7.3" in m.basis and "unresolved" in m.license_note


def test_request_is_immutable_and_rejects_unknown_fields(baseline):
    req, _ = baseline
    with pytest.raises(ValidationError):
        req.label = "changed"  # frozen
    with pytest.raises(ValidationError):
        SimulationRequest(**{**req.model_dump(), "surprise": 1})  # extra=forbid
    with pytest.raises(ValidationError, match="engine_crop"):
        req.crop.__class__(engine_crop="Wheat", planting_date=PL)  # only the two rice crops are supported


def test_input_hash_is_stable_and_sensitive_to_every_selected_configuration(baseline):
    req, _ = baseline
    h = req.input_sha256
    assert h == SimulationRequest.model_validate(req.model_dump(mode="json")).input_sha256 == req.input_sha256  # JSON round trip
    variants = {
        "bund": req.model_copy(update={"field": FieldSpec(bunds=True, bund_height_mm=100.0, initial_ponding_mm=40.0)}),
        "ponding": req.model_copy(update={"field": FieldSpec(bunds=True, bund_height_mm=150.0, initial_ponding_mm=0.0)}),
        "irrigation": req.model_copy(update={"irrigation": IrrigationSpec(method="constant_depth", constant_depth_mm=5.0)}),
        "soil": req.model_copy(update={"soil": SoilSpec(tile_drainage=TileDrainageSpec(enabled=True, drain_depth_m=0.3))}),
        "initial_water": req.model_copy(update={"initial_water": InitialWaterSpec(per_layer=("FC", "FC"))}),
        "label": req.model_copy(update={"label": "other"}),
        "scenario": req.model_copy(update={"scenario_id": "drought"}),
        "end": req.model_copy(update={"simulation_end": date(2021, 12, 30)}),
    }
    hashes = {k: v.input_sha256 for k, v in variants.items()}
    assert len(set(hashes.values()) | {h}) == len(variants) + 1, hashes


def test_weather_series_hash_changes_when_any_number_changes(weather_full):
    w = slice_weather(weather_full, PL, date(2021, 7, 15))
    for field in ("tmin_c", "tmax_c", "rain_mm", "eto_mm"):
        vals = list(getattr(w, field))
        vals[3] += 0.01
        assert w.model_copy(update={field: tuple(vals)}).series_sha256 != w.series_sha256, field
    assert w.series_sha256 == slice_weather(weather_full, PL, date(2021, 7, 15)).series_sha256


def test_weather_series_rejects_inconsistent_lengths(weather_full):
    w = slice_weather(weather_full, PL, date(2021, 6, 20))
    with pytest.raises(ValidationError, match="rain_mm has 5 values but there are 6 dates"):
        WeatherSeries(**{**w.model_dump(), "rain_mm": w.rain_mm[:5]})


def test_modifications_are_recorded_and_do_not_mutate_the_input(weather_full):
    w = slice_weather(weather_full, PL, date(2021, 7, 15))
    before = w.series_sha256
    mod = WeatherModification(kind="rain_multiplier", start=date(2021, 6, 20), end=date(2021, 6, 25), factor=0.0, reason="test")
    w2 = apply_modifications(w, (mod,))
    assert w.series_sha256 == before and w2.modifications == (mod,) and w2.series_sha256 != before
    inside = [i for i, d in enumerate(w2.dates) if mod.start <= d <= mod.end]
    assert all(w2.rain_mm[i] == 0.0 for i in inside)
    assert all(w2.rain_mm[i] == w.rain_mm[i] for i in range(len(w.dates)) if i not in inside)
    with pytest.raises(WeatherDataError, match="outside the series"):
        apply_modifications(w, (WeatherModification(kind="rain_multiplier", start=date(2021, 6, 1), end=date(2021, 6, 2), factor=1.0, reason="outside"),))
    with pytest.raises(ValidationError):
        WeatherModification(kind="rain_multiplier", start=date(2021, 6, 5), end=date(2021, 6, 1), factor=1.0, reason="reversed")
    with pytest.raises(ValidationError):
        WeatherModification(kind="rain_multiplier", start=PL, end=PL, factor=-1.0, reason="negative")


def test_unsupported_engine_version_is_refused(monkeypatch):
    monkeypatch.setattr(importlib_metadata, "version", lambda name: "9.9.9" if name == "aquacrop" else "0")
    with pytest.raises(UnsupportedEngineVersionError, match="9.9.9"):
        OspyAdapter().metadata()


# ----------------------------------------------------------------------------------------------- request validation
def bad(baseline, adapter, field_message, **update):
    req, w = baseline
    changed = req.model_copy(update=update)
    with pytest.raises(InvalidConfigurationError, match=field_message) as ei:
        adapter.validate(changed, w)
    return ei.value


@pytest.mark.parametrize(
    "update,message",
    [
        ({"simulation_start": date(2021, 6, 10)}, "simulation_start: must equal crop.planting_date"),
        ({"simulation_end": PL}, "simulation_end: must be after the planting date"),
        ({"simulation_end": date(2022, 6, 15)}, "second season"),
        ({"schema_version": "0.1"}, "unsupported '0.1'"),
    ],
)
def test_calendar_rules(baseline, adapter, update, message):
    bad(baseline, adapter, message, **update)


def test_february_29_planting_is_refused(baseline, adapter, weather_full):
    req, _ = baseline
    p = date(2020, 2, 29)
    r = req.model_copy(update={"simulation_start": p, "simulation_end": date(2020, 12, 31), "crop": req.crop.model_copy(update={"planting_date": p})})
    with pytest.raises(InvalidConfigurationError, match="29 February"):
        adapter.validate(r, weather_full)


def test_harvest_date_latest_must_lie_in_the_window(baseline, adapter):
    req, _ = baseline
    bad(baseline, adapter, "harvest_date_latest", crop=req.crop.model_copy(update={"harvest_date_latest": date(2021, 6, 1)}))


@pytest.mark.parametrize(
    "field_update,message",
    [
        (dict(bunds=True, bund_height_mm=0.5), "bund_height_mm: bunds=true needs a height >= 1 mm"),
        (dict(bunds=False, bund_height_mm=200.0), "must be 0 .* when bunds=false"),
        (dict(bunds=False, bund_height_mm=0.0, initial_ponding_mm=10.0), "standing water needs bunds"),
        (dict(bunds=True, bund_height_mm=100.0, initial_ponding_mm=150.0), "exceeds the bund height"),
    ],
)
def test_field_rules(baseline, adapter, field_update, message):
    bad(baseline, adapter, message, field=FieldSpec(**field_update))


def test_field_model_rejects_out_of_range_numbers():
    with pytest.raises(ValidationError):
        FieldSpec(bunds=True, bund_height_mm=-1.0)
    with pytest.raises(ValidationError):
        FieldSpec(bunds=True, bund_height_mm=2000.0)
    with pytest.raises(ValidationError):
        FieldSpec(initial_ponding_mm=-5.0)


def test_every_soil_layer_needs_an_explicit_initial_water_state(baseline, adapter):
    """The engine would silently start an unspecified layer at 0 m3/m3 (below wilting point)."""
    bad(baseline, adapter, "exactly 2 entries", initial_water=InitialWaterSpec(per_layer=("SAT",)))
    bad(baseline, adapter, "exactly 2 entries", initial_water=InitialWaterSpec(per_layer=("SAT", "SAT", "SAT")))
    with pytest.raises(ValidationError):
        InitialWaterSpec(per_layer=("SAT", "WET"))  # type: ignore[arg-type]


def test_compartment_rules(baseline, adapter):
    bad(baseline, adapter, "layer boundary", soil=SoilSpec(compartment_thickness_m=(0.3,) * 6))  # no boundary at 0.5 m
    bad(baseline, adapter, "total depth", soil=SoilSpec(compartment_thickness_m=(0.1,) * 5))  # only layer 1
    bad(baseline, adapter, "total depth", soil=SoilSpec(compartment_thickness_m=(0.1,) * 25))  # deeper than the preset
    with pytest.raises(ValidationError):
        SoilSpec(compartment_thickness_m=(0.1, 0.0))
    with pytest.raises(ValidationError):
        SoilSpec(compartment_thickness_m=())


def test_tile_drainage_rules(baseline, adapter):
    bad(baseline, adapter, "drain_depth_m: required", soil=SoilSpec(tile_drainage=TileDrainageSpec(enabled=True)))
    bad(baseline, adapter, "drain_depth_m: required", soil=SoilSpec(tile_drainage=TileDrainageSpec(enabled=True, drain_depth_m=5.0)))
    bad(baseline, adapter, "enabled=false", soil=SoilSpec(tile_drainage=TileDrainageSpec(enabled=False, drain_depth_m=0.3)))
    with pytest.raises(ValidationError):
        TileDrainageSpec(enabled=True, drain_depth_m=0.3, drain_coeff=1.5)


def test_irrigation_rules(baseline, adapter):
    ev = lambda d, mm: IrrigationEvent(date=d, depth_mm=mm)  # noqa: E731
    bad(baseline, adapter, "required for method 'schedule'", irrigation=IrrigationSpec(method="schedule"))
    bad(baseline, adapter, "duplicate dates", irrigation=IrrigationSpec(method="schedule", schedule=(ev(date(2021, 7, 1), 20), ev(date(2021, 7, 1), 20))))
    bad(baseline, adapter, "outside the season", irrigation=IrrigationSpec(method="schedule", schedule=(ev(date(2021, 6, 1), 20),)))
    bad(baseline, adapter, "silently cap", irrigation=IrrigationSpec(method="schedule", schedule=(ev(date(2021, 7, 1), 60),), max_irrigation_mm_per_day=25.0))
    bad(baseline, adapter, "given but method is 'none'", irrigation=IrrigationSpec(method="none", schedule=(ev(date(2021, 7, 1), 20),)))
    bad(baseline, adapter, "must be > 0", irrigation=IrrigationSpec(method="constant_depth", constant_depth_mm=0.0))
    bad(baseline, adapter, "silently cap", irrigation=IrrigationSpec(method="constant_depth", constant_depth_mm=30.0))
    bad(baseline, adapter, "given but method is", irrigation=IrrigationSpec(method="none", constant_depth_mm=5.0))
    with pytest.raises(ValidationError):
        IrrigationSpec(application_efficiency_pct=0.0)
    with pytest.raises(ValidationError):
        IrrigationSpec(application_efficiency_pct=120.0)


def test_all_errors_are_reported_together_with_field_names(baseline, adapter):
    req, _ = baseline
    r = req.model_copy(update={"simulation_start": date(2021, 6, 1), "field": FieldSpec(bunds=True, bund_height_mm=0.5), "initial_water": InitialWaterSpec(per_layer=("SAT",))})
    with pytest.raises(InvalidConfigurationError) as ei:
        adapter.validate(r, baseline[1])
    fields = {e.field for e in ei.value.errors}
    assert {"simulation_start", "field.bund_height_mm", "initial_water.per_layer"} <= fields


# ----------------------------------------------------------------------------------------------- weather validation
def wx(baseline, **update):
    req, w = baseline
    return req, w.model_copy(update=update)


def check_weather_error(baseline, adapter, message, **update):
    req, w = wx(baseline, **update)
    with pytest.raises(WeatherDataError, match=message):
        adapter.validate(req, w)


def test_missing_values_in_weather_are_refused_not_filled(baseline, adapter):
    req, w = baseline
    rain = list(w.rain_mm)
    rain[10] = float("nan")
    check_weather_error(baseline, adapter, "weather.rain_mm: 1 non-finite", rain_mm=tuple(rain))
    tmax = list(w.tmax_c)
    tmax[0] = float("inf")
    check_weather_error(baseline, adapter, "weather.tmax_c: 1 non-finite", tmax_c=tuple(tmax))


def test_weather_physical_and_engine_limits(baseline, adapter):
    req, w = baseline
    rain = list(w.rain_mm)
    rain[5] = -0.1
    check_weather_error(baseline, adapter, "negative value", rain_mm=tuple(rain))
    eto = list(w.eto_mm)
    eto[7] = 0.05
    check_weather_error(baseline, adapter, "below 0.1 mm/day .*not clipped silently", eto_mm=tuple(eto))
    tmin = list(w.tmin_c)
    tmin[3] = w.tmax_c[3] + 1
    check_weather_error(baseline, adapter, "tmax < tmin on 1 day", tmin_c=tuple(tmin))


def test_weather_coverage_and_gaps(baseline, adapter):
    req, w = baseline
    short = slice(0, len(w.dates) - 5)
    check_weather_error(baseline, adapter, "before the simulation end", dates=w.dates[short], tmin_c=w.tmin_c[short], tmax_c=w.tmax_c[short], rain_mm=w.rain_mm[short], eto_mm=w.eto_mm[short])
    late = slice(3, None)
    check_weather_error(baseline, adapter, "after the simulation start", dates=w.dates[late], tmin_c=w.tmin_c[late], tmax_c=w.tmax_c[late], rain_mm=w.rain_mm[late], eto_mm=w.eto_mm[late])
    keep = [i for i in range(len(w.dates)) if i != 20]
    check_weather_error(baseline, adapter, "not consecutive", dates=tuple(w.dates[i] for i in keep), tmin_c=tuple(w.tmin_c[i] for i in keep), tmax_c=tuple(w.tmax_c[i] for i in keep),
                        rain_mm=tuple(w.rain_mm[i] for i in keep), eto_mm=tuple(w.eto_mm[i] for i in keep))
    errs = validate_weather(w.model_copy(update={"dates": (), "tmin_c": (), "tmax_c": (), "rain_mm": (), "eto_mm": ()}), PL, date(2021, 12, 31))
    assert [str(e) for e in errs] == ["weather.dates: empty weather series"]


def test_request_must_refer_to_the_supplied_weather(baseline, adapter):
    req, w = baseline
    edited = w.model_copy(update={"rain_mm": tuple(x + 1 for x in w.rain_mm)})
    with pytest.raises(WeatherDataError, match="series was changed after the request was built"):
        adapter.validate(req, edited)
    other = w.model_copy(update={"dataset_id": "another_dataset"})
    with pytest.raises(WeatherDataError, match="does not refer to the supplied weather series"):
        adapter.validate(req, other)
    mod = WeatherModification(kind="rain_multiplier", start=PL, end=PL + timedelta(days=3), factor=0.5, reason="halved rain (test)")
    with pytest.raises(WeatherDataError):
        adapter.validate(req, apply_modifications(w, (mod,)))  # series modified but request does not know


def test_scenario_builder_refuses_to_run_outside_available_weather(weather_full):
    with pytest.raises(WeatherDataError, match="not inside the weather series"):
        baseline_request(weather_full, planting=date(2018, 6, 15), end=date(2018, 12, 31))
