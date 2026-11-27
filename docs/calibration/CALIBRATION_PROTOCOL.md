# Calibration protocol (Day 10, gate G9)

Status: **PROVISIONAL - NOT LOCALLY CALIBRATED.** This document defines how calibration WOULD be done. Nothing has been calibrated; no crop parameter was changed.

## 1. Evidence levels

| Level | Evidence | Purpose | Allowed use | Available now |
|---|---|---|---|---|
| 1 | National statistics (CAS, census, USDA) | country-level plausibility screening | flag gross implausibility (e.g. a simulated yield 10x the national mean); never to fit parameters | yes (`data/processed/cambodia_agriculture/`) |
| 2 | Province-level, crop-specific statistics (CAS Prey Veng non-aromatic) | regional plausibility | compare orders of magnitude and the direction of scenario effects; never to fit parameters | yes, but all seasons combined, moisture unknown |
| 3 | Field observations (`FieldSeasonObservation`) | crop-model calibration AND independent field-level validation | fit a small set of parameters on calibration units; test on independent validation units | **no - none exist** |

Why statistics cannot calibrate: they average many varieties, both seasons, management levels and losses (pests, nutrients, lodging, harvest losses) that the engine does
not simulate; their moisture basis is unknown; they are self-reported. Fitting crop physiology to them would make the parameters absorb non-physiological gaps.

## 2. Candidate parameters (exposed by the installed engine; current values from the resolved baseline)

| Parameter | Engine value | Source of the value | Meaning | Range and its source | Constrained by | Expected influence (sensitivity, `docs/evidence/day10/`) |
|---|---|---|---|---|---|---|
| WP | 19 g/m2 | AquaCrop-OSPy PaddyRice default (Los Banos) | normalised water productivity | **15-20 g/m2: FAO AquaCrop 7.3 Ref. Manual Ch. 1 (C3 class)** | biomass samples + transpiration | yield and biomass x1.0 (elasticity 1.00); ET unchanged |
| HI0 | 0.43 | PaddyRice default | reference harvest index | +/-10 % exploratory (no verified source) | grain dry weight / biomass at harvest | yield x1.0; biomass unchanged |
| Kcb (KcTr,x) | 1.10 | PaddyRice default | crop transpiration coefficient | +/-10 % exploratory | ET measurements | yield ~1.0, ET ~0.78 |
| CCx | 0.95 | PaddyRice default | maximum canopy cover | -10 % / 0.99 exploratory | canopy cover series | yield ~0.6 |
| CGC_CD | 0.12257 /day | PaddyRice default | canopy growth coefficient | +/-10 % exploratory | early canopy cover | yield ~0.15-0.19 |
| CDC_CD | 0.0933 /day | PaddyRice default | canopy decline coefficient | +/-10 % exploratory | late canopy cover | yield ~-0.25 |
| MaturityCD | 104 days | PaddyRice default | days to maturity | 101-110 exploratory (phenology-consistent) | transplanting and harvest dates | -3 days: yield -3.4 %; +6 days: no change: the canopy dies on day 105 (senescence unchanged) and the harvest index was already complete (gap G-8, resolved). **Calibrate only together with SenescenceCD / CDC_CD**, never alone |
| HIstartCD | 65 days | PaddyRice default | days to flowering / yield formation | 62-68 exploratory | heading dates | +3 days: yield -3.0 % |
| Zmax | 0.5 m | PaddyRice default | maximum rooting depth | +/-20 % exploratory | root sampling, soil moisture profiles | yield 0.02-0.10 (ponded) |
| p_up2 | 0.5 | PaddyRice default | stomatal-stress threshold | +/-20 % exploratory | soil moisture under drought | ~0 (no stress under ponding) |
| Aer / LagAer | -1e10 / 1e10 | PaddyRice default (aeration stress disabled) | waterlogging response | not studied (structural) | flooded-yield observations | none in this engine; documented limitation |

Parameters NOT to calibrate from Cambodian data until a reason exists: CO2 response, temperature thresholds (Tbase 8, Tupp 30), stress curve shapes.
Variety: CAS shows mixed varieties; a calibration should be per variety group (e.g. short-duration non-aromatic), never one parameter set for "Cambodian rice".

## 3. Procedure (to run only when Level 3 data exist)

1. Collect field-seasons with the observation contract; freeze them with SHA-256 (like the weather dataset).
2. Make the calibration/validation split FIRST (`VALIDATION_SPLIT.md`), before any model run on the data.
3. Drive the model with each field's observed weather, planting/transplanting dates, water management and soil; keep everything else at defaults.
4. Phenology first (MaturityCD, HIstartCD from dates), then canopy (CCx, CGC, CDC from cover series), then biomass (WP within 15-20), then HI0 from grain/biomass.
   One group at a time, physically bounded, with the sensitivity ranking to decide what is identifiable.
5. Record every calibration run (parameters, data hashes, objective, result hash), keep the default-parameter run as the reference, and report the gain honestly.
6. Validate once on the held-out units; report failures; do not iterate on validation data.
7. Change ADR-002 from PROVISIONAL only if validation meets thresholds defined BEFORE step 6 from measurement uncertainty.

## 4. Sensitivity framework (implemented, Day 10)

`backend/src/ricetwin/calibration/sensitivity.py`, `backend/scripts/run_sensitivity.py`: baseline (its result hash must equal the registered baseline), one-at-a-time
low/high for 10 parameters, optional Latin hypercube (8 samples, seed 20261109), phenology constraint checks. Each experiment records configuration hash (input +
overrides + engine version), weather hash, engine version, changes, result hash and execution time; the report hash is reproducible. Overrides are possible only
through `OspyAdapter(crop_parameter_overrides=...)`, are restricted to an allow-list verified against the installed engine (which silently ignores unknown names),
and are written into the result as a `CROP_PARAMETERS_OVERRIDDEN` warning. No experiment value is adopted.
