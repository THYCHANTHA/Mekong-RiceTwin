import json
from datetime import date

import numpy as np
import pytest
from power_factory import make_payload

from ricetwin.weather.dataset import build_daily_table
from ricetwin.weather.errors import WeatherQualityError
from ricetwin.weather.power_client import PowerRequest, parse_power_json
from ricetwin.weather.power_params import ETO_PARAMETERS
from ricetwin.weather.qa import assess

START, END = date(2020, 2, 20), date(2020, 3, 10)  # includes 2020-02-29
REQ = PowerRequest(11.55, 105.47, START, END, ETO_PARAMETERS)


def run(overrides=None, units=None, mutate=None, req=REQ, text_edit=None):
    d = make_payload(req.start, req.end, overrides=overrides, units=units)
    if mutate:
        mutate(d)
    text = json.dumps(d)
    if text_edit:
        text = text_edit(text)
    ds = parse_power_json(text.encode(), None)
    return ds, assess(ds, req)


def codes(rep, severity=None):
    return {(i.severity, i.code, i.parameter) for i in rep.issues if severity in (None, i.severity)}


def has(rep, code, severity=None, parameter=None):
    return any(i.code == code and (severity is None or i.severity == severity) and (parameter is None or i.parameter == parameter) for i in rep.issues)


def test_clean_synthetic_record_passes_without_issues():
    ds, rep = run()
    assert rep.issues == [] and not rep.has_errors
    assert rep.to_dict()["verdict"] == "PASS" and rep.n_records == rep.expected_records == 20
    assert rep.leap_days_present == ["2020-02-29"]
    rep.require_usable("anything")


def test_fill_value_999_is_a_hard_error_and_value_is_not_replaced():
    ds, rep = run({("T2M_MAX", "20200301"): -999.0})
    assert has(rep, "FILL_VALUE", "error", "T2M_MAX")
    issue = next(i for i in rep.issues if i.code == "FILL_VALUE")
    assert issue.dates == ["2020-03-01"] and issue.count == 1
    assert ds.values["T2M_MAX"][ds.date_keys.index("20200301")] == -999.0  # never silently fixed
    assert rep.parameter_stats["T2M_MAX"]["n_fill"] == 1 and rep.parameter_stats["T2M_MAX"]["min"] > 0  # stats exclude fill


def test_fill_value_from_header_is_honoured_even_if_not_999():
    def mutate(d):
        d["header"]["fill_value"] = -9999.0
    ds, rep = run({("RH2M", "20200302"): -9999.0}, mutate=mutate)
    assert has(rep, "FILL_VALUE", "error", "RH2M")


@pytest.mark.parametrize("bad", [None, float("nan")])
def test_null_values_are_hard_errors(bad):
    ds, rep = run({("PRECTOTCORR", "20200302"): None})
    assert has(rep, "NULL_OR_NONFINITE", "error", "PRECTOTCORR")


def test_missing_date_including_leap_day_is_a_hard_error_never_interpolated():
    def drop_leap(d):
        for series in d["properties"]["parameter"].values():
            series.pop("20200229")
    ds, rep = run(mutate=drop_leap)
    miss = next(i for i in rep.issues if i.code == "MISSING_DATE")
    assert miss.dates == ["2020-02-29"] and miss.count == 1
    assert rep.n_records == 19 and rep.leap_days_present == []


def test_extra_dates_outside_request_flagged():
    def add(d):
        for series in d["properties"]["parameter"].values():
            series["20200311"] = 30.0
    _, rep = run(mutate=add)
    assert has(rep, "UNEXPECTED_DATE", "error")


def test_duplicate_key_in_raw_json_is_a_hard_error():
    ds, rep = run(text_edit=lambda t: t.replace('"20200221": ', '"20200220": ', 1))
    assert has(rep, "DUPLICATE_KEY_IN_JSON", "error")


@pytest.mark.parametrize("bad_key", ["20200230", "2020-02-21", "20201301", "2020022", "abcdefgh"])
def test_incorrect_date_parsing_is_a_hard_error(bad_key):
    ds, rep = run(text_edit=lambda t: t.replace('"20200221"', f'"{bad_key}"'))
    assert has(rep, "UNPARSEABLE_DATE", "error")
    assert has(rep, "MISSING_DATE", "error")  # the real date 2020-02-21 is therefore also reported missing


def test_dates_out_of_order_flagged():
    def swap(d):
        for p, s in d["properties"]["parameter"].items():
            items = list(s.items())
            items[3], items[4] = items[4], items[3]
            d["properties"]["parameter"][p] = dict(items)
    _, rep = run(mutate=swap)
    assert has(rep, "DATES_NOT_ASCENDING", "error")


def test_key_set_differing_between_parameters_flagged():
    def drop(d):
        d["properties"]["parameter"]["WS2M"].pop("20200303")
    ds, rep = run(mutate=drop)
    assert has(rep, "DATE_KEYS_DIFFER_BETWEEN_PARAMETERS", "error")
    assert has(rep, "NULL_OR_NONFINITE", "error", "WS2M")  # absent -> NaN -> reported, not invented


def test_unit_mismatch_is_a_hard_error():
    _, rep = run(units={"PRECTOTCORR": "m/day"})
    assert has(rep, "UNIT_MISMATCH", "error", "PRECTOTCORR")


def test_time_standard_mismatch_flagged_by_qa_too():
    ds, _ = run()
    ds.time_standard = "UTC"
    assert has(assess(ds, REQ), "TIME_STANDARD_MISMATCH", "error")


@pytest.mark.parametrize(
    "param,value,code",
    [
        ("PRECTOTCORR", -0.01, "NEGATIVE_PRECIPITATION"),
        ("ALLSKY_SFC_SW_DWN", -1.0, "NEGATIVE_SOLAR_RADIATION"),
        ("WS2M", -0.2, "NEGATIVE_WIND"),
        ("RH2M", 100.5, "RH_OUT_OF_RANGE"),
        ("RH2M", -3.0, "RH_OUT_OF_RANGE"),
        ("T2M_MAX", 75.0, "TEMPERATURE_OUT_OF_PHYSICAL_RANGE"),
        ("T2M_MIN", -95.0, "TEMPERATURE_OUT_OF_PHYSICAL_RANGE"),
        ("T2MDEW", 61.0, "TEMPERATURE_OUT_OF_PHYSICAL_RANGE"),
        ("WS2M", 150.0, "WIND_ABOVE_PHYSICAL_MAX"),
        ("PRECTOTCORR", 2500.0, "PRECIPITATION_ABOVE_PHYSICAL_MAX"),
        ("ALLSKY_SFC_SW_DWN", 60.0, "SOLAR_EXCEEDS_EXTRATERRESTRIAL"),
    ],
)
def test_hard_physical_errors(param, value, code):
    _, rep = run({(param, "20200302"): value})
    assert has(rep, code, "error", param)
    with pytest.raises(WeatherQualityError, match=code):
        rep.require_usable("run the test")


def test_tmax_below_tmin_and_dewpoint_above_tmax_are_hard_errors():
    _, rep = run({("T2M_MAX", "20200302"): 20.0, ("T2M_MIN", "20200302"): 25.0})
    assert has(rep, "TMAX_BELOW_TMIN", "error")
    _, rep = run({("T2MDEW", "20200303"): 40.0})
    assert has(rep, "DEWPOINT_ABOVE_TMAX", "error")


def test_zero_values_that_are_legitimate_are_not_flagged():
    _, rep = run({("PRECTOTCORR", "20200302"): 0.0, ("PRECTOTCORR", "20200303"): 0.0, ("PRECTOTCORR", "20200304"): 0.0,
                  ("PRECTOTCORR", "20200305"): 0.0, ("PRECTOTCORR", "20200306"): 0.0, ("PRECTOTCORR", "20200307"): 0.0})
    assert rep.issues == []  # dry spells of 0 mm are normal: no stuck-value warning for precipitation


# ----------------------------------------------------------------------------------------- warnings
def test_unusual_values_are_warnings_not_errors():
    _, rep = run({("PRECTOTCORR", "20200302"): 250.0, ("WS2M", "20200303"): 30.0, ("T2M_MAX", "20200305"): 46.0})
    assert has(rep, "PRECIPITATION_VERY_HIGH", "warning") and has(rep, "WIND_VERY_HIGH", "warning")
    assert has(rep, "TEMPERATURE_DAY_TO_DAY_JUMP", "warning", "T2M_MAX")
    assert not rep.has_errors
    rep.require_usable("proceed with warnings")  # warnings do not block


def test_rain_review_trigger_catches_both_2020_06_style_events():
    _, rep = run({("PRECTOTCORR", "20200302"): 286.35, ("PRECTOTCORR", "20200303"): 391.13})
    w = next(i for i in rep.warnings if i.code == "PRECIPITATION_VERY_HIGH")
    assert w.count == 2 and w.dates == ["2020-03-02", "2020-03-03"]


def test_zero_diurnal_range_warning():
    _, rep = run({("T2M_MAX", "20200302"): 27.0, ("T2M_MIN", "20200302"): 27.0})
    assert has(rep, "TMAX_EQUALS_TMIN", "warning")


def test_stuck_value_run_warning():
    ov = {("WS2M", f"202003{d:02d}"): 2.5 for d in range(1, 7)}  # six identical days
    _, rep = run(ov)
    w = next(i for i in rep.warnings if i.code == "STUCK_VALUE_RUN" and i.parameter == "WS2M")
    assert w.count == 6


def test_solar_above_clear_sky_estimate_is_warning_only():
    from ricetwin.eto.fao56 import extraterrestrial_radiation

    ra = extraterrestrial_radiation(11.55, date(2020, 3, 2).timetuple().tm_yday)
    _, rep = run({("ALLSKY_SFC_SW_DWN", "20200302"): 0.9 * ra})  # between 0.75 Ra (clear-sky estimate) and Ra (impossible above)
    assert has(rep, "SOLAR_ABOVE_CLEAR_SKY_ESTIMATE", "warning") and not has(rep, "SOLAR_EXCEEDS_EXTRATERRESTRIAL")


def test_dewpoint_above_mean_temperature_warning():
    _, rep = run({("T2MDEW", "20200302"): 31.0})
    assert has(rep, "DEWPOINT_ABOVE_TMEAN", "warning") and not has(rep, "DEWPOINT_ABOVE_TMAX")


def test_report_lists_counts_dates_and_reasons_and_truncates_long_lists():
    ov = {("RH2M", f"2020{m:02d}{d:02d}"): 120.0 for m, d in ((2, 20), (2, 21), (2, 22))}
    _, rep = run(ov)
    d = rep.to_dict()
    item = next(i for i in d["issues"] if i["code"] == "RH_OUT_OF_RANGE")
    assert item["count"] == 3 and item["dates_listed"] == ["2020-02-20", "2020-02-21", "2020-02-22"] and "0-100" in item["message"]
    assert d["flagged_record_counts_by_code"]["error:RH_OUT_OF_RANGE:RH2M"] == 3
    assert d["verdict"].startswith("FAIL")
    long_req = PowerRequest(11.55, 105.47, date(2020, 1, 1), date(2020, 3, 31), ETO_PARAMETERS)
    ds = parse_power_json(json.dumps(make_payload(long_req.start, long_req.end, overrides={("RH2M", f"2020{m:02d}{d_:02d}"): 120.0 for m in (1, 2, 3) for d_ in range(1, 29)})).encode(), None)
    big = next(i for i in assess(ds, long_req).issues if i.code == "RH_OUT_OF_RANGE")
    assert big.count == 84 and len(big.dates) == 25 and big.to_dict()["dates_truncated"] is True


# --------------------------------------------------------------------- hard errors stop processing
def test_building_the_eto_table_from_bad_weather_is_refused():
    ds, rep = run({("T2M_MAX", "20200301"): -999.0})
    with pytest.raises(WeatherQualityError, match="FILL_VALUE") as ei:
        build_daily_table(ds, rep, REQ, 10.0)
    assert ei.value.report is rep


def test_clean_synthetic_record_builds_a_table_with_documented_columns():
    ds, rep = run()
    t = build_daily_table(ds, rep, REQ, 10.0)
    assert len(t["date"]) == 20 and t["date"][0] == "2020-02-20" and "2020-02-29" in t["date"]
    assert np.isfinite(t["eto_mm_day"]).all()
    assert (t["u2_used_m_s"] == t["WS2M"]).all()  # no wind-height conversion applied to WS2M
