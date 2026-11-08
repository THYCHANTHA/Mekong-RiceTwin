# ADR-002 - Is the AquaCrop-OSPy rice configuration suitable for a Cambodian demonstration?

Date: 2026-11-08 (Day 4). **Decision: PROVISIONAL.**
(Options were ACCEPTED FOR DEMONSTRATION, PROVISIONAL, REJECTED.)

## What is calibrated, what is not (no field observations exist)

| Class | Items |
|---|---|
| **Source-model defaults, uncalibrated for Cambodia** | every crop parameter of `PaddyRice` / `PaddyRiceGDD` (CCx 0.95, WP* 19 g m-2, HI0 0.43, CGC/CDC, stage lengths, Zmin/Zmax 0.3/0.5 m, 10^6 plants ha-1, Tbase 8 / Tupp 30 degC, Kcb 1.1, aeration switches); soil preset `Paddy` (CN 77, REW 10 mm, layer Ksat 15 / 2 mm d-1, FAO `PADDY.SOL` values); 12 x 0.1 m compartments; CO2 series; engine physics |
| **Cambodia-specific** | location (11.55 N, 105.47 E, Prey Veng / Svay Antor / Angkor Tret, verified), NASA POWER weather of that grid cell (2019-2023), ETo computed with the DEM elevation 9.93 m |
| **Calibrated** | **none** |
| **Synthetic assumptions** | baseline year 2021, transplanting 15 June, bunds 150 mm, 40 mm initial ponding, saturated start, rainfed, scenario definitions (drought = rain x0 on DAP 30-75; excess = rain x2) |
| **Measured observations** | **none** (no yield, phenology, soil-moisture or ponding data) |

## Evidence for and against

For: the water balance closes to 3e-13 mm/day in 20 configurations; results are deterministic and hash-stable; process responses are physically sensible (drought -52 % yield,
no extra water benefit once the soil is wet); the engine reproduces runoff within 2.2 mm in 11 seasons of the bundled Windows AquaCrop 6.1 paddy reference; ponded depth has verified semantics.

Against:
1. **Absolute yield is about twice the national mean.** Baseline dry yield 7.3 t/ha (fresh 8.1 t/ha at the crop file's 90 % dry matter) versus a Cambodian national paddy average of about 3.3-3.5 t/ha
   (USDA IPAD, secondary source: https://ipad.fas.usda.gov/countrysummary/Default.aspx?id=CB&crop=Rice). The default crop is a Los Banos high-input type without nutrient, pest or disease limits: it behaves like a *potential-yield* crop.
2. The criterion declared **before** looking at reference seasons 2-11 (mean |yield difference| <= 2 %, max <= 5 %) is **not met** (2.9 % and 8.8 %); the reference's own crop inputs are unpublished.
3. No waterlogging yield response exists in this engine, so the EXCESS WATER scenario cannot express flood damage.
4. No observed Cambodian phenology; neither built-in crop represents photoperiod-sensitive wet-season cultivars.
5. Yield depends by about 5 % on the assumed initial ponding (0 mm: 6.97, 40 mm: 7.32, 100 mm: 7.40 t/ha) because the crop file's canopy-expansion stress threshold is 0.
6. The FAO 7.3 oracle comparison (Day 5) has not been done.

## Why PROVISIONAL and not the other two
* **Not ACCEPTED FOR DEMONSTRATION yet**: absolute yields would mislead (1), and the oracle comparison is pending (6).
* **Not REJECTED**: the model is mass-conserving, deterministic and mechanistically responsive; the limitations can be stated on screen and in every result (`calibration_status = NOT_CALIBRATED_NOT_LOCALLY_VALIDATED`, warnings, parameter provenance).

## Allowed use now
Demonstrating the connected twin and **relative** comparisons between scenarios, always labelled "uncalibrated, potential-level yield". Forbidden: stating or implying local validation or calibration; presenting yields as forecasts for Cambodian farms.

## What would change the status
* To ACCEPTED FOR DEMONSTRATION: Day 5 oracle within the pre-registered tolerances (or documented differences), the UI/README wording above in place, and the yield-gap note shown next to every yield.
* A calibration to a *cited literature range* (never to "make the number look right") would have to be a separate ADR and could only be described as "calibrated to a stated literature range, not to field data".
* Observed yields/phenology from a named Cambodian site would allow genuine calibration and validation.
