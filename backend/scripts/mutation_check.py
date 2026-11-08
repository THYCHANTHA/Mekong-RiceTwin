"""TEST-4: prove the scientific tests can fail. Applies one deliberate defect at a time to the source, runs the
tests, restores the original file (always, via finally), and reports whether the defect was caught.

    backend\\.venv\\Scripts\\python.exe backend\\scripts\\mutation_check.py > docs\\evidence\\day03\\mutation_checks.txt
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
FAO = BACKEND / "src/ricetwin/eto/fao56.py"
DATASET = BACKEND / "src/ricetwin/weather/dataset.py"
QA = BACKEND / "src/ricetwin/weather/qa.py"
CACHE = BACKEND / "src/ricetwin/weather/cache.py"
CLIENT = BACKEND / "src/ricetwin/weather/power_client.py"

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
]

TESTS = ["tests/unit", "tests/scientific", "tests/integration"]


def run_tests() -> tuple[int, str]:
    p = subprocess.run([sys.executable, "-m", "pytest", "-q", "-x", "-p", "no:cacheprovider", *TESTS], cwd=BACKEND, capture_output=True, text=True)
    last = [ln for ln in p.stdout.strip().splitlines() if ln.strip()][-1] if p.stdout.strip() else p.stderr[-200:]
    return p.returncode, last


def main() -> int:
    code, last = run_tests()
    print(f"BASELINE (no mutation): exit={code}  {last}")
    if code != 0:
        print("baseline is not green; mutation results would be meaningless")
        return 2
    survived = 0
    for name, path, old, new in MUTATIONS:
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
    print(f"SUMMARY: {len(MUTATIONS) - survived}/{len(MUTATIONS)} mutations caught; survivors/skipped: {survived}")
    return 0 if survived == 0 and code == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
