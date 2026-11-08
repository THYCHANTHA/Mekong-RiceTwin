# VALIDATION_REPORT - weather pipeline and FAO-56 ETo (Day 3, gate G2)

Date: 2026-11-08. Scope: NASA POWER pipeline and reference evapotranspiration only. Nothing here validates a crop model.
All numbers below were produced by the code in this repository (commands in section 8; raw outputs in `docs/evidence/day03/`).

## 1. Verdict

| Part | Result |
|---|---|
| FAO-56 Example 17 (Bangkok, ETo 5.72) | 18/18 quantities within tolerance; ETo 5.7161 vs 5.72 (diff -0.0039) |
| FAO-56 Example 18 (Uccle, ETo 3.88) | 19/19 quantities within tolerance; ETo 3.8803 vs 3.88 (diff +0.0003) |
| Weather pipeline (client, cache, QA, frozen data) | all tests pass, offline |
| Frozen dataset | 1,826 days, 0 hard errors, 2 review warnings |
| Test suite | 320 backend + 11 frontend + 4 E2E pass; 16/16 deliberate defects caught |
| Study location | **Day 1 sample point failed verification**; a verified *candidate* site is used - needs your confirmation |

## 2. Pre-registered tolerances (not changed)

* Final ETo: **0.05 mm/day** (fixed on Day 1, `MODEL_ASSUMPTIONS.md` section 7; asserted by a test that fails if the value is edited).
* Printed intermediates of the FAO examples: 1.5 x the last printed decimal place. This rule was written in `tests/fixtures/fao56_worked_examples.json`
  **before** the first comparison run, because FAO prints rounded values. No tolerance was edited after seeing a result.
  (Tests I got wrong, and fixed because *my test* was mis-specified - not the tolerance of any published number: see section 5.)

## 3. FAO-56 worked examples

Sources: FAO-56 Chapter 4, Examples 17 and 18 (https://www.fao.org/4/x0490e/x0490e08.htm) and Chapter 3 Examples 2, 3, 5, 6, 8, 9, 10, 11, 12, 14
(https://www.fao.org/4/x0490e/x0490e07.htm). Inputs, units, published values, sections and the inconsistencies found in the source text are in
`backend/tests/fixtures/fao56_worked_examples.json`. Values are compared **unrounded**.

Source inconsistencies noted while transcribing (none required a tolerance change): Example 17 prints gamma as 0.0674 and 0.0667; Example 18
prints `es` without the division by two, N as 16.1 and 16.3, and u2 with a decimal comma; Example 18's "10 km/h = 2.78 m/s" reproduces the printed
u2 = 2.078 only with the exact 10/3.6 conversion; Chapter 3 Example 10 gives the latitude as -22.70 and -22.90.

### Example 17 - Bangkok, April (monthly), `ea` given, `G` from Eq. 44, `Rs` from 8.5 h sunshine

| Quantity | FAO-56 printed | Implementation | Difference | Tolerance | |
|---|---:|---:|---:|---:|:--:|
| pressure_kpa | 101.3 | 101.276361 | -0.023639 | 0.15 | PASS |
| gamma_kpa_per_c | 0.0674 | 0.067349 | -0.000051 | 0.00015 | PASS |
| delta_kpa_per_c | 0.246 | 0.245800 | -0.000200 | 0.0015 | PASS |
| e0_tmax_kpa | 5.56 | 5.560824 | +0.000824 | 0.015 | PASS |
| e0_tmin_kpa | 3.28 | 3.282771 | +0.002771 | 0.015 | PASS |
| es_kpa | 4.42 | 4.421798 | +0.001798 | 0.015 | PASS |
| vpd_kpa | 1.57 | 1.571798 | +0.001798 | 0.015 | PASS |
| ra_mj_m2_day | 38.06 | 38.057633 | -0.002367 | 0.015 | PASS |
| daylight_hours | 12.31 | 12.312496 | +0.002496 | 0.015 | PASS |
| n_over_N | 0.69 | 0.690356 | +0.000356 | 0.015 | PASS |
| rs_mj_m2_day | 22.65 | 22.651057 | +0.001057 | 0.015 | PASS |
| rso_mj_m2_day | 28.54 | 28.544747 | +0.004747 | 0.015 | PASS |
| rs_over_rso | 0.79 | 0.793528 | +0.003528 | 0.015 | PASS |
| rns_mj_m2_day | 17.44 | 17.441314 | +0.001314 | 0.015 | PASS |
| rnl_mj_m2_day | 3.11 | 3.108626 | -0.001374 | 0.015 | PASS |
| rn_mj_m2_day | 14.33 | 14.332688 | +0.002688 | 0.015 | PASS |
| g_mj_m2_day | 0.14 | 0.140000 | +0.000000 | 0.015 | PASS |
| **eto_mm_day** | **5.72** | **5.716131** | **-0.003869** | **0.05** | **PASS** |

### Example 18 - Uccle, 6 July (daily), `ea` from RHmax/RHmin (Eq. 17), wind 10 m -> 2 m (Eq. 47), `Rs` from 9.25 h sunshine

| Quantity | FAO-56 printed | Implementation | Difference | Tolerance | |
|---|---:|---:|---:|---:|:--:|
| u2_m_s | 2.078 | 2.077642 | -0.000358 | 0.0015 | PASS |
| pressure_kpa | 100.1 | 100.123508 | +0.023508 | 0.15 | PASS |
| gamma_kpa_per_c | 0.0666 | 0.066582 | -0.000018 | 0.00015 | PASS |
| delta_kpa_per_c | 0.122 | 0.122113 | +0.000113 | 0.0015 | PASS |
| e0_tmax_kpa | 2.564 | 2.564420 | +0.000420 | 0.0015 | PASS |
| e0_tmin_kpa | 1.431 | 1.430551 | -0.000449 | 0.0015 | PASS |
| es_kpa | 1.997 | 1.997486 | +0.000486 | 0.0015 | PASS |
| ea_kpa | 1.409 | 1.408624 | -0.000376 | 0.0015 | PASS |
| vpd_kpa | 0.589 | 0.588862 | -0.000138 | 0.0015 | PASS |
| ra_mj_m2_day | 41.09 | 41.088376 | -0.001624 | 0.015 | PASS |
| daylight_hours | 16.1 | 16.104612 | +0.004612 | 0.15 | PASS |
| n_over_N | 0.57 | 0.574370 | +0.004370 | 0.015 | PASS |
| rs_mj_m2_day | 22.07 | 22.072052 | +0.002052 | 0.015 | PASS |
| rso_mj_m2_day | 30.9 | 30.898458 | -0.001542 | 0.015 | PASS |
| rs_over_rso | 0.71 | 0.714342 | +0.004342 | 0.015 | PASS |
| rns_mj_m2_day | 17.0 | 16.995480 | -0.004520 | 0.015 | PASS |
| rnl_mj_m2_day | 3.71 | 3.712295 | +0.002295 | 0.015 | PASS |
| rn_mj_m2_day | 13.28 | 13.283185 | +0.003185 | 0.015 | PASS |
| **eto_mm_day** | **3.88** | **3.880259** | **+0.000259** | **0.05** | **PASS** |

Chapter 3 examples (pressure/gamma, mean `es`, `ea` from RH, Ra, N, Rs from sunshine, Rnl, Rns, Rn, wind height) are all asserted in
`tests/scientific/test_fao56_worked_examples.py` (48 tests in that file).

## 4. Independent mathematical checks (not derived from FAO's printed numbers)

* `Ra` equals numerical integration (trapezoid, 200,000 steps) of horizontal insolation over the day for 6 latitudes x 5 dates (relative 1e-6).
* `N` equals a bisection solution of the sunrise condition (4 latitudes); equator at the equinox is ~12 h; polar day = 24 h and polar night = 0 h.
* `Delta` equals the numerical derivative of `e0(T)` within 1e-4 relative; the known 4.2e-5 gap is FAO's rounded constant 4098 vs the exact 17.27 x 237.3 = 4098.171.
* Penman-Monteith equals an independently coded two-term (radiation + aerodynamic) form (relative 1e-12); monotonic responses to sunshine, wind, humidity.
* Soil heat flux: `ETo(G=0) - ETo(G=3)` equals `0.408 Delta/(Delta+gamma*) x 3` (relative 1e-10).
* Scalar and array inputs agree; 20,000 random physical-range cases give finite outputs.

## 5. Degenerate and invalid inputs (all behave as documented)

`Tmax == Tmin` (allowed, finite); `Tmax < Tmin` (error); RH = 0 and 100 % (finite; VPD 0 at 100 %); RH < 0 or > 100 (error); zero wind (0.5 m/s floor applied
**and flagged**; with the floor off, the pure radiation term); zero `Rs` (formula followed, finite); `Rs/Rso` exactly 1 and above 1 (limited, flagged, Rnl equal);
no lower `Rs/Rso` clamp (FAO-56 states none); latitude outside +-90, elevation outside -430..9000 m, day-of-year outside 1..366 or non-integer (errors);
negative `Rs`, negative wind, `Rs > Ra` (errors); NaN / +-inf / None / non-numeric / array containing one NaN with index in the message (errors);
none or several humidity inputs (error); `ea > es` (error, never clamped); polar-night `Rso = 0` (descriptive error).

Test-design errors found and corrected while writing the suite (the code under test was right, or only a guard was missing):
(a) numerical-derivative test used a 1e-6 tolerance although FAO's constant is rounded (fixed to 1e-4 with the exact 4098/4098.171 ratio asserted separately);
(b) an arbitrary "ETo < 30 mm/day" stability bound failed for random hot/dry/windy extremes (32 mm) - replaced by the real property (finite, no NaN/overflow);
(c) `wind_speed_2m_from_height` accepted a 0.1 m measurement height and returned a huge value - **code fixed** (project sanity minimum 0.5 m, documented as not an FAO number);
(d) my hand estimate of Ra in a QA test was wrong - the test now derives it from the function.

## 6. Mutation checks (TEST-4): can the tests fail?

16 deliberate defects, one at a time, then the source is restored byte-for-byte (`backend/scripts/mutation_check.py`; `docs/evidence/day03/mutation_checks.txt`).
Baseline 307 tests green. **16/16 caught**: PM wind coefficient 0.34->0.35; albedo 0.23->0.25; `es` from `e0(Tmean)`; solar constant; Rso elevation term;
gamma coefficient; Kelvin offset in Rnl; Rs/Rso limit removed; wind floor removed; `G` ignored; declination phase; double wind conversion of `WS2M`;
QA ignoring -999; cache skipping SHA-256 verification; retry on permanent 4xx; `time-standard` dropped from the query.
The first run caught only 15/16: removing `G` survived because Example 17's G (0.14 MJ) changes ETo by about 0.04 mm/day, inside the 0.05 tolerance. A dedicated
`G` test was added and the second run caught all 16.

## 7. Weather data results (frozen dataset, `data/weather/prey_veng_angkor_tret_2019_2023/`)

| Check | Result |
|---|---|
| Records | 1,826 = 2019-01-01 .. 2023-12-31; per year 365/366/365/365/365; 2020-02-29 present once; every step exactly +1 day; all keys parse as real dates; no duplicates |
| Fill values (-999), nulls, non-finite | 0 in all 7 parameters |
| Units | exactly the AG daily units (C, %, m/s, MJ/m^2/day, mm/day); time standard LST; API v2.10.3 |
| Hard errors | **0** |
| Warnings | 1 issue type: `PRECIPITATION_VERY_HIGH`, 2 days: **2020-06-14 = 286.35 mm** and **2020-06-15 = 391.13 mm** (two-day total 677 mm). Unverified; likely a coarse-grid product artefact or an extreme event - kept and flagged. 2020 total = 2,533 mm (1,856 mm without these two days). |
| Provenance | retrieved 2026-11-08T08:14:42Z, 1 attempt, HTTP 200; raw SHA-256 `71d9db89...cc0`; manifest of 10 files verified |

Daily ranges (valid values): Tmax 24.45-42.23 C, Tmin 14.84-29.46 C, Tdew 11.71-26.34 C, RH 38.7-95.1 %, WS2M 0.51-4.88 m/s, Rs 5.98-25.35 MJ/m2/day, rain 0-391 mm.
Climatology is coherent with a monsoon regime: Dec-Apr dry (monthly mean rain < 3 mm/day), May-Oct wet (6-13 mm/day; Nov 4.1 is the transition), ETo highest in March (6.60 mm/day), lowest in October (3.59).
Rain per year: 1,559 / 2,533 / 1,938 / 2,162 / 1,396 mm.

## 8. ETo results and sensitivity

| Year | Rain (mm) | ETo primary (Eq. 14, T2MDEW) | ETo Eq. 19 (RH2M) | ETo Eq. 48 (Tdew=Tmin) |
|---|---:|---:|---:|---:|
| 2019 | 1559 | 1771 | 1699 | 1690 |
| 2020 | 2533 | 1725 | 1664 | 1653 |
| 2021 | 1938 | 1623 | 1562 | 1589 |
| 2022 | 2162 | 1527 | 1472 | 1520 |
| 2023 | 1396 | 1750 | 1673 | 1663 |

Daily ETo: mean 4.598, min 1.667, max 9.231 mm/day. Flags: wind floor 0 days; Rs/Rso > 1 on 0 days (max 0.94, min 0.21); `ea > es` on 0 days (min VPD 0.187 kPa).
Method sensitivity (primary minus variant): Eq. 19 mean **+0.178 mm/day (+3.9 %)**, 95th percentile |diff| 0.42, max 0.72; Eq. 48 mean +0.153 (+3.3 %), 95th pct 0.95, max 2.02;
Eq. 48 differs most in the dry season (Dec-Mar mean +0.39 mm/day) because Tmin is a poor dew-point proxy when the air is dry.
**Interpretation:** the primary series exceeds the Eq. 19 series by 55-77 mm per year (3.5-4.4 %) and the Eq. 48 series by 7-87 mm per year (0.5-5.0 %; 2022 is
nearly identical, 2023 differs most). The humidity-method choice is therefore a 3-5 % uncertainty on annual ETo, with larger daily differences in the dry season. It must be carried forward.

What this does **not** show: ETo is **not compared with any measurement** (no pan, lysimeter, flux tower or station ETo was used); the only independent references are the FAO-56 worked examples
(different climates) and analytical checks. Magnitudes (1,500-1,800 mm/year, 3.6-6.6 mm/day) are in the range expected for a lowland humid tropical site, but no literature value for Prey Veng was
retrieved on Day 3, so "plausible" is not "validated".

## 9. Commands and exact results

| Command | Result |
|---|---|
| `backend\.venv\Scripts\python.exe -m pytest -q` | **320 passed, 1 deselected** (the `live` test), 1 warning (Starlette/httpx deprecation, unchanged from Day 2); exit 0 |
| weather pipeline subset (`test_raw_cache`, `test_power_client`, `test_weather_qa`, `test_pip`, `tests/integration`) | 146 passed, 1 deselected; exit 0 |
| ETo subset (`tests/scientific`, `tests/unit/test_eto_fao56.py`) | 161 passed; exit 0 |
| `pip check` | No broken requirements found; exit 0 |
| `python -m compileall -q src tests` | exit 0 |
| `requirements.lock` vs `pip freeze` | identical (no package was added to the project environment) |
| `npm run typecheck`; `npm test`; `npm run build` | exit 0; 11 passed; built |
| `npx playwright test` (swiftshader + gpu projects) | 4 passed |
| `scripts\test-all.ps1` | `RESULT: PASS (all 10 steps)`, exit code **0** (`docs/evidence/day03/test-all_final.txt`) |
| `backend\scripts\mutation_check.py` | 16/16 caught; exit 0 |

Per-file counts: `test_health` 3, `test_native_imports` 10, `test_pip` 7, `test_eto_fao56` 113, `test_fao56_worked_examples` 48, `test_power_client` 67 (+1 live), `test_raw_cache` 14,
`test_weather_qa` 39, `test_frozen_weather` 20 = 321 collected.
Failures met on the way to this result: the first full `test-all` run exited 1 (two real failures): my first network guard blocked asyncio's internal loopback sockets and therefore broke
the three Day 2 health tests (guard changed to block non-loopback addresses only; the Day 2 tests were not touched), and Playwright could not start because the dev servers I had launched for you
earlier occupied port 8000 (stopped, run repeated, servers restarted).

## 10. Not validated / limitations

* No comparison with measured ETo or weather. No second independent ETo implementation was run (no extra package was installed).
* POWER gridded data (0.5 x 0.625 deg meteorology, 1 x 1 deg radiation) may differ from on-farm weather; precipitation and wind in particular. The 677 mm two-day event is unexplained.
* `T2MDEW` is a daily mean, not FAO's early-morning dew point; `WS2M` derivation not found in the docs read.
* The candidate site is a project choice made after the Day 1 point failed; elevation is a surface model (vegetation included) at 30 m, vertical datum taken from documentation.
* The mutation checks cover the listed defects, not all possible ones; coverage was not measured.
