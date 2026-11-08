"""NASA POWER client: validation, query construction, retry/backoff, Retry-After, 4xx vs 5xx, parsing, caching.
All HTTP is simulated with httpx.MockTransport - no network."""
import json
import random
from datetime import date, timedelta
from email.utils import format_datetime
from datetime import datetime, timezone

import httpx
import pytest
from power_factory import make_payload, make_raw

from ricetwin.weather.cache import RawCache
from ricetwin.weather.errors import (
    CacheIntegrityError,
    PowerPermanentError,
    PowerResponseError,
    PowerTransientError,
    RequestValidationError,
)
from ricetwin.weather.power_client import PowerClient, PowerRequest, _fmt_coord, _parse_retry_after, parse_power_json
from ricetwin.weather.power_params import ETO_PARAMETERS

START, END = date(2020, 2, 25), date(2020, 3, 5)  # spans a leap day
REQ = PowerRequest(11.55, 105.47, START, END, ETO_PARAMETERS)
GOOD = make_raw(START, END)


class Server:
    """Scripted responses: each item is httpx.Response, Exception, or callable(request)->Response."""

    def __init__(self, script):
        self.script = list(script)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        item = self.script.pop(0) if len(self.script) > 1 else self.script[0]
        if isinstance(item, Exception):
            raise item
        return item(request) if callable(item) else item


def client(tmp_path, script, **kw):
    srv = Server(script)
    sleeps: list[float] = []
    http = httpx.Client(transport=httpx.MockTransport(srv))
    c = PowerClient(RawCache(tmp_path), http=http, sleep=sleeps.append, rng=random.Random(1234), **kw)
    return c, srv, sleeps


def ok(body=GOOD):
    return httpx.Response(200, content=body, headers={"content-type": "application/json"})


# ------------------------------------------------------------------ request validation / query
def test_query_is_explicit_ag_lst_json_and_sorted():
    q = REQ.query()
    assert q["community"] == "AG" and q["time-standard"] == "LST" and q["format"] == "JSON"
    assert q["parameters"] == ",".join(sorted(ETO_PARAMETERS))
    assert (q["start"], q["end"], q["latitude"], q["longitude"]) == ("20200225", "20200305", "11.55", "105.47")


def test_parameter_order_does_not_change_cache_key_but_time_standard_does():
    a = PowerRequest(11.55, 105.47, START, END, ("T2M_MAX", "T2M_MIN"))
    b = PowerRequest(11.55, 105.47, START, END, ("T2M_MIN", "T2M_MAX"))
    assert a.key == b.key
    assert PowerRequest(11.55, 105.47, START, END, ("T2M_MAX",), time_standard="UTC").key != PowerRequest(11.55, 105.47, START, END, ("T2M_MAX",)).key
    assert PowerRequest(11.56, 105.47, START, END, ("T2M_MAX",)).key != PowerRequest(11.55, 105.47, START, END, ("T2M_MAX",)).key


@pytest.mark.parametrize("x,s", [(11.55, "11.55"), (105.0, "105"), (-0.0, "0"), (0.1 + 0.2, "0.3"), (11.123456789, "11.123457")])
def test_coordinate_formatting(x, s):
    assert _fmt_coord(x) == s


@pytest.mark.parametrize(
    "kw,msg",
    [
        (dict(latitude=91.0), "latitude"), (dict(latitude=-90.5), "latitude"), (dict(longitude=181.0), "longitude"),
        (dict(latitude=float("nan")), "finite"), (dict(longitude=float("inf")), "finite"),
        (dict(end=date(2020, 2, 24)), "before start"), (dict(start=date(1980, 12, 31)), "before POWER"),
        (dict(parameters=()), "at least one"), (dict(parameters=("T2M_MAX", "T2M_MAX")), "duplicate"),
        (dict(parameters=("T2M_MAX", "NOT_A_PARAM")), "unknown"), (dict(community="RE"), "AG community"),
        (dict(time_standard="local"), "LST or UTC"),
    ],
)
def test_request_validation_errors_before_any_http(kw, msg, tmp_path):
    args = dict(latitude=11.55, longitude=105.47, start=START, end=END, parameters=("T2M_MAX",))
    args.update(kw)
    req = PowerRequest(**args)
    c, srv, _ = client(tmp_path, [ok()])
    with pytest.raises(RequestValidationError, match=msg):
        c.fetch(req)
    assert srv.requests == []


# ------------------------------------------------------------------ success / cache
def test_successful_fetch_sends_expected_query_and_stores_raw_bytes(tmp_path):
    c, srv, sleeps = client(tmp_path, [ok()])
    res = c.fetch(REQ)
    assert res.raw == GOOD and not res.from_cache and sleeps == []
    sent = dict(srv.requests[0].url.params)
    assert sent == REQ.query()
    assert str(srv.requests[0].url).startswith("https://power.larc.nasa.gov/api/temporal/daily/point?")
    assert res.meta["http_status"] == 200 and res.meta["query"] == REQ.query() and res.meta["retrieved_utc"]
    assert (tmp_path / REQ.key / "response.raw").read_bytes() == GOOD


def test_identical_request_uses_cache_without_http(tmp_path):
    c, srv, _ = client(tmp_path, [ok()])
    first = c.fetch(REQ)
    second = c.fetch(REQ)
    assert len(srv.requests) == 1 and second.from_cache and second.raw == first.raw
    # a second client instance over the same directory also hits the cache
    c2, srv2, _ = client(tmp_path, [httpx.Response(500)])
    assert c2.fetch(REQ).from_cache and srv2.requests == []


def test_corrupted_cache_is_never_served_and_is_not_silently_redownloaded(tmp_path):
    c, srv, _ = client(tmp_path, [ok()])
    c.fetch(REQ)
    (tmp_path / REQ.key / "response.raw").write_bytes(GOOD + b"\n")
    with pytest.raises(CacheIntegrityError):
        c.fetch(REQ)
    assert len(srv.requests) == 1


# ------------------------------------------------------------------ retry behaviour
def test_5xx_is_retried_with_exponential_jittered_backoff(tmp_path):
    c, srv, sleeps = client(tmp_path, [httpx.Response(503), httpx.Response(500), httpx.Response(502), ok()])
    res = c.fetch(REQ)
    assert res.raw == GOOD and len(srv.requests) == 4
    assert len(sleeps) == 3
    for attempt, s in enumerate(sleeps):
        top = min(60.0, 1.0 * 2**attempt)
        assert top / 2 <= s <= top  # equal jitter within [exp/2, exp]
    assert sleeps[2] > sleeps[0]


def test_backoff_caps_at_maximum(tmp_path):
    c, _, sleeps = client(tmp_path, [httpx.Response(500)], max_retries=9, backoff_cap_s=10.0)
    with pytest.raises(PowerTransientError):
        c.fetch(REQ)
    assert max(sleeps) <= 10.0 and len(sleeps) == 9


def test_gives_up_after_max_retries_and_reports_last_problem(tmp_path):
    c, srv, sleeps = client(tmp_path, [httpx.Response(503)], max_retries=3)
    with pytest.raises(PowerTransientError, match=r"4 attempts.*HTTP 503"):
        c.fetch(REQ)
    assert len(srv.requests) == 4 and len(sleeps) == 3
    assert RawCache(tmp_path).get(REQ.key) is None  # nothing cached on failure


@pytest.mark.parametrize("status", [400, 401, 403, 404, 405, 410, 422])
def test_permanent_4xx_is_not_retried(tmp_path, status):
    c, srv, sleeps = client(tmp_path, [httpx.Response(status, text='{"header":"validation error"}')])
    with pytest.raises(PowerPermanentError, match=str(status)):
        c.fetch(REQ)
    assert len(srv.requests) == 1 and sleeps == []


def test_429_honours_retry_after_seconds(tmp_path):
    c, srv, sleeps = client(tmp_path, [httpx.Response(429, headers={"Retry-After": "7"}), ok()])
    assert c.fetch(REQ).raw == GOOD
    assert len(srv.requests) == 2 and sleeps[0] >= 7.0


def test_429_honours_retry_after_http_date(tmp_path):
    now = 1_800_000_000.0
    when = format_datetime(datetime.fromtimestamp(now + 30, timezone.utc), usegmt=True)
    srv = Server([httpx.Response(429, headers={"Retry-After": when}), ok()])
    sleeps: list[float] = []
    c = PowerClient(RawCache(tmp_path), http=httpx.Client(transport=httpx.MockTransport(srv)), sleep=sleeps.append,
                    rng=random.Random(1), clock=lambda: now)
    c.fetch(REQ)
    assert 29.0 <= sleeps[0] <= 31.0


def test_retry_after_longer_than_allowed_fails_fast(tmp_path):
    c, srv, sleeps = client(tmp_path, [httpx.Response(429, headers={"Retry-After": "86400"}), ok()], max_retry_after_s=300.0)
    with pytest.raises(PowerTransientError, match="Retry-After"):
        c.fetch(REQ)
    assert len(srv.requests) == 1 and sleeps == []


@pytest.mark.parametrize("v,expected", [("5", 5.0), ("0", 0.0), (None, None), ("garbage", None), ("", None)])
def test_parse_retry_after_forms(v, expected):
    assert _parse_retry_after(v, lambda: 0.0) == expected


@pytest.mark.parametrize("exc", [httpx.ReadTimeout("slow"), httpx.ConnectTimeout("slow"), httpx.ConnectError("refused"), httpx.RemoteProtocolError("cut")])
def test_transport_errors_are_retried(tmp_path, exc):
    c, srv, sleeps = client(tmp_path, [exc, ok()])
    assert c.fetch(REQ).raw == GOOD
    assert len(srv.requests) == 2 and len(sleeps) == 1
    assert c.attempt_log[0]["error"].startswith(type(exc).__name__)


def test_persistent_timeout_raises_transient_error(tmp_path):
    c, _, _ = client(tmp_path, [httpx.ReadTimeout("slow")], max_retries=2)
    with pytest.raises(PowerTransientError, match="ReadTimeout"):
        c.fetch(REQ)


def test_default_client_has_timeouts_and_identifies_itself(tmp_path):
    c = PowerClient(RawCache(tmp_path))
    try:
        assert c.http.timeout.read == 60.0 and c.http.timeout.connect == 10.0
        assert c.http.headers["user-agent"].startswith("ricetwin-power-client/")
        assert c.http.follow_redirects is False
    finally:
        c.close()


# ------------------------------------------------------------------ response validation
def test_non_json_200_is_rejected_not_retried_not_cached(tmp_path):
    c, srv, _ = client(tmp_path, [httpx.Response(200, content=b"<html>maintenance</html>")])
    with pytest.raises(PowerResponseError, match="not valid"):
        c.fetch(REQ)
    assert len(srv.requests) == 1 and RawCache(tmp_path).get(REQ.key) is None


def test_time_standard_mismatch_is_refused(tmp_path):
    utc = make_raw(START, END, time_standard="UTC")
    c, _, _ = client(tmp_path, [ok(utc)])
    with pytest.raises(PowerResponseError, match="time standard mismatch.*never silently"):
        c.fetch(REQ)
    assert RawCache(tmp_path).get(REQ.key) is None


@pytest.mark.parametrize(
    "mutate,msg",
    [
        (lambda d: d.pop("header"), "missing 'header'"),
        (lambda d: d.pop("properties"), "missing 'properties'"),
        (lambda d: d["properties"].pop("parameter"), "missing 'parameter'"),
        (lambda d: d["properties"]["parameter"].pop("T2M_MAX"), "absent from response"),
        (lambda d: d["properties"]["parameter"].update(EXTRA={"20200225": 1.0}), "unrequested"),
        (lambda d: d["parameters"].pop("WS2M"), "no units metadata"),
        (lambda d: d["header"].pop("fill_value"), "missing 'fill_value'"),
        (lambda d: d["header"].__setitem__("fill_value", "x"), "fill_value is not numeric"),
        (lambda d: d["header"].pop("api"), "missing 'api'"),
        (lambda d: d["header"].__setitem__("start", "20200101"), "differs from requested"),
        (lambda d: d["geometry"].__setitem__("coordinates", "bad"), "coordinates malformed"),
        (lambda d: d["properties"]["parameter"]["T2M_MAX"].__setitem__("20200225", "hot"), "non-numeric"),
        (lambda d: d["properties"]["parameter"]["T2M_MAX"].__setitem__("20200225", True), "non-numeric"),
        (lambda d: d["properties"].__setitem__("parameter", {}), "empty"),
    ],
)
def test_structural_validation(mutate, msg):
    d = make_payload(START, END)
    mutate(d)
    with pytest.raises(PowerResponseError, match=msg):
        parse_power_json(json.dumps(d).encode(), REQ)


def test_top_level_not_an_object():
    with pytest.raises(PowerResponseError, match="not an object"):
        parse_power_json(b"[1,2,3]", REQ)
    with pytest.raises(PowerResponseError, match="UTF-8 JSON"):
        parse_power_json(b"\xff\xfe", REQ)


def test_parse_keeps_values_exactly_including_fill_and_reads_metadata():
    d = make_payload(START, END, overrides={("PRECTOTCORR", "20200226"): -999.0, ("WS2M", "20200227"): None})
    ds = parse_power_json(json.dumps(d).encode(), REQ)
    i = ds.date_keys.index("20200226")
    assert ds.values["PRECTOTCORR"][i] == -999.0  # untouched: QA decides, parser never "cleans"
    assert ds.values["WS2M"][ds.date_keys.index("20200227")] != ds.values["WS2M"][ds.date_keys.index("20200227")]  # NaN for null
    assert ds.dates[0] == date(2020, 2, 25) and ds.dates[-1] == date(2020, 3, 5) and date(2020, 2, 29) in ds.dates
    assert ds.units["T2M_MAX"] == "C" and ds.units["ALLSKY_SFC_SW_DWN"] == "MJ/m^2/day" and ds.fill_value == -999.0
    assert (ds.time_standard, ds.api_version, ds.api_name) == ("LST", "v2.10.3", "POWER Daily API")
    assert ds.grid_cell_elevation_m == 15.06 and ds.sources == ["MERRA2", "SYN1DEG", "POWER"]


def test_duplicate_json_keys_and_bad_dates_are_reported_not_hidden():
    text = json.dumps(make_payload(START, date(2020, 2, 27)))
    text = text.replace('"20200226": ', '"20200225": ', 1)  # duplicate key inside the first parameter
    text = text.replace('"20200227"', '"20200230"')  # impossible calendar date
    ds = parse_power_json(text.encode(), None)
    codes = [i["code"] for i in ds.parse_issues]
    assert "DUPLICATE_KEY_IN_JSON" in codes and "UNPARSEABLE_DATE" in codes
    assert None in ds.dates


def test_mismatched_date_keys_between_parameters_flagged():
    d = make_payload(START, END)
    d["properties"]["parameter"]["WS2M"].pop("20200301")
    ds = parse_power_json(json.dumps(d).encode(), REQ)
    assert any(i["code"] == "DATE_KEYS_DIFFER_BETWEEN_PARAMETERS" and i["parameter"] == "WS2M" for i in ds.parse_issues)


@pytest.mark.live
def test_live_power_api_smoke(tmp_path):  # pragma: no cover - deselected by default (-m "not live")
    c = PowerClient(RawCache(tmp_path))
    req = PowerRequest(11.55, 105.47, date(2023, 1, 1), date(2023, 1, 10), ("T2M_MAX",))
    res = c.fetch(req)
    assert parse_power_json(res.raw, req).time_standard == "LST"
    c.close()
    _ = timedelta
