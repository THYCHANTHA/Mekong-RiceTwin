# SCIENTIFIC_METHOD - weather processing and FAO-56 ETo (Day 3)

Status: implemented and tested on 2026-11-08. Code: `backend/src/ricetwin/weather/`, `backend/src/ricetwin/eto/fao56.py`.
This document covers weather and reference evapotranspiration only. No crop model is involved yet.

## 1. Data flow

```
NASA POWER Daily API (AG community, time-standard=LST)
   -> PowerClient (validated request, retry/backoff, Retry-After)
   -> RawCache  (bytes stored unchanged, SHA-256 verified on every read, never overwritten)
   -> parse_power_json (strict structure, units, fill value, time standard, duplicate/invalid date keys)
   -> assess() quality report (hard errors vs warnings; nothing is filled, interpolated or dropped)
   -> build_daily_table(): FAO-56 Penman-Monteith ETo (+ two sensitivity variants)
   -> frozen dataset (data/weather/<site>/ + MANIFEST.sha256) used by every automated test
```

## 2. Time convention (decision D3-1)

Every request sends `time-standard=LST` explicitly. The response header must report `LST` or the client raises
(`time standard mismatch ... never silently switch`). POWER documents LST as "a 15 degrees swath that represents solar noon at the middle
longitude of the swath" and says it defaults to LST for hourly and daily levels (POWER FAQ "Other": Time Information). Meteorological
hourly values are converted from UTC to local solar time before daily statistics are formed (POWER methodology, Data Sources: Meteorological).
The setting is part of the cache key, so an LST and a UTC request can never share a cache entry.

## 3. FAO-56 ETo implementation

Reference: Allen et al. (1998), FAO Irrigation and Drainage Paper 56, chapters 2-4. Equation numbers are FAO's. Units: degC, kPa,
MJ m-2 day-1, m s-1, mm day-1. **No intermediate rounding.** Every function validates its input and raises `EToInputError`.

| Quantity | FAO-56 | Implementation notes |
|---|---|---|
| Saturation vapour pressure `e0(T)` | Eq. 11 | `0.6108 exp(17.27T/(T+237.3))` |
| Mean saturation vapour pressure `es` | Eq. 12 | mean of `e0(Tmax)` and `e0(Tmin)`, **not** `e0(Tmean)` (FAO-56 Example 3 shows the difference) |
| Slope `Delta` | Eq. 13 | at `Tmean = (Tmax+Tmin)/2` (FAO-56 Ch.3: the 24 h definition) |
| Actual vapour pressure | Eq. 14 / 17 / 19 / given | exactly one source must be supplied; see 3.1 |
| Vapour pressure deficit | `es - ea` | `ea > es` is an **error**, never silently clamped |
| Atmospheric pressure `P` | Eq. 7 | from the DEM elevation of the site |
| Psychrometric constant | Eq. 8 | `0.665e-3 P` |
| Inverse relative distance, declination, sunset hour angle | Eq. 23, 24, 25 | arccos argument limited to [-1, 1] for polar day/night only |
| Daylight hours `N` | Eq. 34 | `24 ws / pi` |
| Extraterrestrial radiation `Ra` | Eq. 21 | `Gsc = 0.0820`; tested against independent numerical integration |
| Clear-sky radiation `Rso` | Eq. 37 | `(0.75 + 2e-5 z) Ra` (no calibrated `as, bs` available) |
| Net shortwave `Rns` | Eq. 38 | albedo 0.23 (reference grass) |
| Net longwave `Rnl` | Eq. 39 | `sigma = 4.903e-9`, `T[K] = T + 273.16`; `Rs/Rso` limited to <= 1.0 |
| Net radiation | Eq. 40 | `Rns - Rnl` |
| Soil heat flux | Eq. 42 | `G = 0` for daily steps (a value can be passed, e.g. Example 17 uses Eq. 44) |
| ETo | Eq. 6 | `[0.408 D (Rn-G) + gamma 900/(T+273) u2 (es-ea)] / [D + gamma (1+0.34 u2)]` |

### 3.1 Actual vapour pressure (decision D3-2)
Primary method: **FAO-56 Eq. 14 with POWER `T2MDEW`**, because a daily dew-point is available in the AG daily dictionary
(checked: `T2MDEW`, "Dew/Frost Point at 2 Meters", C). No RHmax/RHmin are ever fabricated; POWER provides only a daily mean RH (`RH2M`).
Known deviation: FAO-56 says that "it is standard practice in 24-hour calculations of ETo to use Tdew measured or calculated during early
morning". POWER's `T2MDEW` is a daily value (POWER averages hourly values to daily), which is not the morning value. The effect is
quantified rather than hidden - two sensitivity series are stored in the dataset:

* `eto_rhmean_eq19_mm_day`: Eq. 19, `ea = es RHmean/100` with `RH2M` (FAO-56 calls this the least desirable option).
* `eto_tdew_eq48_mm_day`: Eq. 48, `Tdew ~ Tmin` (FAO-56 notes a 2-3 degC reduction is needed in arid climates).

Over the frozen five years the primary series is higher than Eq. 19 by +0.178 mm/day (+3.9 %) and higher than Eq. 48 by +0.153 mm/day
(+3.3 %, but +0.39 mm/day in the dry season Dec-Mar, where Tmin is not a good dew-point proxy). See `VALIDATION_REPORT.md` section 4.

### 3.2 Wind (decision D3-3)
`WS2M` is a **2 m wind speed** already ("Wind Speed at 2 Meters", m/s). It is used as delivered. `wind_speed_2m_from_height` (Eq. 47)
exists only for winds measured at another height (it is used in the FAO Example 18 test) and is never applied to POWER data. A test proves the
equality `u2_used == WS2M`, and a mutation test (double conversion) fails the suite.
Floor: FAO-56 Ch.3 states "wind speed at 2 m, u2, should be limited to about u2 >= 0.5 m/s when used in the ETo equation". The floor is applied
and **flagged per day** (`u2_floor_applied`). In the frozen data it never triggers (minimum WS2M = 0.51 m/s).
How POWER derives `WS2M` is not described on the POWER pages that were read (open item).

### 3.3 Radiation (decision D3-4)
`ALLSKY_SFC_SW_DWN` (all-sky surface shortwave downward irradiance on a horizontal plane, MJ m-2 day-1) is used as `Rs`. No sunshine hours are
supplied and none are invented. `Rs > Ra` is rejected (physically impossible). `Rs/Rso` is limited to **<= 1.0 only** - FAO-56 states an upper
limit, not a lower one - and every limited day is flagged (`rs_rso_limited_to_1`; zero days in the frozen data, max ratio 0.94).
Zero `Rs` (with `Rso > 0`) follows the formula unchanged; `Rso = 0` (polar night) raises a descriptive error.

### 3.4 Site inputs (decision D3-5)
Latitude and elevation come from the verified site (section 6), not from POWER. POWER returns a MERRA-2 grid-cell elevation (15.06 m) with
every response; it is stored as metadata and **not** used. Elevation used for pressure and `Rso`: 9.926 m (Copernicus DEM GLO-30, point pixel).

## 4. Quality assurance (decision D3-6)

`assess()` returns a report with counts, dates (first 25 per issue; full count kept) and reasons. Hard errors stop any operation that needs the data
(`require_usable`, `build_daily_table`). Nothing is replaced, interpolated or dropped.

**Hard errors:** documented fill value `-999` (and the header `fill_value`); null / NaN / infinite; duplicate JSON keys; unparseable date keys;
duplicate dates; dates not ascending; missing expected dates (calendar generated from the requested range, so leap days are expected);
dates outside the range; date keys that differ between parameters; unit mismatch; time-standard mismatch; precipitation < 0 or > 2000 mm/day;
`ALLSKY_SFC_SW_DWN` < 0 or > Ra; `WS2M` < 0 or > 100 m/s; RH outside 0-100 %; any temperature outside -90..60 degC; `T2M_MAX < T2M_MIN`;
dew point > `T2M_MAX`.
**Warnings (review triggers, not limits):** rain > 200 mm/day; wind > 25 m/s; day-to-day change of Tmax/Tmin/Tdew > 8 degC; five or more identical
consecutive values (not applied to precipitation); `Tmax == Tmin`; dew point > Tmean + 1 degC; `Rs > 0.75 Ra`.
The bounds are absolute physical records (e.g. -89.2 and 56.7 degC; 1825 mm/24 h), not agronomic limits. Rain review trigger was lowered
from 300 to 200 mm/day after the first real-data look so that both 2020-06-14 (286 mm) and 2020-06-15 (391 mm) are flagged; this changes what is
*reported*, never the data.

## 5. Cache and reproducibility

* Key = SHA-256 of the canonical request (endpoint + sorted query incl. community, time standard, coordinates, dates, sorted parameters).
* `response.raw` = exact bytes received; `meta.json` = request, URL, status, content type, retrieval time (UTC), attempts, SHA-256, size.
* Reads re-hash and compare; mismatch -> `CacheIntegrityError` (never served, never silently re-downloaded). Writes of different bytes under an
  existing key -> `CacheConflictError`. Same bytes -> idempotent.
* Retry: transient = transport errors/timeouts, HTTP 429, 5xx -> exponential backoff `min(60, 2^n)` with equal jitter, `Retry-After` honoured
  (seconds or HTTP-date; refused if longer than 300 s). Permanent 4xx (400, 401, 403, 404, 422, ...) are **not** retried. A 200 with invalid JSON
  or structure is rejected, not retried, not cached.
* The test suite blocks all network sockets (`tests/conftest.py`). The only network test is marked `live` and is deselected by default.

## 6. Site verification (Task 2)

| Item | Result |
|---|---|
| Day 1 sample point 11.48 N, 105.99 E | **FAILED**: inside no Cambodian province polygon; 9.9 km outside Svay Rieng (i.e. in Vietnam). My Day 1 label "south-east Cambodia" was wrong. Evidence kept. |
| Method | WGS84 point-in-polygon (`ricetwin.geo.pip`, boundary-aware even-odd ray casting; 7 unit tests; known town coordinates for Prey Veng, Svay Rieng, Kampong Cham, Takeo resolve to the right provinces) |
| Boundary dataset | Open Development Cambodia GeoServer layers `ODCambodia:basemap_{province,district,commune}` (25 provinces / 197 districts / 1,633 communes), requested as EPSG:4326; origin OCHA/HDX <- Dept. of Geography, MLMUPC (2008, unofficially updated 2014); CC BY. SHA-256 and sizes in `location_verification.json` |
| MEF portal | **Deviation from the task:** `data.mef.gov.kh` offers the 2025 province/district/commune/village **lists as CSV** (names/codes), no polygon layer was found, so it cannot do a point-in-polygon test |
| Candidate site (selected by the assistant, awaiting your confirmation) | **11.55 N, 105.47 E**: Prey Veng province, Svay Antor district, Angkor Tret commune; 22.6 km inside the province boundary, 1.8 km inside the commune boundary |
| Elevation | Copernicus DEM GLO-30 (a surface model), tile `Copernicus_DSM_COG_10_N11_00_E105_00_DEM`; point pixel (row 1620, col 1692) = **9.926 m**; 3x3 window (~91 m) mean 9.74 m; 11x11 (~335 m) median 9.88 m; 33x33 (~1 km) median 9.89 m, range 9.28-14.63 m; ~30.3 m x 30.9 m pixels; horizontal WGS84; vertical EGM2008 (EPSG:3855) **per Copernicus Data Space / Earth Engine documentation** (the file carries no vertical CRS and the product handbook body text was not read) |

## 7. Limitations (stated, not hidden)

* POWER values are gridded: MERRA-2 meteorology on 0.5 x 0.625 degrees, solar on 1 x 1 degree (POWER methodology pages). They are not
  on-farm measurements, and they are not the same grid for all parameters.
* The 2020-06-14/15 rainfall (286 and 391 mm/day) inflates 2020 to 2,533 mm. It is unverified; it is kept and flagged.
* ETo is a reference-crop quantity, not crop ET.
* `T2MDEW` is a daily value (see 3.1); `WS2M` derivation is undocumented in the pages read.
* SYN1deg/SRB source change on 2001-01-01 is outside the 2019-2023 window (POWER warns about a step discontinuity there).

## 8. Citations

* Allen, R.G., Pereira, L.S., Raes, D., Smith, M. (1998). *Crop evapotranspiration - Guidelines for computing crop water requirements.* FAO Irrigation and Drainage Paper 56. https://www.fao.org/4/x0490e/x0490e00.htm
* NASA POWER: see `DATA_DICTIONARY.md` section 5 for the reference text.


---

# Day 4 - the crop-water engine: AquaCrop-OSPy 3.1.0 as inspected

Everything in this section was read from the **installed** `aquacrop==3.1.0` source (`backend/.venv/Lib/site-packages/aquacrop/`) and then confirmed by
running it. Nothing is redistributed. Implementation: `backend/src/ricetwin/crop_engine/`. Naming rule: this is *AquaCrop-OSPy, an independent open-source
reimplementation (README: mirrors FAO AquaCrop v7.1 except salinity, fertility stress, weeds, perennial herbaceous crops)*, **not** FAO AquaCrop 7.3.

## 1. How the engine runs

* Public entry: `AquaCropModel(sim_start 'YYYY/MM/DD', sim_end, weather_df, soil, crop, initial_water_content, irrigation_management, field_management,
  fallow_field_management, groundwater, co2_concentration, off_season)`; `run_model(till_termination=True)` executes the whole simulation. The getters
  `get_simulation_results / get_water_flux / get_water_storage / get_crop_growth` raise `ValueError` before `run_model()` - the adapter calls them only afterwards
  (test: call order recorded).
* Daily order of processes (`timestep/run_single_timestep.py`): root development -> pre-irrigation -> **drainage** (deep percolation) -> optional
  **tile drainage** -> rainfall partition (runoff) -> **irrigation** -> **infiltration / ponding** -> capillary rise -> germination -> growth stage -> canopy cover ->
  **soil evaporation** (ponded water first) -> **transpiration** (ponded water first) -> groundwater inflow -> harvest-index reference -> biomass -> harvest index ->
  yield -> root-zone water. Outputs are written once per day at the end.
* The run **terminates at harvest** of the last season; the output arrays are allocated for the whole window, so the rows after harvest are all-zero rows
  (including `time_step_counter = 0`). The adapter cuts at `Harvest Date (Step) + 1` and verifies the remainder is exactly zero.
* `Harvest Date (YYYY/MM/DD)` in the final statistics is the **end of the last simulated day** (= last simulated date + 1 day).
* One season is created **per planting-date year inside the window**; the adapter requires the window to end before the next planting anniversary.

## 2. Input contract (verified traps, each demonstrated by a test)

| Fact | Evidence | Consequence in the adapter |
|---|---|---|
| The weather array is `weather_df.values`: columns are read **by position** `[MinTemp, MaxTemp, Precipitation, ReferenceET, Date]` (`core.py`, `run_single_timestep.py`) | swapping rain and ET0 changes the yield (or gives NaN); swapping MinTemp/MaxTemp changed nothing in four tropical windows (symmetric GDD method, no heat-stress threshold crossed) - so this mistake would be **invisible** in results | the adapter builds the DataFrame in that exact order and records `weather_column_order`; a mutation test (rain/ET0 swapped) fails the suite |
| `InitialWaterContent(value=['SAT'])` initialises only **layer 1**; other layers start at **0 m3/m3** (`read_model_initial_conditions.py`) | raw run: layer-2 compartments are far below wilting point after day 1. **The Day 1 smoke test had this flaw** | `initial_water.per_layer` needs exactly one entry per layer; otherwise a validation error |
| On the planting day the engine **resets** soil water to the initial state and surface storage to `bund_water` (`reset_initial_conditions.py`) | raw run starting 14 days earlier: soil water jumps by about -27 mm on the planting day without any flux | `simulation_start` must equal the planting date |
| `prepare_weather` clips ET0 at 0.1 mm/day | `utils/prepare_weather.py` | the adapter refuses ET0 < 0.1 instead of clipping silently |
| Irrigation is applied only in the growing season, is **gross**, is capped per day (`MaxIrr`, default 25 mm) and per season; only `AppEff` % reaches infiltration | `irrigation.py`, `infiltration.py` | validation refuses schedule/constant depths above `MaxIrr` (the engine would silently cap); the lost fraction is not an input to the balance |
| Method `net` adds water directly to the soil after transpiration (efficiency not applied) | `transpiration.py` | accounted separately |
| Bunds: `z_bund` (m) is converted to mm; bunds smaller than 0.001 mm are ignored | `fieldManagement.py`, `rainfall_partition.py` | project rule: bund height >= 1 mm or `bunds=false` |
| CO2 comes from a table that the engine **linearly interpolates** to the simulation year | `compute_variables.py` | the resolved config reports the interpolated ppm |
| Soil `Paddy` preset = FAO `PADDY.SOL` values (layer 1: 0.5 m, WP .32 FC .50 SAT .54, Ksat 15 mm/d; layer 2: WP .39 FC .54 SAT .55, Ksat 2 mm/d; CN 77, REW 10) but the engine models only the **12 x 0.1 m = 1.2 m** compartments by default | `soil.py` | reported in `resolved.soil.modelled_depth_m` |

## 3. Output fields (names, units, meaning)

See `docs/DATA_DICTIONARY.md` section "Engine daily output". Key interpretations confirmed in code: `biomass` is in g m-2 (yield t ha-1 = biomass/100 x HI);
`Wr` is root-zone water in mm; `IrrDay` is the gross irrigation of the day (net amount for method 4); `Tr` **includes transpiration taken from ponded water**;
`z_gw` is NaN without a water table and is not exposed; `CR` and `GwIn` are zero without a water table.

## 4. Surface storage = ponded water (decision D4-1)

**Verdict: suitable as the model's field-average ponded depth, with stated caveats; it is exposed as `daily.water.ponded_water_mm`.**
* Meaning: depth (mm) of free water above the soil retained between bunds, **end of day**, after infiltration, evaporation and transpiration.
* Range and sign: `0 <= value <= bund height`; never negative (checked on every day of every run). Zero is meaningful: no standing water (the soil may still be wet).
* It exists only with bunds (`FieldMngt.bunds` and height > 0). Without bunds the engine keeps no surface storage (always 0) and excess rain leaves as runoff.
* Mechanics (`infiltration.py`): available water = infiltrating water + previous storage. At most `Ksat` of the top layer (15 mm/day) is offered to the soil per day; the
  rest ponds. If lower layers back up (saturated clay, Ksat 2 mm/day) further water also ponds. Above the bund height the excess leaves as **runoff** (overtopping).
* Removal: infiltration, soil evaporation (ponded water is evaporated first), transpiration (drawn from ponded water first, and then counted in `Tr`).
  `TileDrain` does **not** touch it (operates on soil compartments only).
* Verified identity (no rain, saturated profile, pond > 20 mm): daily fall of the pond = `Es + Tr + DeepPerc`, with `DeepPerc = 2.0 mm/day` = Ksat of the clay layer.
  So the **effective** drainage of a puddled saturated field is set by the lower layer, not by the 15 mm/day of the top layer.
* Initial value = `bund_water` (limited to the bund height).
* Caveats: field-average (not spatial); depends on the synthetic bund height; no operator drainage/irrigation control other than the configured methods; not measured.
  The visual layer may use it with the label "model-derived ponded depth".

## 5. Water balance (decision D4-2)

`dS = P + Irr_to_field + CR + GwIn - Runoff - DeepPerc - TileDrain - Es - Tr`, with `S` = soil water (sum of theta x thickness x 1000) + ponded water, end-of-day values;
`Irr_to_field = IrrDay x AppEff/100` (for method 4: `IrrDay`). **Infiltration is an internal transfer between ponding and soil and is not a term** (adding it breaks closure: by 6 mm on the hand-computed example and by more than 1 mm on real runs - tested). Day 0 uses the initial storage computed from the selected initial water content and ponding.
Result (20 configurations, 2,076 simulated days, independently coded from the raw engine DataFrames): **max |daily residual| = 2.9e-13 mm**, tolerance 1e-9 mm (float64
arithmetic; not tuned). Terms the engine does not output: none known; `CR` and `GwIn` are zero by construction. See `VALIDATION_REPORT.md`.

## 6. TileDrain in aquacrop 3.1.0 (decision D4-3)

Optional `Soil(tile_drainage=True, drain_depth, drain_target, drain_coeff)`; **off by default**. For every compartment whose mid-point is at or below `drain_depth` (m): if
`theta > target` (default: field capacity) it removes `drain_coeff x (theta - target)` (m3/m3), contributing `x dz x 1000` mm to the output `TileDrain` (lateral outflow, mm). It runs
after normal drainage and before rainfall partition; it ignores ponded water; enabling it without a depth raises a `TypeError` inside the engine (the adapter validates first).
Hand-computed test of the function: 0.46 vs 0.40, coeff 0.5 -> -0.03 m3/m3 -> 7.5 mm for a 0.25 m compartment.

## 7. Crop calendars: PaddyRice vs PaddyRiceGDD

| | PaddyRice (`CalendarType 1`) | PaddyRiceGDD (`CalendarType 2`) |
|---|---|---|
| Stage lengths | days: emergence/recovery 3, max rooting 21, senescence 73, maturity 104, HI build start 65, flowering 19, yield formation 36 | growing degree days: 50, 370, 1300, **1900**, 1150, 350, 680 |
| Canopy coefficients | CGC 0.12257 d-1, CDC 0.0933 d-1 | CGC 0.007004 GDD-1, CDC 0.005003 GDD-1 |
| Season end | exactly day 104 | the day whose cumulative GDD is nearest to 1900 (within half a day of thermal time); the engine converts the thermal target to days with the planting-time weather (`MaturityCD`) |
| Season length, 2019/2021/2022/2023 | 104 / 104 / 104 / 104 | 100 / 100 / 100 / 98 |
| Identical | CCx 0.95, WP 19 g m-2, HI0 0.43, Zmin/Zmax 0.3/0.5 m, 10^6 plants ha-1, Tbase 8 / Tupp 30 degC, Aer -1e10, LagAer 1e10 | same |

GDD method 3 (`growing_degree_day.py`): `tmax` is limited to [Tbase, Tupp], `tmin` only above Tupp, `Tmean = (tmax + tmin)/2` limited below by Tbase.
Neither crop is a Cambodian cultivar. The calendar crop's FAO origin file is headed "Default Paddy Rice, Calendar (LosBanos, 15Jan04)" (Philippines); the header of the thermal-time file was not read. No observed Cambodian phenology exists, so neither can be verified.

## 8. Derived milestones (not engine fields)

First green canopy = first day CC > 0; max root depth = first day the final maximum is reached; peak canopy = first day of maximum CC; senescence start = first day after the peak with
CC < peak - 0.001; harvest-index build start = first day HI > 0; maturity = last simulated day (days after planting).

## 9. Scenarios (fixed before any scenario run)

NORMAL = real 2021 weather, rainfed, bunds 150 mm, 40 mm initial ponding, saturated soil. DROUGHT = rainfall x 0 on days after planting 30-75 (14 July - 28 August, 46 days). EXCESS WATER =
rainfall x 2 on every simulated day. Crop parameters are never modified; weather changes are recorded in the request (`weather.modifications`) and in a `WEATHER_MODIFIED` warning.
Excess water is also reported through separate indicators (ponding days, days at bund capacity, overtopping runoff, share of rain lost) because the engine has no waterlogging yield response
(`Aer = -1e10`, `LagAer = 1e10`, the numerical encoding of the FAO file's "anaerobiotic point = 0").

## 10. A correction to a Day 1 requirement (SCI-5)

SCI-5 said "less water never yields more". That is **not true of AquaCrop**: its harvest-index adjustment lets a *mild* deficit raise HI by up to 1.5 % in our tests (ratio 1.0152 at x0.25) (x0.5 rain: same biomass, HI 0.4328 vs 0.4300,
yield +0.66 %), while a severe deficit lowers it (x0: -24 %). Biomass and transpiration *are* monotone in water supply (relative tolerance 1e-6) and are the tested invariants.


---

## Day 8 - Scenario comparison (gate G7)

Detailed: `docs/scenarios/SCENARIO_METHODOLOGY.md`, `METRIC_DEFINITIONS.md`, `ECONOMIC_ASSUMPTIONS.md`.

1. **Scenarios as controlled perturbations.** DROUGHT (rain x 0 on days after planting 30 to 75 inclusive) and EXCESS WATER (rain x 2 on every day) transform only the rainfall column of the frozen 2021 weather; every other input is identical and verified. They are synthetic stress tests, not forecasts. The definitions are the Day 4 constants, fixed before any scenario was run.
2. **Independent verification of the transformation.** The weather the engine receives is re-derived from the original series and the definition by a separate implementation, and the SHA-256 hashes must match.
3. **Metrics from the daily arrays**, with explicit harvest-day handling, ET = Tr + Es, ET water productivity in kg/m3 (1 mm = 10 m3/ha), irrigation productivity defined only when irrigation > 0, and percentage differences only where the NORMAL value is a valid non-zero denominator. Every metric is recomputed independently in the tests.
4. **Time series joined on calendar date** (never by array position); missing records are null, never zero; cumulative water use are running sums.
5. **Findings (model behaviour, PROVISIONAL):** DROUGHT lowers dry yield by 52.3 % (3.493 vs 7.323 t/ha); EXCESS WATER changes it by +0.9 % because the engine has no validated waterlogging response, so surplus water shows up only as runoff (1,070 vs 188 mm), percolation and ponding. These reproduce the Day 4 results exactly (same hashes).
6. **Limits unchanged:** potential-level uncalibrated yields, one field-average result, OSPy mirrors FAO 7.1 (cross-check with 7.3 blocked), no flood damage simulated or claimed.

## Day 9 - Irrigation strategies and constrained search (gate G8)

1. **Engine facts used** (source-verified, `docs/decision/irrigation_capabilities.md`): threshold irrigation triggers on root-zone depletion `Dr/TAW > 1 - SMT/100` and refills
   to field capacity (x `(200 - AppEff)/100`, capped by `MaxIrr`); the seasonal cap truncates the day that would exceed it; scheduled depths are applied only in the growing
   season; irrigation x `AppEff/100` enters infiltration and, in a bunded field, the excess above `Ksat` is ponded up to the bund height.
2. **Experiment design.** Weather = the Day 8 definitions (only rainfall differs between NORMAL / DROUGHT / EXCESS WATER); within a search ONLY the irrigation differs
   between candidates (checked after each run). The baseline and the NORMAL reference use the same crop, planting, soil and initial conditions.
3. **Objective, feasibility, selection, Pareto:** `docs/irrigation/OPTIMIZATION_METHOD.md`, `docs/irrigation/PARETO_ANALYSIS.md`. Exhaustive evaluation of a bounded grid;
   no stochastic element; deterministic report hash (timings excluded).
4. **Independent checks.** Candidate results reproduced by adapter runs built without the decision service (identical hashes); budget accounting from the daily arrays
   against the engine season total and the cap; selection against a brute-force rule; the frontier against brute-force dominance; economics against the shared calculator.
5. **Interpretation limits.** Differences between strategies are model differences under a provisional, uncalibrated model. The model cannot represent ponding targets or
   waterlogging damage, so strategies that keep the field flooded cannot be distinguished from those that only refill the root zone, and more water can never lower yield.
   No result is a real-world water saving, a validated recommendation or a farm income.

## Day 10 - Calibration and validation foundation (gate G9)

1. **What the simulated yield is.** Installed engine: `DryYield = biomass/100 x HI_adj` = grain dry matter (0 % moisture, t/ha); `FreshYield = DryYield / (YldWC/100)`,
   `YldWC = 90` for PaddyRice, i.e. grain at 10 % moisture by the engine's own formula (despite the parameter name). Whether HI refers to husked (rough) grain is not stated
   in the package (gap G-6).
2. **What the official yields are.** CAS 2023/2024 and the 2023 census: self-reported quantity harvested / area harvested, per rice type (non-aromatic, aromatic, sticky),
   all harvests of a 12-month period, moisture basis not stated (the questionnaire asks kilograms or tons only). USDA GAIN gives wet/dry-season rough-rice yields
   (secondary estimates). Details: `docs/calibration/DATA_SOURCE_REGISTER.md`.
3. **Comparability rules** (`calibration/comparability.py`, `docs/calibration/DATA_COMPARABILITY.md`): rice type, season, yield basis/moisture, geography, period, statistic
   type and model status are assessed separately; any blocking dimension -> NOT COMPARABLE; all matching -> COMPARABLE (none does); else PARTIALLY COMPARABLE. No numeric
   ratio is produced for a NOT COMPARABLE pair. Unknown moisture -> screening range only (assumed 12-14 %), never a conversion.
4. **Result (screening, Level 1/2).** The unchanged baseline (7.323 t/ha dry matter; 8.32-8.51 t/ha at 12-14 % moisture) is 2.1-2.3x the Prey Veng non-aromatic CAS
   averages (3.74, 3.92 t/ha) and 2.5-2.7x the national non-aromatic averages (3.14-3.40 t/ha). Consistent with a potential-level, uncalibrated model; not a calibration target.
5. **Evidence levels and calibration protocol**: `docs/calibration/CALIBRATION_PROTOCOL.md` (statistics screen; only field observations calibrate and validate).
6. **Validation design**: `docs/calibration/VALIDATION_SPLIT.md` (field-season units; field / farm / season / field-and-season designs; metrics with stated limitations;
   no thresholds without measurement uncertainty).
7. **Sensitivity** (one-at-a-time + Latin hypercube, 10 exposed crop parameters, baseline hash enforced): yield elasticity 1.00 for WP and HI0 (Y = B x HI), ~1.0 for Kcb,
   ~0.6 for CCx, small for canopy-growth/decline coefficients and rooting depth, ~0 for the stomatal-stress threshold under ponding. WP ranges are literature-based (C3 class
   15-20 g/m2); the others are exploratory windows. Evidence: `docs/evidence/day10/sensitivity_report.json`.
