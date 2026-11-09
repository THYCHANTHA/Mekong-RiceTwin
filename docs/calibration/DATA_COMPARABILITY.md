# Rice yield comparability (Day 10, gate G9)

Machine-readable: `data/processed/cambodia_agriculture/comparability_assessment.json` (rules in `backend/src/ricetwin/calibration/comparability.py`).
**No comparison below is a calibration or a validation.** Labels: COMPARABLE / PARTIALLY COMPARABLE / NOT COMPARABLE.

## 1. Categories that are never mixed

| Category | Meaning | In the sources |
|---|---|---|
| Non-aromatic paddy | ordinary (white) rice varieties | CAS / census, separate column |
| Aromatic paddy | fragrant varieties (e.g. Phka Rumduol type), often long-duration, photoperiod-sensitive | CAS / census, separate column |
| Sticky (glutinous) paddy | glutinous varieties | CAS / census; mostly not published by province |
| Wet season | main crop, sown May-June, harvested Aug-Jan (USDA note) | USDA only |
| Dry season | irrigated/recession crop, sown Nov-Dec, harvested Feb-Apr | USDA only |
| Agricultural year (all seasons) | all harvests of a 12-month period summed | CAS, census |
| Harvested production | quantity harvested, self-reported | CAS, census |
| Paddy rice (rough rice) | grain with husk | CAS "paddy", USDA "rough" |
| Milled rice | husk and bran removed (USDA milling rate 0.61) | USDA production |
| Dry grain yield (dry matter) | grain mass at 0 % moisture | **RiceTwin DryYield** |
| Grain at stated moisture | a weight with its moisture content | **none of the sources** |

## 2. What the RiceTwin output is (verified in the installed engine source)

`aquacrop/timestep/run_single_timestep.py`: `DryYield = (biomass / 100) * harvest_index_adj` - above-ground **dry matter** (g/m2 -> t/ha) times the adjusted harvest index,
i.e. grain **dry matter at 0 % moisture**. `FreshYield = DryYield / (YldWC / 100)` with `YldWC = 90` for PaddyRice: although the parameter is called "yield water
content", the formula treats 90 as the **dry-matter percentage**, so `FreshYield` is grain at **10 % moisture** (8.136 t/ha for the baseline). Whether the engine's
harvest index refers to rough (husked) grain is **not stated in the installed package** (gap register G-6); the comparisons assume paddy (rough) grain, as the
crop is called PaddyRice. Baseline: 7.323 t/ha dry matter, result `034c84e04ac0...` (unchanged).

A paddy weight of **unknown** moisture cannot be converted exactly. For SCREENING only, the model dry matter is expressed at an assumed 12-14 % moisture
(FAO cereal convention, cited from search results, not used as a fact about the sources): **8.32-8.51 t/ha**.

## 3. Comparisons (model at 12-14 % moisture / reference)

| # | Reference | Value (t/ha) | Label | Model / reference | Why |
|---|---|---|---|---|---|
| 1 | CAS 2024, **Cambodia**, non-aromatic paddy | 3.20 | PARTIALLY COMPARABLE | 2.60-2.66 | national average; all seasons; unknown moisture; mixed varieties; self-reported; period 2023/24 vs 2021 weather |
| 2 | CAS 2023, Cambodia, non-aromatic | 3.14 | PARTIALLY COMPARABLE | 2.65-2.71 | same |
| 3 | Census 2023, Cambodia, non-aromatic | 3.4 | PARTIALLY COMPARABLE | 2.45-2.50 | same; one decimal; census |
| 4 | CAS 2024, **Prey Veng**, non-aromatic paddy | 3.74 | PARTIALLY COMPARABLE | 2.22-2.28 | study province (closest geography), still all seasons, unknown moisture, province average vs one point |
| 5 | CAS 2023, Prey Veng, non-aromatic | 3.92 | PARTIALLY COMPARABLE | 2.12-2.17 | same |
| 6 | USDA GAIN, Cambodia, **wet season**, all rice, rough, MY 2024/25 | 3.40 | PARTIALLY COMPARABLE | 2.45-2.50 | season matches; all rice types; secondary estimate; internally inconsistent (text says 4.4) |
| 7 | CAS 2024 / 2023, Cambodia and Prey Veng, **aromatic** paddy | 2.36 / 2.62 / 2.91 / 2.56 | NOT COMPARABLE | - | different crop (aromatic, photoperiod-sensitive) from the generic 104-day PaddyRice file |
| 8 | Census 2023, Cambodia, aromatic | 3.0 | NOT COMPARABLE | - | same |
| 9 | USDA GAIN, **dry season** | 4.30 | NOT COMPARABLE | - | the model simulates a wet season |
| 10 | USDA, milled production | (not a yield) | NOT COMPARABLE | - | milled basis |

No row is COMPARABLE: no source gives a non-aromatic, wet-season, field-level yield at a stated moisture for the study site. **Interpretation:** the simulated
baseline is about 2.1-2.3 times the Prey Veng non-aromatic average and 2.5-2.7 times the national one. This is consistent with the documented status of the
model (potential-level, no pests, nutrient limits, lodging or management losses; uncalibrated) and is NOT a calibration target: matching a provincial average with
crop parameters would hide the reasons for the gap. Statistics alone are not used for calibration (protocol, Level 1/2).

## 4. Source facts used (with location)

* CAS 2024 workbook, sheet `CropProdInput`, Table 4.a, rows "Cambodia / Total" and "Prey Veng / Total" (cell references in the processed CSV).
* CAS 2023 Report 2, p. 31-32: "average production per harvested hectare of non-aromatic rice varieties was estimated at 3,140 kilograms"; aromatic 2,620.
* CAS 2023 questionnaire S4_Q19 ("What was the quantity of [crop] harvested ..."), units Kilograms / Tons only.
* Census 2023 Main Report, Table 4.1 (non-aromatic 3.4, aromatic 3.0, sticky 2.8 t/ha) and section 9.5 (reference period).
* USDA GAIN CB2025-0006, Table 1 and its note (wet/dry season definitions).
