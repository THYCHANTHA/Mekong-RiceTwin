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


---

# Day 4 validation - crop-engine adapter (gate G3)

Date 2026-11-08. All numbers come from code in this repository (`backend/scripts/engine_experiments.py`, the tests, `docs/evidence/day04/`). This section validates the **adapter and the engine's
water accounting**. It does **not** validate the crop model against Cambodian data (none exists) - see ADR-002 (PROVISIONAL).

## D4-1. Location evidence (Task 0)

Approved point 11.55 N, 105.47 E. Boundary layers re-retrieved 2026-11-08 (Open Development Cambodia GeoServer; OCHA/HDX from the Dept. of Geography, MLMUPC; CC BY). WGS84 point-in-polygon:

| Level | Feature | Code | Result | Distance to polygon boundary |
|---|---|---|---|---|
| Cambodia (union of 25 provinces) | - | - | inside | - |
| Province | Prey Veng | KH14 | inside | 22,560 m |
| District | Svay Antor | KH1413 | inside | 6,692 m |
| Commune | Angkor Tret | KH141301 | inside | 1,834 m |

The re-retrieved files have the same byte sizes and feature counts as Day 3 but **different SHA-256**: the only differing bytes are the server-injected `"timeStamp"` (6 bytes per file); all features and
geometries are identical (checked feature by feature). Hashes: province `02ce7bce...`, district `2dadae21...`, commune `b2a2c654...` (Day 3: `2607fe1a...`, `0d06db7b...`, `efe58adc...`).
"Ta Ream Lech": the MEF 2025 village list (API `data.mef.gov.kh/api/v1/public-datasets/pd_66a8603a00604c000123e147`, 14,576 villages, found by binary search after an HTTP 429) contains
**Ta Ream Lech, code 14130105, commune 141301 (Angkor Tret)**, and Ta Ream Kaeut 14130106. No village polygons or coordinates exist in any source found, so "near" Ta Ream Lech is a statement about the
commune, not a measured distance. Dataset correspondence: 15 checks (manifest hashes, request/retrieval/site/location/elevation coordinates, LST, AG, period, province/district/commune codes) pass; four tamper
tests (changed site coordinates, another longitude in `request.json`, failed verdict, wrong commune) and a wrong requested point are all refused. Evidence: `docs/evidence/day04/location/`.

## D4-2. Independent water-balance closure

`dS = P + Irr_to_field + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr` (infiltration internal), coded from the **raw engine DataFrames** (not from the adapter). Tolerance 1e-9 mm/day (float64 arithmetic, fixed in advance).

| Configurations (20) | Days | Max abs daily residual |
|---|---|---|
| rainfed bund 50/150/250 mm; no bunds (curve-number runoff); initial ponding 50 mm; initial FC; initial WP (dry start); schedule 3x40 mm at 100 % and 70 % efficiency; constant 20 mm/day; soil-moisture threshold; net irrigation at 100 % and 70 %; tile drainage; PaddyRiceGDD; drought window; rain x2; years 2019, 2022, 2023 | 2,076 | **2.93e-13 mm** |

Day-type coverage inside these runs (each separately within tolerance): 467 ordinary days (rain < 1 mm, no irrigation), 266 heavy-rain days (>= 20 mm), 441 days with runoff/bund overtopping, 147 irrigation days,
104 tile-drain days. Every term except capillary rise and groundwater inflow is non-zero somewhere (those two are zero by construction: no water table). Counter-tests: counting infiltration as an input
breaks closure (> 1 mm); treating the lost 30 % of irrigation as inflow gives a residual of exactly 12 mm on a 40 mm event; leaving out one real term gives a residual equal to that term.
Through the adapter, all six scenario results (2 crops x 3 scenarios) close (max 2.8e-13 mm) and their stored residual equals an independent recomputation from the result's own arrays.
**Full closure is demonstrated; no process is known to be missing from the outputs.** Missing from the *physics* (not the accounting): a groundwater table, lateral seepage, sub-bund horizontal exchange.

## D4-3. Surface storage (ponded water) - see SCIENTIFIC_METHOD Day 4 section 4

Verified by the ponded-water tests (13 on ponding and TileDrain, plus the adapter-level efficiency test): range [0, bund]; rises only with rain/irrigation (every rising day has inflow); falls no faster than 15 + Es + Tr when nothing enters; on bund-overtopping days the end-of-day depth is
>= bund - (Es + Tr); no bunds -> always 0 and runoff instead; irrigation raises it on the day of application and not before; initial ponding enters the storage. Draining a full 150 mm pond with the
rain switched off, the daily fall equals **Es + Tr + 2.0 mm** (clay Ksat) to 1e-6 mm while the pond exceeds 20 mm. Verdict: usable as the model-derived field-average ponded depth.

## D4-4. PaddyRice vs PaddyRiceGDD (identical weather, soil, bunds, initial state, CO2; 2021, planted 15 June)

| Quantity | PaddyRice | PaddyRiceGDD |
|---|---|---|
| Season length | 104 d (fixed) | 100 d (98-100 across 2019-2023) |
| Milestones (DAP): green canopy / max root depth / peak canopy / senescence start / HI build start / maturity | 3 / 21 / 73 / 75 / 68 / 104 | 3 / 20 / 69 / 70 / 64 / 100 |
| Peak canopy cover | 0.949 | 0.949 |
| Peak biomass (g m-2) | 1703 | 1622 |
| Dry yield (t/ha) / yield potential | 7.323 / 7.378 | 6.977 / 7.034 |
| Rain / ET / runoff / deep percolation (mm) | 898 / 417 / 188 / 188 | 875 / 402 / 185 / 180 |
| Accumulated GDD at last day | 1969 | 1895 (target 1900) |
| Canopy RMSE vs the other model over the common 100 days | 0.094 (max 0.365) | |

Mathematical differences: stage lengths in days vs growing degree days; canopy growth/decline coefficients per day (0.12257 / 0.0933) vs per GDD (0.007004 / 0.005003); the thermal crop ends on the day nearest
1900 GDD (measured: 1898.7 / 1894.9 / 1892.3 / 1901.1 in 2019 / 2021 / 2022 / 2023). Daily GDD are identical in both models (a weather quantity). Yield differs by 4.7 % - smaller than the unknown calibration error, so it
was **not** used to choose; the default is PaddyRice for reasons independent of yield (ADR-001). No observed Cambodian phenology exists.

## D4-5. Scenarios (PaddyRice; GDD shown for comparison)

| Scenario | Rain (mm) | Dry yield (t/ha) | vs NORMAL | ET (mm) | Runoff | Deep perc. | Days ponded / at bund capacity | Rain lost (runoff + percolation) |
|---|---|---|---|---|---|---|---|---|
| NORMAL | 898 | 7.323 | - | 417 | 188 | 188 | 91 / 3 | 42 % |
| DROUGHT (rain x0, DAP 30-75) | 503 | 3.493 | **-52.3 %** | 328 | 0 | 87 | 39 / 0 | 17 % |
| EXCESS WATER (rain x2) | 1796 | 7.389 | **+0.9 %** | 426 | 1070 | 193 | 95 / 3 | 70 % |
| *GDD: NORMAL / DROUGHT / EXCESS* | 875 / 480 / 1750 | 6.977 / 1.574 / 7.037 | 0 / -77.4 % / +0.9 % | | | | | |

Same baseline, crop parameters untouched, weather changes recorded in the request. **Excess water does not reduce yield** (the engine has no waterlogging response: `Aer=-1e10`, `LagAer=1e10`); it is shown through the
separate surplus indicators and the `AERATION_STRESS_DISABLED` warning. The thermal crop is hurt more by the same calendar drought window (-77 % vs -52 %) because its shorter season places the window closer to
flowering and yield formation (HI build starts DAP 64 vs 68). Rainfall sweep (drought-window rain x 0 / 0.25 / 0.5 / 0.75 / 1): biomass and transpiration are monotone (relative 1e-6); yield 3.49 / 7.05 / 7.37 / 7.32 / 7.32
t/ha - the 0.5 value exceeds the baseline by 0.66 % through the bounded harvest-index adjustment (SCI-5 revised).

## D4-6. Sensitivity to synthetic assumptions (PaddyRice, 2021)

| Assumption | Values -> dry yield (t/ha) |
|---|---|
| Initial ponding (mm) | 0: 6.967 · 25: 7.233 · 40: 7.323 · 50: 7.362 · 100: 7.403 |
| Bund height (mm), 40 mm initial ponding | 50: 7.323 · 100: 7.323 · 150: 7.323 · 250: 7.323 (runoff 290 / 238 / 188 / 88 mm) |
| Year (planted 15 June) | 2019: 7.329 · 2021: 7.323 · 2022: 7.438 · 2023: 7.475 |

Yield is insensitive to bund height (runoff absorbs the difference) and to the year in the calendar crop, but about 5 % sensitive to initial ponding. Season length is 104 d every year (calendar crop) and 98-100 d (thermal crop).

## D4-7. Cross-check with the Windows AquaCrop 6.1 paddy reference shipped inside the engine package (plausibility, not validation)

Configuration (found by searching bunds x height x initial water on season 1 only, then applied unchanged): `PaddyRice`, `Paddy` soil, bunds 0.20 m, field-capacity start, planting 1 August, rainfed.

| Year | Yield OSPy / Windows (t/ha) | diff | Days OSPy / Win | Runoff mm | Drainage mm |
|---|---|---|---|---|---|
| 2000 | 6.600 / 6.595 | +0.1 % | 104 / 102 | 325 / 326 | 146 / 144 |
| 2001 | 6.615 / 6.314 | +4.8 % | 104 / 97 | 0 / 0 | 92 / 92 |
| 2002 | 5.672 / 5.325 | +6.5 % | 104 / 102 | 0 / 0 | 66 / 67 |
| 2003 | 6.784 / 7.148 | -5.1 % | 104 / 100 | 0 / 0 | 167 / 168 |
| 2004 | 5.120 / 4.707 | +8.8 % | 104 / 94 | 0 / 0 | 28 / 32 |
| 2005 | 6.850 / 6.880 | -0.4 % | 104 / 95 | 0 / 0 | 108 / 102 |
| 2006 | 6.856 / 6.870 | -0.2 % | 104 / 94 | 0 / 0 | 116 / 140 |
| 2007 | 6.476 / 6.333 | +2.3 % | 104 / 95 | 0 / 0 | 111 / 111 |
| 2008 | 6.928 / 7.048 | -1.7 % | 104 / 96 | 78 / 78 | 182 / 179 |
| 2009 | 6.702 / 6.641 | +0.9 % | 104 / 92 | 201 / 203 | 155 / 148 |
| 2010 | 6.960 / 6.901 | +0.9 % | 104 / 93 | 69 / 70 | 179 / 169 |

Runoff agrees within 2.2 mm in every season; drainage within 24 mm (2006) and mostly within 6 mm; yield mean difference +1.5 %, mean |difference| 2.9 %, max 8.8 %.
**The acceptance criterion declared before examining seasons 2-11 (mean |diff| <= 2 %, max <= 5 %) is NOT met.** Season lengths differ (reference 92-102 d: a thermal-time crop; `PaddyRiceGDD` gave 121 and 116 days in the first two
Hyderabad years before the engine raised an error on the third), so the reference's inputs are not reproducible from the package. The regression guards in the test (runoff <= 5 mm, mean |yield diff| <= 4 %, max <= 10 %) were
set after seeing these results and are labelled as such.

## D4-8. Determinism and independence from run time
Two independent runs: identical `result_sha256` (`034c84e0...`); run timestamp and wall time are excluded from the hash; JSON round trip preserves the hash; a one-number edit changes it. The adapter run takes about 0.2 s per season.

## D4-9. Defects and traps found while testing (all fixed or documented)
(1) NaN rainfall crashed validation inside the hash function instead of being reported - fixed. (2) The Day 1 smoke test started soil layer 2 at 0 m3/m3 (E-1). (3) Planting-day reset (E-2). (4) Positional weather columns (E-3).
(5) The reported CO2 for the planting year was `None` because the engine interpolates its table - fixed to mirror `np.interp`. (6) SCI-5 was false for AquaCrop (E-5). (7) Several hand-derived expectations in my own tests were wrong
(means, a muddled example, a guessed Ksat-limited pond decay, coverage floors) and were corrected from the measured behaviour, never by loosening a tolerance of a published or pre-registered number.
(8) Process incident: a mutation-check run launched in a background subshell kept running after I believed it had died; a second run collided with it and left one source file mutated. Detected because the script's own baseline check failed; all
sources were then verified against backups/Git (byte-identical or restored), the script now uses a lock file and an end-of-run hash check, and the final run reported "SOURCE FILES BYTE-IDENTICAL TO PRE-RUN STATE: True".

## D4-10. Mutation checks (TEST-4)
30 deliberate defects (16 from Day 3 plus 14 in the engine layer). Result: **29 of 30 caught**. The survivor - "adapter: irrigation efficiency ignored" - exposed a real gap (efficiency was tested on the raw engine, not through the adapter);
a test was added and the same mutation now fails it (verified one-off). After the run the suite was 451 passed. Evidence: `docs/evidence/day04/mutation_checks.txt`. The final 30-mutation run was not repeated after adding the test (about 12 minutes); the one-off verification stands in for it.

## D4-11. Commands and results
| Command | Result |
|---|---|
| `backend\.venv\Scripts\python.exe -m pytest -q` | **451 passed, 1 deselected** (live test), 1 warning (Starlette/httpx deprecation, unchanged); exit 0 |
| `pip check` / `compileall` / lock = installed | No broken requirements / exit 0 / identical (no package added) |
| `npm run typecheck`, `npm test`, `npm run build` | exit 0 / 11 passed / built |
| `npx playwright test` | 4 passed |
| `scripts\test-all.ps1` | `RESULT: PASS (all 12 steps)`, exit code **0** (`docs/evidence/day04/test-all_final.txt`) |
First gate attempt failed at the Playwright step because the dev API server I had started for the user's preview still occupied port 8000; I stopped that single process and re-ran.
Test files added: `test_engine_contract_and_validation` (28), `test_engine_derive_and_balance` (10), `test_engine_ospy_adapter` (34), `test_engine_water_balance` (28), `test_engine_surface_storage_and_tile_drain` (14),
`test_engine_crops_scenarios_reference` (17) = 131 new tests (320 -> 451). No earlier test was deleted or weakened; the Day 3 network guard was refined (loopback allowed) before Day 4.

## D4-12. Not validated / limitations
No Cambodian yield, phenology, soil-moisture or ponding observations. FAO AquaCrop 7.3 not yet used (Day 5). Absolute yields are about twice the national average. No waterlogging response. Initial ponding changes yield by ~5 %.
Single field, 1.2 m modelled depth, no water table, no lateral flow, no pests/nutrients/salinity/lodging. The village "Ta Ream Lech" is not geometrically verified. Reference cross-check is a plausibility check with an unpublished reference crop.


---

## Day 8 - Scenario comparison laboratory (gate G7)

Everything below was executed. Evidence: `docs/evidence/day08/` (`test-all_final.txt`, `mutation_checks.txt`, `mutation_checks_run1.txt`, `scenario_summary.json`, `exports/`, `perf_lab_*.json`, hash manifests); documents `docs/scenarios/`. Model status unchanged: **PROVISIONAL**.

| # | Check | Result |
|---|---|---|
| D8-1 | All three scenarios executed by the REAL AquaCrop-OSPy 3.1.0 adapter; results equal independent adapter runs | PASS (`test_all_three_scenarios_are_executed_by_the_real_engine_and_equal_independent_runs`) |
| D8-2 | The results reproduce the committed Day 4 evidence: result hashes and yields of NORMAL / DROUGHT / EXCESS WATER equal `docs/evidence/day04/engine_experiments.json` | PASS (hashes `034c84e04ac0...`, `b096bcfed4c5...`, `b4b449c1efcf...`) |
| D8-3 | Scenario inputs differ only by the documented rainfall transformation (crop, soil, planting, ponding, bunds, irrigation, CO2, window, engine version identical; weather hashes differ) | PASS; a scenario whose initial ponding is changed is refused (`SCENARIO_INPUT_MISMATCH`) |
| D8-4 | Weather transformation recomputed independently from the original series and the definition: drought window days 30-75 inclusive (2021-07-14 to 2021-08-28), only wet days in it change, rain x2 exactly, temperature / ET0 / dates untouched, NORMAL identity, deterministic | PASS (and the independent hash equals the engine's own for both scenarios) |
| D8-5 | All 17 metrics recomputed with a separate numpy implementation from the raw arrays, and compared with the engine's season summary | PASS to 1e-12 relative (`test_metrics_match_an_independent_calculation_from_the_raw_arrays`, `..._agree_with_the_engine_season_summary`) |
| D8-6 | Edge cases: ET = Tr + Es; ET water productivity unit conversion; irrigation productivity unavailable when rainfed (never infinite); ET productivity unavailable at zero ET; post-harvest zero rows leave every metric unchanged; non-contiguous rows refused; no active rows -> all unavailable with reasons; zero NORMAL denominator gives no percentage but keeps the absolute difference | PASS |
| D8-7 | Economics: hand-checked arithmetic (7.0 t/ha at 0.30 USD/kg with 590 USD/ha costs = 2,100 revenue, 1,510 profit), area scaling, fresh/dry basis, zero harvest (no break-even), input validation, immutability, nothing hardcoded (outputs follow the inputs) | PASS |
| D8-8 | Date alignment: joined on calendar date; a shorter season gets null (never zero, no carry-forward); a 5-day shifted calendar is refused; cumulative channels equal running sums and end at the season totals | PASS |
| D8-9 | Cache correctness: each scenario executed once across repeated requests; economics-only change runs no engine; 3 configurations = 9 executions with 9 distinct content keys; the key changes with engine name, engine version, original weather hash, transformed weather hash, input hash and scenario definition; a fresh service reproduces every hash | PASS |
| D8-10 | Determinism: a fresh service gives identical `comparison_id`, `report_sha256`, `manifest_sha256` and result hashes | PASS (`cmp_1cbe9f734e75a1ac817d`) |
| D8-11 | Safety: local-only (403 for non-loopback, for comparison and exports), disable switch, missing / tampered dataset (503), engine unavailable (503), invalid requests and planting dates (422, before any run), failing scenario fails the whole comparison with no partial report, wrong-scenario result and wrong transformation refused | PASS |
| D8-12 | Exports (4 files): provenance, dates, engine version, weather hashes (original and transformed), scenario definitions, assumptions, units, limitations in every file; CSV parses; daily CSV has 104 aligned rows and blank cells for missing records; JSON round-trips; no source code or local paths | PASS (unit tests and real-browser downloads) |
| D8-13 | Front end: 313 Vitest tests (104 new for Day 8, 209 -> 313: contract parity, comparison client, retargeting, chart geometry, labData selectors, 8 chart / table / selector / economics / export components, the full lab page); real-browser lab tests on software and hardware WebGL compare the dashboard AND the 3D scene (water mesh height, plant stage, selected date) with the engine's own values for each scenario | PASS |
| D8-14 | Final gate `scripts/test-all.ps1`: 15 steps, exit 0; backend 629 passed, Vitest 313 passed, Playwright 56 passed (28 per renderer) | PASS |
| D8-15 | Mutation: 58 mutants (the 39 earlier plus 19 for the lab). Run 1: 56/58 caught; the two survivors were real test gaps (the input-identity check and the result-to-scenario consistency check); two tests were added and each was verified to kill its mutant with the file restored byte-identical. Run 2 (full suite on the final tree, after the fix): 58/58 caught, 0 survivors; baseline 616 passed; all 20 mutated source files byte-identical afterwards; 0 hash mismatches against the pre-run snapshot. | see sentence |
| D8-16 | Performance: scenario switch median 26.6 ms (hardware) / 344 ms (software), about two rendered frames; cold API for 3 scenarios 468 ms; one canvas, 89 draw calls. No optimisation made (`docs/visualization/lab_performance.md`) | MEASURED |

Defects found by the Day 8 tests and fixed: (a) a fast click on a chart read stale hover state (found only by the real-browser test; the date is now computed from the click's own position); (b) the browser's built-in constraint validation blocked the economics form before its own message could show (`noValidate`); (c) the gate's farm performance test overwrote the committed Day 7 evidence again (now writes to `day08`, Day 7 files restored from Git).

**What this does NOT show:** no comparison with observations; potential-level yields (about twice the national mean); no waterlogging response (so EXCESS WATER cannot lose yield: this is stated on screen and in every export); FAO 7.3 cross-check still blocked pending written permission (not in the repository); OSPy licensing unresolved (local execution only); economics are illustrative placeholders; one field-average result per scenario; measurements from one machine and one GPU.

## Day 9 - Smart Farm Decision Lab (gate G8)

Everything below was executed. Evidence: `docs/evidence/day09/` (`test-all_final.txt`, `test-all_gate1_failed_swiftshader_race.txt`, `mutation_checks.txt`, `mutation_checks_run1.txt`,
`decision_summary.json`, `exports/`, `perf_*.json`, source-hash snapshots, `evidence_hashes.txt`); documents `docs/decision/`, `docs/irrigation/`. Model status unchanged: **PROVISIONAL**.

| # | Check | Result |
|---|---|---|
| D9-1 | Installed engine inspected (source + probe runs): methods 0/1/3 supported in the lab; 2 not exposed by the adapter; 4/5 excluded with reasons; no ponding-target rule | documented (`irrigation_capabilities.md`) |
| D9-2 | Rainfed, threshold and fixed-schedule strategies executed by the REAL AquaCrop-OSPy 3.1.0 adapter; candidate results equal independent adapter runs built without the decision service (identical input and result hashes) | PASS |
| D9-3 | NORMAL reference of the lab = the Day 8 NORMAL result (hash `034c84e04ac0...`) | PASS |
| D9-4 | Contracts: unsupported methods and unknown settings rejected (`extra="forbid"`); schedule order, duplicates, depth limit, pre-planting dates; threshold ranges; rainfed with irrigation settings rejected; search ranges canonical and bounded; > 100 candidates refused (117 tested); invalid configurations execute NOTHING | PASS |
| D9-5 | Budget: every generated irrigated candidate carries the budget as engine cap; applied gross irrigation <= budget (1e-6 mm); daily sum = engine season total; over-cap and inconsistent results refused; a visitor schedule above the budget reported infeasible; budget 0 -> rainfed only | PASS |
| D9-6 | Feasibility boundaries (>= and <=), selection vs brute force (200 random sets + real report), tie-breaks, NO_FEASIBLE_STRATEGY (nothing selected, nothing relaxed), BASELINE_YIELD_ZERO (provoked self-consistent zero-yield results), FAILED candidates recorded, integrity failures abort | PASS |
| D9-7 | Determinism and cache: a fresh service reproduces `report_sha256`; a repeat request executes 0 runs (hit rate 1.0); every distinct input executed exactly once; cache key changes with engine version, input and weather | PASS |
| D9-8 | Pareto: flags equal brute-force dominance; listed dominators really dominate; ties kept and named; 3-objective frontier = 2-objective frontier (randomised test, stated in the report); selected always on the frontier | PASS |
| D9-9 | Economics: the Day 8 calculator, extended with an optional per-mm water cost (Day 8 output unchanged, recorded Day 8 hashes still match); same assumptions for all strategies; editable; economics-only change re-uses all runs | PASS |
| D9-10 | Front end: 351 Vitest tests (38 new: contract parity over three schemas, client consistency checks incl. 9 tamper cases, controls -> request, loading, errors, NO_FEASIBLE display, run switching keeps the date and updates water/irrigation from the new result, candidate re-evaluation must reproduce its hash, economics refresh, exports, irrigation scene mapping) | PASS |
| D9-11 | Browser (both renderers, real engine): open, choose a fixed schedule, budget 150 mm, target 95 %, run; the page's request replayed independently gives the same report; candidate flags and frontier match; the real water mesh height equals the engine's ponding x3 before and after switching to NORMAL and changes; inflow marker and HUD follow the engine's irrigation; the calendar date is kept; an inspected candidate reproduces its recorded hash; the downloaded report and CSV carry hashes and limitations; an impossible target gives NO_FEASIBLE_STRATEGY; API failure shows no data; invalid schedule explained | PASS |
| D9-12 | Final gate `scripts/test-all.ps1`: 16 steps, exit 0; backend 683, Vitest 351, Playwright 64 | PASS |
| D9-13 | Mutation: 81 mutants (58 earlier + 23 for the decision lab). Run 1: 80/81; the survivor (integrity errors of a CANDIDATE swallowed as failed candidates) was a real test gap; a test was added and verified to kill it; source restored byte-identical. Run 2 (full suite, final tree): **81/81 caught**, 0 survivors; baseline 670 passed; 26 mutated files byte-identical afterwards | see sentence |
| D9-14 | Performance (one machine): default search 37 candidates + 2 references = 39 engine runs, 5.5-8.4 s cold on the server, 0.19-0.23 s cached (100 % hits); through the browser API 5.6 s cold / 0.2-0.3 s cached; strategy switch median 22.9 ms (Iris Xe) / 32.4 ms (SwiftShader); one canvas | MEASURED |

Defects found by the Day 9 tests and fixed: (a) floating-point noise at the engine seasonal cap decided selections and frontier membership (irrigation now compared at 1e-6 mm);
(b) the Markdown report truncated result hashes; (c) the candidate bound could never trigger (raised to a real limit of 100); (d) a duplicated wait-limit line made a Day 7
mutant ambiguous (made distinct, own mutant added); (e) the mutation survivor above; (f) a browser test read the water mesh one frame early on the software renderer
(gate attempt 1 failed; the test now waits for the rendered frame; the app was correct). The Day 7/8 performance tests now write to `day09/`, so Day 8 evidence is untouched.

**What this does NOT show:** no comparison with observations or measured irrigation; the selection is the best in a bounded grid, not a global optimum; simulated water
differences are not real-world savings; no ponding-depth irrigation and no waterlogging response in the engine; economics are illustrative placeholders; FAO 7.3 still blocked
(written permission not in the repository); OSPy licence unresolved (local only); one machine, one GPU, Chromium only.

## Day 10 - Cambodian crop calibration and validation foundation (gate G9)

Everything below was executed. Evidence: `docs/evidence/day10/` (logs of all gate attempts, `swiftshader_stall_diagnosis.md`, `mutation_checks.txt`, `sensitivity_report.json`, `sensitivity_summary.csv`,
`perf_*.json`, `source_hashes_before_mutation.txt`, `evidence_hashes.txt`); data `data/reference/cambodia_agriculture/SOURCES.json`, `data/processed/cambodia_agriculture/`,
`data/templates/field_observations/`; documents `docs/calibration/`. Status: **PROVISIONAL - NOT LOCALLY CALIBRATED** (ADR-002 unchanged). No crop parameter of the
baseline was changed; no field observation exists; nothing here is a calibration or a field validation.

| # | Check | Result |
|---|---|---|
| D10-1 | Pre-flight re-audit (`docs/status/previous_milestone_audit.md` section 7): HEAD `08bf740`, clean tree, Days 1-9 evidence hashes OK, fresh backend run 683 passed; G4 still blocked (no `docs/validation/permission/`) | PASS / G4 BLOCKED |
| D10-2 | Source register: 5 sources (NIS CAS 2024, CAS 2023, Census of Agriculture 2023, USDA FAS GAIN CB2025-0006, FAO AquaCrop 7.3 Reference Manual Ch. 1) with publisher, period, sampling design, unit, rice and season classification, yield definition, units, moisture basis, access conditions, attribution and limitations; 8 NIS originals preserved in the git-ignored `raw/` with SHA-256 and size (`register_cambodia_sources.py --check`) | PASS |
| D10-3 | **Restoration after the loss of the local folder (2026-11-28):** the 8 originals were re-downloaded from the URLs recorded in `SOURCES.json` (`https://nis.gov.kh/...`, TLS verification on) into a staging folder outside the repository, hashed there, and copied into `raw/` only after **8/8 SHA-256 and size matches** (byte-identical publications; no expected hash was edited). `raw/` is still git-ignored (`git check-ignore` verified); no original is committed | PASS (8/8) |
| D10-4 | Ingestion: 180 records = 2 surveys x 30 geographies (Cambodia, 4 zones, 25 provinces) x 3 paddy types from Table 4.a of the CAS 2023 and CAS 2024 workbooks, every value with its cell reference and the source-file hash; missing values reported, never filled (CAS 2023: 120 info + 87 warning MISSING_VALUE; CAS 2024: 118 + 68); both reference-period label inconsistencies reported (DATA_GAP_REGISTER G-4); `ingest_cambodia_agriculture.py --check` rebuilds the committed files from the originals byte-identically | PASS |
| D10-5 | Published-versus-recomputed yields agree (e.g. CAS 2023 national non-aromatic 3.14 published vs 3.136 t/ha from quantity/area; CAS 2024 Prey Veng 3.74 vs 3.740) | PASS |
| D10-6 | Comparability (13 assessments): the simulated baseline (dry 7.32 t/ha; 8.32-8.51 t/ha at a 12-14 % screening moisture) is **2.1-2.7x** the official non-aromatic paddy yields (national 2.45-2.71x, Prey Veng 2.12-2.28x) - PARTIALLY_COMPARABLE (all seasons combined, moisture basis unknown, self-reported); aromatic paddy and mixed totals NOT_COMPARABLE. **0 of 13 usable for calibration** | DOCUMENTED (screening only) |
| D10-7 | Observation contract (`FieldSeasonObservation`, JSON Schema, blank template and harvest sheet; `export_observation_template.py --check`): units, moisture-corrected yield, dated phenology, provenance and data status required; synthetic or estimated values cannot be labelled measured | PASS |
| D10-8 | Validation split by field-season (never by daily rows), designs `field`, `farm`, `season`, `field_and_season`; deterministic salted assignment; isolation check; metrics (MAE, RMSE, bias, relative error, NSE) with explicit refusal of degenerate inputs. No data exist to split | PASS (framework only) |
| D10-9 | Sensitivity (NOT calibration): baseline reproduced the registered hash `034c84e0...`; 10 parameters one-at-a-time (20 runs) + 8-sample Latin hypercube (seed 20261109; 1 sample REJECTED_CONSTRAINT by the phenology check, not executed); ranking by |normalised yield sensitivity| MaturityCD, WP, HI0, Kcb, HIstartCD, CCx, CDC_CD, CGC_CD, Zmax, p_up2; WP has a literature range (15-20 g/m2), the others are exploratory windows; no value adopted | PASS |
| D10-10 | Crop-parameter overrides exist only for experiments: allow-list verified against the installed engine (which silently ignores unknown names), recorded in the result as `CROP_PARAMETERS_OVERRIDDEN`; the default path and its hashes are unchanged | PASS |
| D10-11 | Tests: backend 722 passed (39 calibration tests in the dedicated gate step: 19 + 7 test functions, several parametrised), Vitest 351, Playwright 64 | see D10-13 |
| D10-12 | Mutation: 105 mutants (81 earlier + 24 for calibration and the adapter overrides): **105/105 caught**, 0 survivors; baseline 709 passed; 35 mutated files byte-identical afterwards | PASS |
| D10-13 | Gate `scripts/test-all.ps1` (18 steps): attempts 1-3 on 2026-11-09 failed / failed / interrupted (logs kept); attempt 4 on 2026-11-28 after restoration failed at Playwright (2 of 64) and attempt 5 failed at Playwright (1 of 64), both below; attempt 6, after the trace-setting fix, **PASS (all 18 steps, exit 0)**: backend 722, Vitest 351, Playwright 64 passed / 0 failed / 0 skipped (`test-all_gate6_passed_after_trace_fix.txt`); **final verification run after the documentation (attempt 7): FAIL** - 17/18 steps; Playwright 63 passed / 1 failed: `[chromium-swiftshader]` first farm test, page blocked 15 s (`test-all_gate7_failed_final_verification_swiftshader_gpu_channel_stall.txt`) | **FAIL** (passed once in attempt 6; the required final run failed) |

Gate attempts 4 and 5 (logs `test-all_gate4_failed_swiftshader_stall_and_appcontrol_first_launch.txt`, `test-all_gate5_failed_swiftshader_trace_snapshot_stall.txt`):
(a) `[chromium-gpu]` decision test: the browser did not start - `chrome.exe` exited with 0xC0E90002 (`STATUS_SYSTEM_INTEGRITY_POLICY_VIOLATION`, Windows Application Control)
on the very first launch of the freshly downloaded Chromium 1254; the 31 later launches of the same executable in that run succeeded. Environment, not application.
(b) `[chromium-swiftshader]` first farm test: the page stayed on "Loading the synthetic demonstration..." for 15 s although the API answered in 245 ms (trace network log).
Attempt 5: the same SwiftShader-only symptom in the decision test (water mesh still at the previous run's height after 15 s, value 0.22627616390835545).
**Diagnosis** (`swiftshader_stall_diagnosis.md`): the page was not wrong but frozen for 31-46 s; CPU profiles showed no JavaScript on the stack; Chrome traces showed one
36 s GPU-process task (`BeginAccessImages` inside `FinishPaintRenderPass`) and the renderer blocked in a synchronous command-buffer wait; the console reported
"GPU stall due to ReadPixels" although the application never reads pixels. Controlled runs of the decision test (3 each): default trace 2 failed; screencast off 3 failed;
**DOM snapshots off 3 passed**; tracing off 3 passed. Cause: Playwright's trace snapshotter reading the WebGL canvas back on the software renderer. Hypotheses tested and
refuted on the way: "old headless shell only", "trace screencast". **Fix:** `frontend/playwright.config.ts` `trace: { mode: 'retain-on-failure', snapshots: false }`.
No assertion, timeout, retry count, browser version or application code was changed; the hardware renderer never showed the symptom.
**Attempt 7 (final verification) - a second mechanism, NOT fixed:** the first farm test after the decision PERFORMANCE test fails also with tracing off; a traced probe
showed the new page's renderer blocked 23.6 s in `EstablishGpuChannelSync` while the GPU process's main thread was still occupied by work left from the previous test
(`swiftshader_stall_diagnosis.md` section 5). Remedies change what the gate tests (software compositing flag, `preserveDrawingBuffer`, browser per test, longer first
load on the software renderer) and are left to the project owner.

**G9 verdict: NOT PASSED.** Every G9-specific check passes (D10-2 to D10-12, and all 17 non-browser gate steps in every attempt since the restoration), but the gate's
Playwright step on the software renderer is not reliably green; the full gate passed in 1 of 4 attempts since the restoration (attempts 4-7).

**What this does NOT show:** no calibration and no validation against Cambodian field measurements (none exist); CAS / census / USDA figures are aggregate, self-reported,
all-season statistics with unknown moisture basis, not daily field observations; the model is not shown to be correct for Cambodia; fertilizer (nutrient) stress, waterlogging,
pests and lodging are not modelled; the FAO 7.3 cross-check (G4) is still blocked by the missing written permission; the OSPy licence question is unresolved (local only);
one machine, Chromium only.

## Day 11 - Multi-year and planting-date robustness (SCI-9, SCI-10)

Not a validation: the PROVISIONAL engine's response to weather year, planting date, rainfall scenario and crop-duration representation. Method, findings and limits:
`docs/robustness/ROBUSTNESS_METHOD.md`; tables `docs/robustness/ROBUSTNESS_RESULTS.md` (generated); evidence `docs/evidence/day11/`.

| # | Check | Result |
|---|---|---|
| D11-1 | Grid: 5 POWER years (2019-2023) x 6 planting dates (15 May - 1 Aug) x NORMAL / DROUGHT (synthetic) x PaddyRice / PaddyRiceGDD = 120 cells; 108 executed, 12 NOT_RUN (plantings after 15 June 2023: less than 200 days of weather left; never extrapolated); 12 QA-flagged (2020 seasons containing the 2020-06-14/15 warning days) | PASS |
| D11-2 | Every cell runs the API path (`scenario_inputs` + `run_prepared`); cells equal independent `SimulationService.run` results (input and result hashes); the 2021-06-15 NORMAL PaddyRice cell reproduces the registered baseline `034c84e0...` (the runner refuses to write otherwise) | PASS |
| D11-3 | Weather kinds labelled per cell (`nasa_power_daily` / `synthetic_transformation`); DROUGHT weather hash and rainfall differ from NORMAL; water balance closes in all 108 executed cells; all cells rainfed (0 mm irrigation) | PASS |
| D11-4 | Statistics on executed cells only (sample sd, CV, min, max); pure-function tests incl. empty, single value, zero mean, non-finite input; report hash covers every cell and is reproducible; `run_robustness.py --check` rebuilds all committed files byte-identically | PASS |
| D11-5 | **Finding (measured):** without water stress the simulated yield does not depend on weather: fully ponded NORMAL PaddyRice seasons of one year have identical yields (1e-9 t/ha) despite transpiration differences up to 17 mm; the year-to-year rise (7.33 -> 7.47 t/ha) is the CO2 adjustment of the planting year: on the raw engine with CO2 fixed at 415 ppm, 2019 and 2022 give the identical yield 7.32868 t/ha | DOCUMENTED + TESTED |
| D11-6 | Spread: NORMAL PaddyRice mean 7.39 t/ha, CV 0.7 % (n 27); PaddyRiceGDD 7.01, CV 1.1 %; DROUGHT CV 40 % / 49 %; paired DROUGHT - NORMAL change PaddyRice mean -29 % (-2 % to -99 %), PaddyRiceGDD -32 % | MEASURED |
| D11-7 | Tests: 16 new (`tests/integration/test_robustness.py`); backend 738 passed, 1 deselected (live) | PASS |
| D11-8 | Mutation: 6 new mutants (NOT_RUN reported as FAILED, QA window end ignored, synthetic weather labelled as POWER, population sd, drought sign, report hash without cells) added to `mutation_check.py` (now 111); scoped run against the robustness tests: **6/6 caught**, source byte-identical (`mutation_checks_robustness_subset.txt`). The full 111-mutant suite was NOT re-run | PASS (scoped) |
| D11-9 | Gate: a 19th step runs `run_robustness.py --check`. The full browser gate was NOT re-run for this backend-only change (it would rewrite the committed Day 10 browser evidence, and its software-renderer step is still intermittently failing, see Day 10) | NOT RUN (stated) |

**What this does NOT show:** no observation is involved; the insensitivity of unstressed yield to weather is a property of this engine configuration (normalised water
productivity, no nutrient, pest, disease, lodging or waterlogging response), not a statement about Cambodian farms; one grid point, one soil, five years; yields remain
uncalibrated potential-level values.
