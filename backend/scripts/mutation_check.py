"""TEST-4: prove the scientific tests can fail. Applies one deliberate defect at a time to the source, runs the
tests, restores the original file (always, via finally), and reports whether the defect was caught.

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\mutation_check.py > docs\\evidence\\day03\\mutation_checks.txt
"""
from __future__ import annotations

import hashlib
import os
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
FAO = BACKEND / "src/ricetwin/eto/fao56.py"
DATASET = BACKEND / "src/ricetwin/weather/dataset.py"
QA = BACKEND / "src/ricetwin/weather/qa.py"
CACHE = BACKEND / "src/ricetwin/weather/cache.py"
CLIENT = BACKEND / "src/ricetwin/weather/power_client.py"
ADAPTER = BACKEND / "src/ricetwin/crop_engine/adapter.py"
WBAL = BACKEND / "src/ricetwin/crop_engine/water_balance.py"
DERIVE = BACKEND / "src/ricetwin/crop_engine/derive.py"
SCEN = BACKEND / "src/ricetwin/crop_engine/scenarios.py"
CEWEATHER = BACKEND / "src/ricetwin/crop_engine/weather.py"
API_SERVICE = BACKEND / "src/ricetwin/api/simulation_service.py"
API_ROUTES = BACKEND / "src/ricetwin/api/simulations.py"
API_MODELS = BACKEND / "src/ricetwin/api/simulation_models.py"
SC_METRICS = BACKEND / "src/ricetwin/scenarios/metrics.py"
SC_DEFS = BACKEND / "src/ricetwin/scenarios/definitions.py"
SC_ECON = BACKEND / "src/ricetwin/scenarios/economics.py"
SC_SERIES = BACKEND / "src/ricetwin/scenarios/series.py"
SC_SERVICE = BACKEND / "src/ricetwin/scenarios/service.py"
SC_EXPORTS = BACKEND / "src/ricetwin/scenarios/exports.py"
API_COMPARISONS = BACKEND / "src/ricetwin/api/comparisons.py"
DC_OPT = BACKEND / "src/ricetwin/decision/optimizer.py"
DC_STRAT = BACKEND / "src/ricetwin/decision/strategies.py"
DC_SERVICE = BACKEND / "src/ricetwin/decision/service.py"
DC_MODELS = BACKEND / "src/ricetwin/decision/models.py"
DC_EXPORTS = BACKEND / "src/ricetwin/decision/exports.py"
API_DECISIONS = BACKEND / "src/ricetwin/api/decisions.py"
API_ACCESS = BACKEND / "src/ricetwin/api/access.py"
API_APP = BACKEND / "src/ricetwin/api/app.py"
CB = BACKEND / "src/ricetwin/calibration"
CB_UNITS, CB_CLASS, CB_INGEST, CB_COMP, CB_OBS, CB_SPLIT, CB_METRICS, CB_SENS, CB_SRC = (CB / f for f in (
    "units.py", "classify.py", "ingest.py", "comparability.py", "observations.py", "split.py", "metrics.py", "sensitivity.py", "sources.py"))
RB_SWEEP = BACKEND / "src/ricetwin/robustness/sweep.py"

MUTATIONS = [
    ("PM denominator wind coefficient 0.34 -> 0.35", FAO, "den = d + gm * (1.0 + 0.34 * u)", "den = d + gm * (1.0 + 0.35 * u)"),
    ("grass albedo 0.23 -> 0.25", FAO, "ALBEDO_GRASS = 0.23", "ALBEDO_GRASS = 0.25"),
    ("es from e0(Tmean) instead of mean of e0(Tmax), e0(Tmin)", FAO, "return _out((saturation_vapour_pressure(tmax) + saturation_vapour_pressure(tmin)) / 2.0)", "return _out(saturation_vapour_pressure((tmax + tmin) / 2.0))"),
    ("solar constant 0.0820 -> 0.0830", FAO, "GSC = 0.0820", "GSC = 0.0830"),
    ("Rso elevation term 2e-5 -> 0", FAO, "return _out((0.75 + 2e-5 * z) * r)", "return _out((0.75 + 0.0 * z) * r)"),
    ("psychrometric coefficient 0.665e-3 -> 0.655e-3", FAO, "GAMMA_COEF = 0.665e-3", "GAMMA_COEF = 0.655e-3"),
    ("Rnl uses 273.16 -> 273.16+5", FAO, "KELVIN = 273.16 ", "KELVIN = 278.16 "),
    ("remove Rs/Rso <= 1 limit", FAO, "return _out(np.minimum(raw, 1.0)), _out(raw > 1.0)", "return _out(raw), _out(raw > 1.0)"),
    ("remove 0.5 m/s wind floor", FAO, "u2_used = np.maximum(u2, u2_floor)", "u2_used = u2"),
    ("G ignored in Rn-G term", FAO, "0.408 * d * (np.asarray(_arr(\"rn\", rn)) - np.asarray(_arr(\"g\", g)))", "0.408 * d * (np.asarray(_arr(\"rn\", rn)))"),
    ("declination phase 1.39 -> 1.30", FAO, "0.409 * np.sin(2.0 * np.pi * j / 365.0 - 1.39)", "0.409 * np.sin(2.0 * np.pi * j / 365.0 - 1.30)"),
    ("double wind-height conversion applied to WS2M in the pipeline", DATASET, 'u2_m_s=v["WS2M"],', 'u2_m_s=v["WS2M"] * 4.87 / np.log(67.8 * 2.0 - 5.42) * 1.2,'),
    ("QA ignores the -999 fill value", QA, "fill_values = {ds.fill_value, -999.0}", "fill_values = set()"),
    ("cache skips SHA-256 verification", CACHE, 'if meta.get("response_sha256") != actual:', "if False:"),
    ("client retries permanent 4xx errors", CLIENT, "if resp.status_code == 429 or 500 <= resp.status_code <= 599:", "if resp.status_code == 429 or 400 <= resp.status_code <= 599:"),
    ("client drops time-standard from the query", CLIENT, '"time-standard": self.time_standard,', ""),
    # ---- crop-engine layer (Day 4)
    ("water balance: transpiration left out of the outputs", WBAL, "out = runoff + deep_percolation + tile_drainage + soil_evaporation + transpiration", "out = runoff + deep_percolation + tile_drainage + soil_evaporation"),
    ("water balance: ponded water left out of storage", WBAL, "total = soil + ponded_mm", "total = soil"),
    ("adapter: irrigation efficiency ignored", ADAPTER, 'irr_field = arr["IrrDay"] * (1.0 if ir.method == "net" else eff)', 'irr_field = arr["IrrDay"]'),
    ("adapter: rain and ET0 columns swapped (positional input contract)", ADAPTER, '"Precipitation": np.array(weather.rain_mm[i0:i1], dtype=float), "ReferenceET": np.array(weather.eto_mm[i0:i1], dtype=float),', '"Precipitation": np.array(weather.eto_mm[i0:i1], dtype=float), "ReferenceET": np.array(weather.rain_mm[i0:i1], dtype=float),'),
    ("adapter: output cut one row too long (includes a zero row after harvest)", ADAPTER, "n = step + 1", "n = step + 2"),
    ("adapter: simulation may start before the planting day (engine reset ignored)", ADAPTER, "if request.simulation_start != c.planting_date:", "if False:"),
    ("adapter: unspecified soil layer accepted", ADAPTER, "if len(request.initial_water.per_layer) != 2:", "if False:"),
    ("adapter: initial ponding left out of the initial storage", ADAPTER, "initial_storage_mm(theta0, dz, f.initial_ponding_mm if f.bunds else 0.0)", "initial_storage_mm(theta0, dz, 0.0)"),
    ("weather: engine ET0 floor removed", CEWEATHER, "ENGINE_ETO_MIN = 0.1", "ENGINE_ETO_MIN = 0.0"),
    ("derive: bund-capacity threshold 0.99 -> 0.5", DERIVE, "BUND_CAPACITY_FRACTION = 0.99", "BUND_CAPACITY_FRACTION = 0.5"),
    ("derive: senescence threshold 0.001 -> 0.5", DERIVE, "SENESCENCE_DROP = 0.001", "SENESCENCE_DROP = 0.5"),
    ("scenarios: drought window starts one day late", SCEN, "DROUGHT_DAP_FIRST, DROUGHT_DAP_LAST, DROUGHT_FACTOR = 30, 75, 0.0", "DROUGHT_DAP_FIRST, DROUGHT_DAP_LAST, DROUGHT_FACTOR = 31, 75, 0.0"),
    ("scenarios: excess-water factor 2.0 -> 1.5", SCEN, "EXCESS_FACTOR = 2.0", "EXCESS_FACTOR = 1.5"),
    ("scenarios: baseline initial ponding 40 -> 0", SCEN, "BASELINE_INITIAL_PONDING_MM = 40.0", "BASELINE_INITIAL_PONDING_MM = 0.0"),
    # ---- simulation API (Day 7): the safety-critical logic
    ("api: provenance accepts any engine name for the scientific source", API_SERVICE, "if result.engine.name != OspyAdapter.name:", "if False:"),
    ("api: synthetic result accepted without its SYNTHETIC warnings", API_SERVICE, "if not SYNTHETIC_CODES <= codes:", "if False:"),
    ("api: result hash not verified before returning", API_SERVICE, "if result.result_sha256 != result.compute_hash():", "if False:"),
    ("api: an engine failure is silently answered with the synthetic season", API_SERVICE, '            raise ApiError(500, "ENGINE_ERROR", f"the crop engine failed: {exc}") from exc', "            return demo_season.build()"),
    ("api: cache key ignores the scenario", API_MODELS, "return sha256_of(self.model_dump(mode=\"json\"))", "return sha256_of({\"source\": self.source})"),
    ("api: local-only guard removed (Day 18: the access decision is ignored)", API_ROUTES, "    if not decision.allowed:", "    if False:"),
    # ---- access policy (Day 18: a proxy on the same machine must not make visitors local)
    ("access: forwarding headers ignored (a same-machine proxy makes everyone local again)", API_ACCESS, "    if forwarded:", "    if False:"),
    ("access: Host header not checked (DNS rebinding, public host name)", API_ACCESS, "    if not is_loopback_host(_hostname_of_host_header(headers.get(\"host\") or \"\")):", "    if False:"),
    ("access: Origin/Referer of another website accepted", API_ACCESS, "        if value is not None and not _page_is_local(value):", "        if False:"),
    ("access: configured token not required for local requests", API_ACCESS, "    if policy.token is not None and not token_ok:", "    if False:"),
    ("access: remote opt-in no longer needs a token", API_ACCESS, "        if allow_remote and token is None:", "        if False:"),
    ("access: server mode still runs the engine", API_ACCESS, '        return self.mode == "local"', "        return True"),
    ("access: peer address not checked", API_ACCESS, "    if not is_loopback_host(peer_host):", "    if False:"),
    ("app: unexpected errors leak their message", API_APP, '        return _error_json(500, "INTERNAL_ERROR", "an unexpected error occurred on the server")', '        return _error_json(500, "INTERNAL_ERROR", str(exc))'),
    ("api: wait limit removed (timeout never raised)", API_SERVICE, "fut.result(timeout=self._timeout_s)", "fut.result()"),
    ("api: planting-date window rule removed", API_SERVICE, "if planting < weather.dates[0] or (end - planting).days + 1 < MIN_WINDOW_DAYS:", "if False:"),
    ("api: disabled scientific source still runs", API_SERVICE, 'if request.source == "local_scientific" and not self._scientific_enabled:', "if False:"),
    # ---- scenario laboratory (Day 8)
    ("lab metrics: ET left as transpiration only (Es dropped)", SC_METRICS, "et = tr + es", "et = tr"),
    ("lab metrics: harvest yield read from the first season row instead of the harvest day", SC_METRICS, "yield_t = c.dry_yield_t_ha[last]", "yield_t = c.dry_yield_t_ha[idx[0]]"),
    ("lab metrics: inactive post-harvest rows admitted into the season", SC_METRICS, "idx = [i for i, g in enumerate(r.daily.crop.growing_season) if g]", "idx = list(range(len(r.daily.crop.growing_season)))"),
    ("lab metrics: zero NORMAL value still produces a percentage", SC_METRICS, "        if n.value == 0.0:\n            out.append(MetricDelta(id=m.id, absolute=absolute, percent=None,", "        if False:\n            out.append(MetricDelta(id=m.id, absolute=absolute, percent=None,"),
    ("lab metrics: irrigation productivity defined even without irrigation", SC_METRICS, "if irrigation > 0.0 else None", "if True else None"),
    ("lab metrics: ET productivity unit conversion off by 10x", SC_METRICS, "MM_TO_M3_PER_HA = 10.0", "MM_TO_M3_PER_HA = 100.0"),
    ("lab definitions: drought window excludes its first day", SC_DEFS, "lo <= dap <= hi", "lo < dap <= hi"),
    ("lab definitions: transformation changes all days regardless of the window", SC_DEFS, 'if (t.kind == "multiplier" and lo <= dap <= hi)', 'if (t.kind == "multiplier")'),
    ("lab economics: profit adds the costs instead of subtracting", SC_ECON, "profit = revenue - total_cost", "profit = revenue + total_cost"),
    ("lab economics: revenue ignores the price", SC_ECON, "revenue = quantity_kg * inputs.price_per_kg_usd", "revenue = quantity_kg"),
    ("lab series: a missing date is zero-filled instead of null", SC_SERIES, "tuple(by_date.get(d) for d in axis)", "tuple(by_date.get(d, 0.0) for d in axis)"),
    ("lab series: calendar mismatch between scenarios not refused", SC_SERIES, "        if len(seen) > 1:", "        if False:"),
    ("lab service: independent weather-transformation check removed", SC_SERVICE, "if sw.series_sha256 != expected.series_sha256:", "if False:"),
    ("lab service: cache key ignores the engine version", SC_SERVICE, '"engine_name": engine.name, "engine_version": engine.version,', '"engine_name": engine.name, "engine_version": "",'),
    ("lab service: input-identity check between scenarios removed", SC_SERVICE, 'if ex.result.request.model_dump(mode="json", exclude={"scenario_id", "label", "weather"}) != ref:', "if False:"),
    ("lab service: result-to-scenario consistency check removed", SC_SERVICE, "        if problems:\n            raise ApiError(500, \"PROVENANCE_MISMATCH\"", "        if False:\n            raise ApiError(500, \"PROVENANCE_MISMATCH\""),
    ("lab api: comparison endpoint no longer local-only", API_COMPARISONS, "    require_local_client(request)\n    return comparison_service_of(request).compare(body)", "    return comparison_service_of(request).compare(body)"),
    ("lab exports: statements missing from the CSV header", SC_EXPORTS, '    lines += [f"# STATEMENT: {s}" for s in h["statements"]]\n', ""),
    ("lab exports: weather hashes missing from the CSV header", SC_EXPORTS, 'f"transformed weather sha256 {s[\'transformed_weather_sha256\']}; input sha256', 'f"transformed weather {s[\'planting_date\']}; input sha256'),
    # ---- decision lab (Day 9, G8)
    ("decision: yield constraint ignored", DC_OPT, "meets = o.yield_t_ha >= alpha * baseline_yield", "meets = True"),
    ("decision: water budget ignored", DC_OPT, "within = decision_mm(o.irrigation_gross_mm) <= budget_mm", "within = True"),
    ("decision: selection maximises irrigation", DC_OPT, "return min(feasible, key=lambda p: (p.irrigation_mm, -p.yield_t_ha, p.index))", "return min(feasible, key=lambda p: (-p.irrigation_mm, -p.yield_t_ha, p.index))"),
    ("decision: infeasible candidates may be selected (a result is manufactured)", DC_OPT, "feasible = [p for p in points if p.feasible]", "feasible = list(points)"),
    ("decision: dominance without the strictly-better condition", DC_OPT, " and any(x > y for x, y in zip(va, vb))", ""),
    ("decision: zero baseline yield not handled", DC_OPT, "    if baseline_yield <= 0.0:\n", "    if False:\n"),
    ("decision: engine cap overrun accepted", DC_OPT, "if cap is not None and gross > cap + BUDGET_ACCOUNTING_TOLERANCE_MM:", "if False:"),
    ("decision: daily irrigation not reconciled with the season total", DC_OPT, "if abs(gross - r.summary.irrigation_reported_mm) > BUDGET_ACCOUNTING_TOLERANCE_MM:", "if False:"),
    ("decision: generated threshold candidates not capped by the budget", DC_STRAT, "threshold=ThresholdParameters(soil_moisture_targets_pct=(level,) * 4), max_depth_per_event_mm=depth, season_water_budget_mm=budget_mm,", "threshold=ThresholdParameters(soil_moisture_targets_pct=(level,) * 4), max_depth_per_event_mm=depth, season_water_budget_mm=None,"),
    ("decision: schedule dates off by one day (planting not day 1)", DC_STRAT, "return tuple(planting + timedelta(days=d - 1) for d in range(first_dap, last_dap + 1, interval))", "return tuple(planting + timedelta(days=d) for d in range(first_dap, last_dap + 1, interval))"),
    ("decision: threshold targets not passed to the engine", DC_STRAT, 'return IrrigationSpec(method="soil_moisture_threshold", soil_moisture_targets_pct=s.threshold.soil_moisture_targets_pct, **common)', 'return IrrigationSpec(method="soil_moisture_threshold", **common)'),
    ("decision: candidate bound removed", DC_STRAT, "if len(out) > MAX_CANDIDATES:", "if False:"),
    ("decision: cache key ignores the engine input", DC_SERVICE, '"input_sha256": sreq.input_sha256, ', ""),
    ("decision: independent weather-transformation check removed", DC_SERVICE, "if sw.series_sha256 != transformed_weather(original, defn.rainfall, sreq.crop.planting_date).series_sha256:", "if False:"),
    ("decision: invalid strategies executed without pre-validation", DC_SERVICE, "        for s in [baseline_strategy, *candidates]:\n            self._validate(ctx, s)\n", ""),
    ("decision: integrity errors swallowed as failed candidates", DC_SERVICE, "if exc.code not in CANDIDATE_FAILURE_CODES:", "if False:"),
    ("decision: economics ignore the irrigation volume", DC_SERVICE, "irrigation_mm=outcome.irrigation_gross_mm, water_cost=wc)", "irrigation_mm=0.0, water_cost=wc)"),
    ("decision: unsupported settings silently ignored (extra fields allowed)", DC_MODELS, 'model_config = ConfigDict(frozen=True, extra="forbid")', 'model_config = ConfigDict(frozen=True, extra="ignore")'),
    ("decision: schedule order and duplicates not validated", DC_MODELS, "if dates != sorted(dates) or len(set(dates)) != len(dates):", "if False:"),
    ("decision exports: result hashes missing from the candidate CSV", DC_EXPORTS, 'c.input_sha256 or "", c.result_sha256 or "",', 'c.input_sha256 or "", "",'),
    ("decision api: optimize no longer local-only", API_DECISIONS, "    require_local_client(request)\n    return decision_service_of(request).optimize(body)", "    return decision_service_of(request).optimize(body)"),
    ("decision path: wait limit removed for prepared runs", API_SERVICE, "result = fut.result(self._timeout_s)", "result = fut.result()"),
    ("economics: water cost ignored", SC_ECON, "irrigation_per_ha = inputs.irrigation_cost_per_ha_usd + (water_cost.cost_per_mm_per_ha_usd * irrigation_mm if water_cost is not None else 0.0)", "irrigation_per_ha = inputs.irrigation_cost_per_ha_usd"),
    # ---- calibration foundation (Day 10, G9)
    ("calibration units: moisture conversion inverted", CB_UNITS, "return y * (1.0 - moisture_fraction(from_moisture_pct)) / (1.0 - moisture_fraction(to_moisture_pct))", "return y * (1.0 - moisture_fraction(to_moisture_pct)) / (1.0 - moisture_fraction(from_moisture_pct))"),
    ("calibration units: unknown unit accepted silently", CB_UNITS, "    if k not in table:\n", "    if False:\n"),
    ("calibration units: unknown moisture basis treated as known", CB_UNITS, "if from_moisture_pct is None or to_moisture_pct is None:", "if False:"),
    ("calibration classify: non-aromatic merged into aromatic", CB_CLASS, '(r"^non[\\s-]*aromatic\\s+(paddy|rice)", "non_aromatic_paddy"),', '(r"^non[\\s-]*aromatic\\s+(paddy|rice)", "aromatic_paddy"),'),
    ("calibration ingest: missing value filled with zero", CB_INGEST, '    if v is None or str(v).strip() in ("", "-", "..", "n/a"):\n        return None', '    if v is None or str(v).strip() in ("", "-", "..", "n/a"):\n        return 0.0'),
    ("calibration ingest: duplicate rows not detected", CB_INGEST, "            if key in seen:", "            if False:"),
    ("calibration ingest: published-yield consistency check removed", CB_INGEST, "if y is not None and y_q is not None and abs(y_q * 1000.0 - y) > YIELD_ROUNDING_TOLERANCE_KG_HA / 2 + 1e-9:", "if False:"),
    ("calibration ingest: reference-period mismatch hidden", CB_INGEST, "    elif stated != (source.reference_period_start, source.reference_period_end):", "    elif False:"),
    ("calibration ingest: unknown geography accepted", CB_INGEST, "            level = geography.level_of(current)", "            level = \"province\""),
    ("calibration comparability: aromatic rice not blocking", CB_COMP, 'd.append(Dimension(name="rice type", status="blocking"', 'd.append(Dimension(name="rice type", status="partial"'),
    ("calibration comparability: dry season not blocking", CB_COMP, 'd.append(Dimension(name="season", status="blocking"', 'd.append(Dimension(name="season", status="partial"'),
    ("calibration comparability: a number produced for NOT_COMPARABLE pairs", CB_COMP, 'if label != "NOT_COMPARABLE":', "if True:"),
    ("calibration observations: harvest moisture optional", CB_OBS, "    moisture_pct: float = Field(gt=0, lt=40)", "    moisture_pct: float | None = Field(default=None)"),
    ("calibration observations: observations outside the season accepted", CB_OBS, "            if e.date < start or (self.crop.harvest_date and e.date > end):", "            if False:"),
    ("calibration split: leakage check removed", CB_SPLIT, "        if both:\n            raise SplitError", "        if False:\n            raise SplitError"),
    ("calibration split: daily rows of one season accepted as units", CB_SPLIT, "if len({(u.field_id, u.season_id) for u in units}) != len(units):", "if False:"),
    ("calibration metrics: NSE denominator uses the simulated values", CB_METRICS, "    den = math.fsum((o - mo) ** 2 for _, o in p)", "    den = math.fsum((s - mo) ** 2 for s, _ in p)"),
    ("calibration metrics: relative error divides by zero silently", CB_METRICS, "    if any(o == 0 for _, o in p):", "    if False:"),
    ("calibration sensitivity: baseline-hash guard removed", CB_SENS, "if expected_baseline_sha256 is not None and base_res.result_sha256 != expected_baseline_sha256:", "if False:"),
    ("calibration sensitivity: configuration hash ignores the overrides", CB_SENS, '"overrides": {k: overrides[k] for k in sorted(overrides)}, ', ""),
    ("calibration sensitivity: phenology constraint not enforced", CB_SENS, "            if why:", "            if False:"),
    ("calibration sources: preserved original overwritten", CB_SRC, "        if sha256_file(dst) != sha256_file(src):", "        if False:"),
    ("adapter: unknown crop-parameter override accepted (engine would ignore it)", ADAPTER, "        if unknown:\n", "        if False:\n"),
    ("adapter: override not recorded in the result warnings", ADAPTER, "        if self._overrides:\n            warns.append", "        if False:\n            warns.append"),
    # Day 11: multi-year / planting-date robustness sweep
    ("robustness: insufficient-weather cell reported as FAILED instead of NOT_RUN", RB_SWEEP, 'return Cell(**common, status="NOT_RUN_INSUFFICIENT_WEATHER", reason=exc.details[0]["message"]), None', 'return Cell(**common, status="FAILED", reason=exc.details[0]["message"]), None'),
    ("robustness: QA flag ignores the end of the season", RB_SWEEP, "if season[0] <= d <= season[1]", "if season[0] <= d"),
    ("robustness: synthetic drought weather labelled as NASA POWER", RB_SWEEP, '"drought": "synthetic_transformation"}', '"drought": "nasa_power_daily"}'),
    ("robustness: population instead of sample standard deviation", RB_SWEEP, "sd = statistics.stdev(vals) if n >= 2 else None", "sd = statistics.pstdev(vals) if n >= 2 else None"),
    ("robustness: drought effect sign inverted", RB_SWEEP, "change_pct=((dr - n) / n * 100.0)", "change_pct=((n - dr) / n * 100.0)"),
    ("robustness: report hash does not cover the cells", RB_SWEEP, '"report_sha256": content_hash(draft, {"report_sha256"})', '"report_sha256": content_hash(draft, {"report_sha256", "cells"})'),
]

TESTS = ["tests/unit", "tests/scientific", "tests/integration"]


def run_tests() -> tuple[int, str]:
    p = subprocess.run([sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", *TESTS], cwd=BACKEND, capture_output=True, text=True)
    last = [ln for ln in p.stdout.strip().splitlines() if ln.strip()][-1] if p.stdout.strip() else p.stderr[-200:]
    return p.returncode, last


LOCK = BACKEND / ".mutation.lock"
# Day 18: optional `--only <text>` runs only the mutations whose name contains the text (default: all)
ONLY = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else ""


def main() -> int:
    if LOCK.exists():
        print(f"REFUSED: {LOCK} exists - another mutation run is active (or crashed: verify sources against git/backups, then delete the lock)")
        return 3
    LOCK.write_text(str(os.getpid()))
    before = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in {m[1] for m in MUTATIONS}}
    try:
        return _run()
    finally:
        after = {p: hashlib.sha256(p.read_bytes()).hexdigest() for p in before}
        clean = before == after
        print(f"SOURCE FILES BYTE-IDENTICAL TO PRE-RUN STATE: {clean} ({len(before)} files)")
        LOCK.unlink(missing_ok=True)


def _run() -> int:
    code, last = run_tests()
    print(f"BASELINE (no mutation): exit={code}  {last}")
    if code != 0:
        print("baseline is not green; mutation results would be meaningless")
        return 2
    survived = 0
    selected = [m for m in MUTATIONS if not ONLY or ONLY in m[0]]
    for name, path, old, new in selected:
        original_bytes = path.read_bytes()  # byte-exact backup (line endings preserved)
        original = original_bytes.decode("utf-8")
        if old not in original:
            print(f"[SKIPPED - pattern not found] {name}")
            survived += 1
            continue
        try:
            path.write_bytes(original.replace(old, new, 1).encode("utf-8"))
            code, last = run_tests()
        finally:
            path.write_bytes(original_bytes)
        verdict = "CAUGHT (tests failed)" if code != 0 else "SURVIVED (tests still pass)  <-- test gap"
        if code == 0:
            survived += 1
        print(f"[{verdict}] {name}\n      -> {last}")
    code, last = run_tests()
    print(f"AFTER RESTORE: exit={code}  {last}")
    print(f"SUMMARY: {len(selected) - survived}/{len(selected)} mutations caught; survivors/skipped: {survived}" + (f" (only names containing {ONLY!r})" if ONLY else ""))
    return 0 if survived == 0 and code == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
