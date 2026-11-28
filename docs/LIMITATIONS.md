# Scientific limitations - one page

Status of the model: **PROVISIONAL - NOT LOCALLY CALIBRATED** ([ADR-002](decisions/ADR-002-calibration-status.md)). This page collects the limitations stated across the
project. Each line names where the evidence is. If a statement elsewhere seems stronger than this page, this page applies.

## 1. Calibration and validation

| Limitation | Consequence | Evidence |
|---|---|---|
| No field observations exist (yield, phenology, canopy, biomass, soil water, ponding, irrigation) | no calibration and no field validation are possible | `calibration/DATA_GAP_REGISTER.md` G-1 |
| Crop parameters are the AquaCrop-OSPy PaddyRice defaults (FAO origin file "Default Paddy Rice, Calendar (LosBanos)") | not representative of Cambodian varieties; aromatic and sticky rice have no crop representation | `crop_engine/derive.py` provenance, G-9 |
| Simulated dry yield 7.32 t/ha is 2.1-2.7x the official non-aromatic paddy yields (CAS 2023/2024, national and Prey Veng) | yields are potential-level, not expected farm yields | `calibration/DATA_COMPARABILITY.md`, VALIDATION_REPORT D10-6 |
| Official statistics are aggregate, self-reported, all-season, with unknown moisture basis | usable for plausibility screening only, never for fitting | `calibration/CALIBRATION_PROTOCOL.md` section 1 |
| The FAO AquaCrop 7.3 cross-check (gate G4) is blocked: written FAO permission is not in `docs/validation/permission/` | no cross-implementation validation; AquaCrop-OSPy mirrors FAO version 7.1 | `validation/oracle_report.md`, `status/previous_milestone_audit.md` |
| Cross-check against the AquaCrop 6.1 paddy reference bundled with the package missed its own 2 % criterion (mean yield difference 2.9 %) | implementation differences are not fully explained | VALIDATION_REPORT D4-7 |
| Parameter sensitivity ranges other than WP are exploratory windows, not literature ranges for Cambodian rice | sensitivity ranks are indicative | `calibration/CALIBRATION_PROTOCOL.md` section 2, G-7 |

## 2. Processes not simulated

| Not simulated | Consequence | Evidence |
|---|---|---|
| Nutrient (fertilizer) stress | fertilizer appears only as a cost line in the illustrative economics; it never changes yield | `MODEL_ASSUMPTIONS.md` S-5 |
| Waterlogging / aeration stress (disabled in the crop file: Aer = -1e10, LagAer = 1e10), flood damage, submergence | EXCESS WATER cannot reduce yield; flood indicators are shown separately and are not yield effects | `crop_engine/derive.py`, Day 4 |
| Pests, diseases, weeds, lodging, salinity, harvest losses | none of these losses is in the yield | `MODEL_ASSUMPTIONS.md` S-5 |
| Irrigation that keeps a ponding depth | the threshold method never maintains ponding; the lab supports rainfed, threshold and fixed schedule only | `decision/irrigation_capabilities.md` |
| Groundwater table, capillary rise | these terms are zero by construction | `crop_engine/water_balance.py` |
| An irrigation requirement or deficit-based irrigation advice | the engine outputs applied irrigation only; the daily twin says so for rainfed runs, and the water-stress indicator is Tr / potential Tr | `docs/evidence/day12/IMPLEMENTATION_NOTES.md` |
| Lateral flow between plots; separate plots | the 6 plots in 3D are one field-average simulation | `visualization/3d_scene_architecture.md` |

## 3. Behaviour of the engine you should know

* **Without water stress, weather does not change the simulated yield.** Water productivity is normalised by ETo, so fully ponded seasons give identical yields
  whatever their radiation, temperature or ETo. The small year-to-year rise is the engine's CO2 adjustment for the planting year. Weather changes yield only through
  water stress: lost ponding, or the synthetic drought. (`robustness/ROBUSTNESS_METHOD.md` section 3; verified with constant CO2.)
* Lengthening the maturity alone does not lengthen the season: the canopy dies first and the harvest index is already complete (gap G-8, resolved).
* The engine needs at least about 135 days of weather after planting; the API requires 200, so the latest accepted planting date is 2023-06-15.

## 4. Data

| Limitation | Evidence |
|---|---|
| Weather is NASA POWER gridded estimates for one grid cell (meteorology MERRA-2, 0.5 x 0.625 degrees; solar radiation on a coarser 1 degree grid); not station or farm measurements | `DATA_DICTIONARY.md` |
| Two days in June 2020 have 286 and 391 mm rain (flagged, unexplained, not altered); seasons containing them are flagged in the robustness sweep | `VALIDATION_REPORT.md` section 7 |
| One verified point (Prey Veng / Svay Antor / Angkor Tret, 11.55 N, 105.47 E); the village is confirmed in the MEF list but not geometrically | Day 4 location evidence |
| One generic paddy soil (FAO PADDY.SOL values), modelled to 1.2 m depth; not a Cambodian soil survey | `crop_engine/derive.py` provenance |
| Planting date, bund height (150 mm), initial ponding (40 mm) and initial saturation are illustrative assumptions | provenance table in every result |
| DROUGHT and EXCESS WATER are synthetic weather transformations, labelled in every result and export | `scenarios/SCENARIO_DESIGN.md` |
| The synthetic demonstration season is generated, not measured, not engine output | `visualization/synthetic_demo_data.md` |

## 5. Economics and decisions

* Prices and costs are illustrative placeholders, not Cambodian market data (`scenarios/ECONOMIC_ASSUMPTIONS.md`).
* The Decision Lab selects the best candidate in a bounded, deterministic grid. That is not a global optimum, and simulated water differences are not real-world
  savings (`irrigation/OPTIMIZATION_METHOD.md`).

## 6. Software and licensing

* AquaCrop-OSPy 3.1.0 licence metadata is inconsistent (MIT classifier, Apache-2.0 licence file); unresolved, so local execution only and no redistribution
  (`licenses/third-party-notes.md`).
* NIS source originals are not redistributed (no licence stated); only metadata, hashes and cited figures are committed.
* Tested on one Windows 11 machine, Chromium only (software SwiftShader and one Intel Iris Xe GPU). The software-renderer browser tests have an open intermittent
  stall (`evidence/day10/swiftshader_stall_diagnosis.md`).
