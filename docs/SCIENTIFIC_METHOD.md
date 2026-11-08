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
