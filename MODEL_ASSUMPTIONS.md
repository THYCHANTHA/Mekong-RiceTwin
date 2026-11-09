# MODEL_ASSUMPTIONS — Mekong RiceTwin

Status: Day 1. Every assumption is tagged:
**[V]** verified on Day 1 with evidence · **[S]** synthetic (invented by us, must be labelled in UI) · **[A]** assumption pending verification · **[L]** known limitation.

---

## 1. What the model is — and is not

- The crop-water engine is **AquaCrop-OSPy 3.1.0** [V], an independent open-source Python reimplementation of AquaCrop whose own README states it "is not an official implementation or version of the FAO AquaCrop model" and mirrors FAO AquaCrop **v7.1** except salinity stress, fertility stress, weed management and perennial herbaceous crops [V].
- It is **not** FAO AquaCrop 7.3. FAO released 7.3 on 2026-07-30 with the first official Python source [V]; 7.3 changes (per its release-note table of contents: maximum crop transpiration coefficient ageing, default value of *fcumul*, soil-water extraction in the root zone, frequency analysis; plus automatic soil hydraulic properties from texture, per the FAO news page) are therefore **not necessarily present** in our engine [V for the titles; the content of the release note PDF could not be text-extracted on Day 1 → [A] for its detailed effect].
- Our results are described as "simulated with an AquaCrop-compatible model", never "FAO AquaCrop results".
- This is a **simulation / decision-support demonstration**, not a measured-yield forecast, not a calibrated Cambodian cultivar model and not agronomic advice.

## 2. Data origin catalogue

| Item | Origin | Tag | Notes |
|---|---|---|---|
| Daily T2M_MAX, T2M_MIN, PRECTOTCORR, ALLSKY_SFC_SW_DWN, RH2M, WS2M | NASA POWER daily API v2.10.3, community AG, sources MERRA2/SYN1DEG/POWER; 365 records, 0 fill values (-999) for 2023 at 11.48 N, 105.99 E [V] | real **gridded reanalysis/satellite-derived**, **not station measurements** | Coarse grid; point value is a grid-cell estimate. Resolution/known biases to be quoted from the official POWER docs on Day 3 [A]. Required acknowledgement text to be added to UI. |
| Reference ET (ETo) | Computed by us with FAO-56 Penman-Monteith from POWER variables | derived | Day-1 smoke test used a quick implementation (annual ETo 1604 mm, mean 4.39 mm/d) — plausible magnitude, **not validated** [A]. Validation against FAO-56 worked examples is a Day 3 gate. POWER also provides `EVPTRNS` (an energy flux) — it is **not** FAO-56 ETo and will not be used as such. |
| Farm location (11.48 N, 105.99 E, ~10 m a.s.l.) | chosen by us as a Mekong-floodplain point in south-east Cambodia | [S] | Treated as a *synthetic farm*, not a surveyed one. Exact province label to be checked against a map on Day 3; elevation to be taken from a DEM or marked assumed. |
| Soil profile | AquaCrop `Paddy` preset (heavy clay: 0.5 m silty clay + 1.5 m clay; Sat 54/55 %, FC 50/54 %, WP 32/39 %, Ksat 15/2 mm/day, CN 77, from `PADDY.SOL` in FAO GUI data) [V] | [S] for Cambodia | It is a generic AquaCrop paddy soil, **not a Cambodian soil survey**. Mekong alluvial soils vary widely. |
| Crop parameters | AquaCrop `PaddyRice` default: transplanted, calendar days, CCx 0.95, WP* 19 g/m², HIo 43 %, 3/21/73/104/65 days to recovery/max root/senescence/maturity/flowering, Zmin 0.30 – Zmax 0.50 m, 10⁶ plants/ha, CGC 0.12257, CDC 0.0933 (from FAO `PaddyRice.CRO`, file header "Default Paddy Rice, Calendar (LosBanos, 15Jan04)") [V] | default, not calibrated | Calibrated to **Los Baños, Philippines**, one cultivar-type, 2004. **Not a Cambodian cultivar** (e.g. photoperiod-sensitive wet-season varieties, or 90–130 day IR varieties). Any Cambodian-looking cultivar is synthetic. |
| Management (bund height, irrigation) | user/synthetic presets | [S] | Smoke test used 0.15 m bund. FAO example bund file uses 0.25 m. |
| Prices, costs | user inputs with synthetic defaults | [S] | Defaults will be placeholders flagged "illustrative", or sourced with citation and date if a reliable source is found; never presented as market data. |
| Field observations | **none exist** | — | No measured yield, soil-moisture or water-depth data are used or fabricated. Comparison to literature yield ranges is a plausibility check only. |

## 3. Day-1 smoke-test result (evidence, not validation)
`docs/evidence/day01/smoke_ospy_paddyrice.py` with real POWER 2023 data, `PaddyRice` planted 15 Jun, simulation 1 Jun–30 Nov, `Paddy` soil, saturated start, bunds 0.15 m:
- Run time 0.19 s [V].
- Harvest 2023-09-27 (step 117), dry yield 7.47 t/ha, fresh 8.30, potential 7.51, irrigation 0 mm [V].
- **Interpretation:** the engine runs end-to-end. The yield is **close to potential**, i.e. almost no water stress under the monsoon rainfall, and **is higher than typical Cambodian farm yields** (commonly reported around 3–4 t/ha; *to be sourced Day 3*, not verified today) because the default crop is an un-calibrated high-input type. It must **not** be shown as a prediction for Cambodian farmers. A Day-4 decision is needed on whether to calibrate to a documented target (and then label as calibrated *to a stated literature range*, not to field data) or present as "potential-yield scenario".
- Irrigation 0 mm with irrigation method 4 means the model never triggered an irrigation event in this weather — this is not yet evidence that ponded irrigation is represented.

## 4. Scientific risks and known limitations

| ID | Risk / limitation | Consequence | Mitigation |
|---|---|---|---|
| **S-1** | **AquaCrop does not penalise waterlogging for paddy rice.** `PaddyRice.CRO` sets "Vol% for Anaerobiotic point = 0" [V], i.e. no aeration stress. | The "excessive water" scenario will **not reduce yield** through the engine. | Do not tune it to make a yield drop. Report engine result honestly: excess water ⇒ more percolation/runoff, lower water productivity, no AquaCrop yield penalty. If we want a flood-damage indicator (submergence of seedlings, ponding deeper than canopy, lodging), implement it as a separate, explicitly non-AquaCrop **risk indicator** with cited thresholds and a UI label, not folded into yield. Decision to be taken Day 6 (ADR). |
| S-2 | AquaCrop-OSPy is v7.1-based; 7.3 changed transpiration ageing, *fcumul*, root-zone extraction. | Numerical differences vs. current FAO. | Day-5 oracle comparison, pre-registered tolerances (§7), differences published. |
| S-3 | Paddy physics in AquaCrop is simplified: bunds + surface storage + percolation through low-Ksat soil; no explicit puddled hardpan layer, no explicit water-depth effect on tillering or temperature buffering. | Ponding dynamics are approximations. | Verify on Day 4 how ponding is output (`surface storage`/bund water). Document. Do not claim paddy-specific physics beyond what the engine does. |
| S-4 | Weather is gridded, not on-farm. POWER rainfall may smooth localised monsoon storms. | Under-/over-estimated rainfall, stress timing errors. | Display data origin; sensitivity scenarios via perturbation clearly marked "modified weather". |
| S-5 | Single-season, single-field, no pests/disease/nutrients/salinity/weeds/lodging. | Yield is water- and temperature-driven potential only. OSPy excludes fertility & salinity [V]. | Shown in UI "not modelled" list. |
| S-6 | Default crop calendar is calendar-days based and transplanted; temperature-driven phenology (GDD file) behaves differently. | Planting-date sensitivity may be off. | Test both `PaddyRice` and `PaddyRiceGDD` on Day 4; choose one with documented reason. |
| S-7 | Drought and flood "scenarios" are **perturbations of real weather** (e.g., rain multiplier, dry spell window), not forecasts. | Could be misread as events that happened. | Perturbation is a first-class field, listed in provenance and in the UI badge "synthetic weather modification". |
| S-8 | Simulation uses one year (2023). A single year is not climatology. | Results are year-specific. | Allow year selection; Day 16 sensitivity across several POWER years. |
| S-9 | Economics is arithmetic on simulated yield × user prices − user costs. | Not a market forecast. | Labeled illustrative; inputs editable; formulas unit-tested. |
| S-10 | Dry-yield vs paddy (rough rice) moisture: AquaCrop's "dry yield" is at 0 % moisture; fresh yield assumes the crop file's dry-matter content (**90 %** in the file [V]). Market paddy is usually quoted at ~14 % moisture. | 5–10 % misstatement in revenue. | Make moisture basis explicit in economics; unit test the conversion. |

## 5. Software and environment risks

| ID | Risk | Status |
|---|---|---|
| **R-LIC-1** | FAO license: non-commercial only, "upon request", no redistribution for commercial/educational purposes [V]. A public portfolio is plausibly "dissemination". | **Unresolved.** FAO code and data are not vendored. Email `copyright@fao.org` before publishing any FAO-derived artefact. |
| R-LIC-2 | OSPy license metadata inconsistent (MIT classifier vs Apache-2.0 LICENSE file in wheel) [V]. | Both are permissive; ship third-party notice; re-check upstream Day 2. |
| **R-ENV-1** | Windows Application Control blocked `pandas 3.1.1` native extension (`pandas_parser`) in a fresh venv [V]; `pandas 2.3.3` loads and OSPy runs [V]. Other freshly installed natives (numpy 2.5.4, matplotlib 3.11.2, esbuild 0.28.2) loaded fine [V]. | Pin `pandas==2.3.3`. Any new native wheel/binary (rollup, Playwright browsers, numba) can be blocked unpredictably; verify each Day 2. |
| R-ENV-2 | Playwright browser download and WebGL in headless Chromium not yet tested. | Day 2 gate. Fallback: Edge channel. |
| R-ENV-3 | No git repo yet; pnpm absent. | Day 2: `git init`, use npm. |
| R-ENG-1 | OSPy stepping API is private; public accessors need `run_model()`. | Use batch-run design (ARCHITECTURE §2). |
| R-ENG-2 | OSPy PaddyRice outputs for *ponding depth* and per-day water fluxes not yet inspected. | Day 4 gate: if daily ponding is unavailable, the water-surface visual is driven by a documented derived quantity or is dropped. |
| R-NET-1 | NASA POWER availability/rate limits/schema change. | Cache + hash raw responses; commit a frozen slice for tests; one opt-in live test. |
| R-FAO-1 | FAO Python port is a mechanical translation of a Pascal program (globals, file-driven, no tests) — usable as an oracle but not as a library. Its source ships `.codexbak`, indicating AI-assisted editing; correctness relative to the Windows GUI should not be assumed. | Oracle = the **standalone/GUI executables** where possible, Python source second. Not yet run (Day 5). |

## 6. Derived quantities (our own, not engine output)
FAO-56 ETo; water-balance residual; ponding and stress day counts; water productivity; stage labels; economics; visual mappings. Each is unit-tested and listed with `derived: true` in the API.

## 7. Validation plan and pre-registered tolerances
Tolerances are fixed **now**, before any comparison, to avoid tuning to pass. If exceeded, the result is reported as a finding, not hidden.
- Reference: FAO AquaCrop 7.3 standalone/GUI run locally with identical weather (ETo+rain+Tmin/Tmax file), soil (`PADDY.SOL`), crop (`PaddyRice.CRO`), management, planting date.
- Provisional acceptance: seasonal dry yield within ±10 %, biomass within ±10 %, final canopy cover trajectory RMSE ≤ 0.05 (fraction), total ET within ±10 %, harvest date within ±3 days. 
- Water balance closure: |Σ inputs − Σ outputs − ΔStorage| ≤ 1 mm per season and ≤ 0.5 mm/day (to be confirmed feasible on Day 4; if OSPy cannot expose the terms, the test is reformulated and the change recorded).
- FAO-56 ETo: |error| ≤ 0.05 mm/day against the paper's worked examples.
These thresholds may only be changed by an ADR entry in `docs/decisions/` that states the reason *before* new results are viewed.

## 8. Required wording (UI/README)
- "Simulated with AquaCrop-OSPy (AquaCrop-compatible, open source). Not the official FAO AquaCrop software."
- "Weather: NASA POWER gridded data (not a farm weather station)."
- "Soil, farm, management and prices are synthetic / illustrative."
- "No measured field observations are used."
- NASA POWER acknowledgement and AquaCrop citation text as required by their documentation (exact wording gathered Day 3).

## 9. Open questions that need a human decision
1. Ask FAO (copyright@fao.org / Maher.Salman@fao.org) for permission to publish validation comparisons or to redistribute anything derived from AquaCrop 7.3? (Contact addresses are in the FAO notice [V].)
2. Calibrate crop to a literature yield target, or present potential-yield scenarios only? (Decide Day 4 after seeing sensitivity.)
3. Is a non-AquaCrop flood-damage indicator wanted (S-1)? (Decide Day 6.)


---

## Day 3 update (2026-11-08) - weather, ETo and site

Appended, not rewritten. Details: `docs/SCIENTIFIC_METHOD.md`, `docs/DATA_DICTIONARY.md`, `docs/VALIDATION_REPORT.md`.

### Correction of a Day 1 statement (S-site)
Section 2 above says the farm location (11.48 N, 105.99 E) is "a Mekong-floodplain point in south-east Cambodia" and the Day 1 log says "Prey Veng / Kampong Cham area". **That was wrong.**
Point-in-polygon against 25 Cambodian province polygons found the point inside none of them (nearest: Svay Rieng, 9.9 km away), i.e. it lies in Vietnam.
Evidence: `docs/evidence/day03/location_verification_ORIGINAL_coordinate_FAILED.json`. The Day 1 smoke test and the 2023 sample file therefore describe a
location outside Cambodia; they remain valid as a toolchain test only.

### New study site (candidate, needs user confirmation)
11.55 N, 105.47 E - Prey Veng province, Svay Antor district, Angkor Tret commune (22.6 km inside the province boundary). It was selected by the assistant as an interior point of a
rice-growing province after the Day 1 point failed; it is **not** a surveyed farm. Elevation 9.93 m (Copernicus DEM GLO-30 surface model, point pixel). Tag: [S] synthetic site.
Boundary data are from Open Development Cambodia (OCHA/HDX, MLMUPC 2008, updated 2014, CC BY); the MEF portal offers CSV lists only (no polygons) - a deviation from the task text.

### Weather inputs
| Item | Tag | Statement |
|---|---|---|
| NASA POWER AG daily, LST, 2019-2023, 7 parameters | [V] real, gridded | 1,826 days, 0 fill values, 0 hard QA errors; meteorology 0.5 x 0.625 deg, radiation 1 x 1 deg; **not farm measurements** |
| 2020-06-14/15 rainfall 286 and 391 mm/day | [A] unverified | kept and flagged; 2020 total 2,533 mm (1,856 mm without them) |
| FAO-56 PM ETo | [V] code validated against FAO-56 worked examples (tolerance 0.05 mm/day) | not compared with measured ETo |
| Humidity method | [L] | `T2MDEW` is a daily mean, not FAO's early-morning dew point; primary is 3.5-4.4 % above the Eq. 19 variant per year |
| WS2M | [A] | already 2 m; derivation not found in the POWER pages read |

New limitations: S-11 gridded precipitation may smooth or exaggerate storms (the 677 mm two-day event); S-12 wind and humidity at 0.5 x 0.625 deg; S-13 radiation grid is coarser than the meteorology grid.

### Status of earlier open items
* "Farm point's province/elevation not verified" -> **done, and it failed**; replaced by the candidate site above.
* "NASA POWER resolution/acknowledgement text not read" -> **read** (DATA_DICTIONARY section 2, 5).
* "FAO oracle not run", "7.3 release-note text", "ponding output", "Cambodian yield statistics", OSPy license discrepancy -> **unchanged** (still open).


---

## Day 4 update (2026-11-08) - crop engine

Appended, not rewritten. Details: `docs/SCIENTIFIC_METHOD.md` (Day 4), `docs/decisions/ADR-001-crop-variant.md`, `docs/decisions/ADR-002-calibration-status.md`.

### Calibration status: **PROVISIONAL** (ADR-002)
No parameter is calibrated and no field observation exists. The configuration is the unmodified AquaCrop-OSPy `PaddyRice` default (origin: FAO file for Los Banos, Philippines) on the generic `Paddy` soil.
Baseline dry yield 7.3 t/ha is about **twice** the Cambodian national paddy average (3.3-3.5 t/ha, USDA IPAD, secondary source): it is a potential-level yield. Results may be used to demonstrate the
connected twin and **relative** scenario behaviour, labelled "uncalibrated"; never as local validation or as a yield forecast.

### Classification of every input
| Class | Items |
|---|---|
| Source-model defaults (uncalibrated) | all crop and soil parameters, compartments, CO2 series, engine physics |
| Cambodia-specific | verified location, NASA POWER weather (gridded, not farm measurements), DEM elevation for ETo |
| Calibrated | none |
| Synthetic assumptions | baseline year 2021, planting 15 June, bunds 150 mm, initial ponding 40 mm, saturated start, rainfed, scenario definitions |
| Measured observations | none |

### New and changed assumptions / limitations
| ID | Statement | Tag |
|---|---|---|
| E-1 | **Correction:** the Day 1 smoke test (7.47 t/ha) initialised only soil layer 1 (`InitialWaterContent(value=['SAT'])`); layer 2 started at 0 m3/m3. It was never a baseline and is superseded. The 7.47 figure must not be quoted. | [V] |
| E-2 | The engine resets soil water at the planting day; simulations therefore start on the planting day. Land preparation / fallow is not simulated. | [V][L] |
| E-3 | Weather enters the engine **by column position**; a mistake in Tmin/Tmax order is invisible in tropical yields. Guarded in code and by tests. | [V] |
| E-4 | Waterlogging has no yield effect in this engine (`Aer = -1e10`, `LagAer = 1e10`); EXCESS WATER shows +0.9 % yield and is reported through separate surplus indicators. Real flood damage is not modelled. (Refines S-1.) | [V][L] |
| E-5 | Yield is **not** monotone in water supply: a mild deficit raises the harvest index by up to 1.5 % (documented AquaCrop mechanism); severe deficit lowers it. Biomass and transpiration are monotone. SCI-5 was revised accordingly. | [V] |
| E-6 | Ponded depth (`surface_storage`) is a field-average, end-of-day depth, bounded by the synthetic bund height; it exists only with bunds; no operator drainage control. | [V][S] |
| E-7 | Modelled soil depth is 1.2 m (12 x 0.1 m); deep percolation of a saturated profile is limited to 2 mm/day (clay Ksat). | [V] |
| E-8 | Yield depends by about 5 % on the assumed initial ponding (0 vs 40 mm) because canopy-expansion water stress starts at the first drying (crop file `p_up = 0`); bund height changes runoff almost 1:1 but not yield. | [V][S] |
| E-9 | Thermal-time crop ends the season on the day nearest to 1900 growing degree days; season length 98-100 days vs a fixed 104 for the calendar crop. Neither is verified against Cambodian phenology. | [V][L] |
| E-10 | Reference cross-check: with bunds 0.20 m and field-capacity start, OSPy reproduces runoff of the bundled Windows AquaCrop 6.1 paddy output (max 2.2 mm difference over 11 seasons) and drainage (max 24 mm), but yield differs by 2.9 % on average (max 8.8 %); the criterion declared in advance (2 % / 5 %) is **not met**. The configuration was found by searching on season 1. | [V] |
| E-11 | CO2 is the engine's default series, interpolated to the planting year; identical in all comparisons. | [V] |
| E-12 | Irrigation efficiency below 100 % loses water outside the model (not tracked); irrigation outside the growing season is ignored by the engine. | [V] |

### Licensing status (unchanged and unresolved)
AquaCrop-OSPy 3.1.0: wheel metadata says MIT, the wheel's LICENSE file is Apache-2.0. Used as an unmodified pip dependency; **no AquaCrop-OSPy source is copied or redistributed**. The bundled
Windows AquaCrop 6.1 reference output and climate file are read from the installed package at test time and are not copied; only derived comparison numbers appear in docs/evidence. FAO AquaCrop
7.3 was not used on Day 4 (oracle comparison is Day 5; nothing from `reference/` is committed).

## Day 9 update (2026-11-09) - irrigation decisions (gate G8)

| Id | Assumption / rule | Type | Where |
|---|---|---|---|
| D9-1 | Supported strategies = engine methods that apply water to the field and that `OspyAdapter` exposes: rainfed (0), threshold (1), schedule (3). Net (4) and constant depth (5) excluded; fixed interval (2) not exposed (covered by interval schedules) | design decision from source inspection | `docs/decision/irrigation_capabilities.md` |
| D9-2 | Decision variable = seasonal GROSS irrigation (sum of `IrrDay`); the budget and the engine caps count gross | definition | `docs/irrigation/OPTIMIZATION_METHOD.md` |
| D9-3 | Y_baseline = full-irrigation reference (SMT 100 % in all 4 stages, 25 mm per event, no cap) under the same weather | definition (engine defaults, not tuned) | idem |
| D9-4 | I_budget is passed to generated candidates as the engine seasonal cap (water availability); the visitor's strategy keeps its own cap and is checked afterwards | design decision: the budget becomes part of the strategy | idem |
| D9-5 | Irrigation compared at 1e-6 mm resolution (engine floating-point noise at the cap) | numerical rule | `decision/optimizer.py` |
| D9-6 | Default search grid: thresholds 10-100 % step 10 x {15, 25} mm; schedules every {5, 7, 10, 14} days on days 15-95 x {10, 15, 20, 25} mm; at most 100 candidates | bounded grid, not a claim of completeness | idem |
| D9-7 | Water cost 0.40 USD per mm per ha (= 0.04 USD/m3) | **ILLUSTRATIVE PLACEHOLDER**, not market data; editable | `scenarios/economics.py` |
| D9-8 | Initial conditions of every candidate = the context's (default: both layers saturated, 40 mm ponding, the Day 4 synthetic baseline) | synthetic assumption (unchanged) | Day 4 |
| D9-9 | Challenge configurations (A: DROUGHT, 95 %, 500 mm; B: DROUGHT, 95 %, 100 mm; C: DROUGHT, 85 %, 300 mm) | experiment settings, not advice | `decision/capabilities.py` |

Unchanged, and decisive for every Day 9 number: PROVISIONAL calibration status (ADR-002), potential-level yields, no waterlogging response, no ponding-depth irrigation rule.

## Day 10 update (2026-11-09) - calibration foundation (gate G9)

| Id | Assumption / rule | Type | Where |
|---|---|---|---|
| D10-1 | Calibration status stays **PROVISIONAL - NOT LOCALLY CALIBRATED**; no crop parameter was changed; the baseline result hash is unchanged (`034c84e0...`) | status | ADR-002 |
| D10-2 | Official statistics are Level 1 (national) / Level 2 (provincial) evidence: plausibility screening only, never calibration | protocol rule | `docs/calibration/CALIBRATION_PROTOCOL.md` |
| D10-3 | Moisture of official paddy yields is UNKNOWN; screening uses an ASSUMED 12-14 % range (FAO cereal convention), never a point conversion | screening assumption | `comparability.py` |
| D10-4 | The model's DryYield is dry matter (0 %); FreshYield is 10 % moisture (engine formula with YldWC = 90) | source fact | engine source |
| D10-5 | The model is assumed to simulate rough (husked) paddy grain; not stated by the package | unverified assumption (G-6) | `DATA_GAP_REGISTER.md` |
| D10-6 | Sensitivity ranges: WP 15-20 g/m2 (literature); all others exploratory windows (+/-10-20 %, phenology-consistent) | exploratory | `sensitivity.py` |
| D10-7 | The earlier statement "potential-level yields, about twice the national mean" is refined by Level 1 data: about 2.5-2.7x the national and 2.1-2.3x the Prey Veng non-aromatic averages (paddy at an assumed 12-14 % moisture). The wording inside API provenance was left unchanged so that recorded result hashes stay valid. | refinement | `DATA_COMPARABILITY.md` |
| D10-8 | Field observations must carry harvest moisture; pseudonymous ids only; coordinates protected | data rule | `observations.py` |
