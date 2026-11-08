# Synthetic demonstration season (`synthetic_demo_season_v1`)

**SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.** These numbers were **not** produced by AquaCrop-OSPy, FAO AquaCrop, or any crop model, and they were not measured on any farm.
They exist so the 3D front end can be built and tested while FAO 7.3 is not authorized (G4 blocked) and AquaCrop-OSPy licensing is unresolved. They carry **no agronomic meaning**; do not quote a yield, water use or timing from them.

## Provenance
| Item | Value |
|---|---|
| Files | `frontend/src/fixtures/synthetic_demo_season_v1.json`, `…manifest.json` |
| Generator | `backend/src/ricetwin/synthetic/demo_season.py` (original project code, no third-party source) |
| Regenerate | `python backend/scripts/generate_synthetic_fixture.py` (`--check` verifies the committed bytes) |
| Contract | built through the real Pydantic `SimulationResult` (contract 1.0.0), so schema validity is by construction and tested |
| Version | `fixture_version 1.0.0` (change the generator → bump the version, regenerate, update the hash test) |
| Hashes | file SHA-256 and `result_sha256` are in the manifest; tests compare them |
| Determinism | integer-hash pseudo-pattern, `math` curves, all numbers rounded to 6 decimals; `execution` timestamp is a fixed constant; a test regenerates and compares bytes |

## How it declares itself
* `engine.name = synthetic-demo-fixture-generator`, `engine.basis` starts "Deterministic closed-form illustrative curves. NOT AquaCrop, NOT AquaCrop-OSPy, NOT a crop model.", `official_fao = false`.
* `label` contains "SYNTHETIC"; warnings `SYNTHETIC_FIXTURE` (the notice text) and `NOT_ENGINE_OUTPUT`; every `parameter_provenance` entry is `synthetic_assumption`, `calibrated = false`; `calibration_status = NOT_CALIBRATED_NOT_LOCALLY_VALIDATED`.
* Planting date **2030-06-15** (a future year so it cannot be mistaken for an observed season). Weather `dataset_id = synthetic-demo-weather-v1`.
* The UI shows the notice banner whenever the result has the `SYNTHETIC_FIXTURE` warning.
* Contract limits force `crop.engine_crop = "PaddyRice"` (a closed literal) and `scenario_id = "custom"`; the crop name in `resolved` says "NONE (synthetic curves; no engine crop file was used)".
  `co2_reference_ppm = 0.0` is a placeholder (not applicable), stated in the provenance entry.

## What is in it
104 daily records (2030-06-15 … 2030-09-26), DAP 1…104, every column of the contract:
* **Weather (synthetic):** Tmin/Tmax/ETo smooth seasonal shapes with small deterministic wobble; rainfall = integer-hash wet/dry pattern with depths from {2, 5, 9, 14, 22, 35, 48} mm, **plus** a dry spell (DAP 28–50, so the pond falls to zero), **one 125 mm event on DAP 56** (it refills the pond but does not overtop it; overtopping happens later in the wet spell), and no rain from DAP 85 (pre-harvest drain-down).
* **Crop (illustrative shapes):** canopy = logistic (peak 0.95, midpoint DAP 30, rate 0.13/day) with a decline from DAP 73; biomass = cumulative canopy×ETo scaled so the final value is 1 800 g/m²; harvest index builds from DAP 65 to 0.43 by DAP 84; root depth 0.3 → 0.5 m; dry yield per day = biomass/100 × HI (the contract's definition), fresh = dry/0.9.
* **Water (trivial bucket):** ponded depth starts at 40 mm; each day outflows (Es, Tr, deep percolation 2 mm/day = the Paddy clay layer's Ksat reused as a constant) are drawn from the pond but cannot exceed the water available; overflow above the 150 mm bund becomes runoff. Soil water is held constant at saturation, so soil storage never changes.
* **Derived fields** (storage, residual, phenology, excess-water indicators, season summary) are computed by the project's own backend helpers from these arrays; the balance closes to ≈ 1e-13 mm (tolerance 1e-9).

## Visual states it deliberately exercises
Zero ponding (14 days), ponding at bund capacity (4 days), overtopping runoff (4 days: DAP 63, 71, 72 and 77), all four visual stages (seedling DAP 1–21, tillering 22–64, reproductive 65–72, ripening 73–104).

## Limits of what it shows
The water-balance closing is a property of how it was constructed, **not** evidence about any model. Soil water does not dry during the dry spell because the bucket is deliberately minimal. Do not compare it with the Day 4 NORMAL/DROUGHT/EXCESS results: those are real engine outputs and these are not.

## Replacing it
When a real result is available (e.g. a Day 4 `SimulationResult` serialised by the backend) the front end needs no change: `loadDemoSeason()` is the only entry point, validation is schema-driven, and the synthetic banner appears only for results that carry the synthetic warning. Real results will carry their own label, `calibration_status` and warnings, which should then be shown.
