# Mekong RiceTwin smart irrigation decision lab (SIMULATED EXPERIMENT - not agricultural advice)

* Optimization id: `opt_ada7807abc05e5f44061`; report SHA-256 `ada7807abc05e5f44061a5e5f7456749a281f7375a51430be278da5a01dc2e3c`
* Status: **FEASIBLE_STRATEGY_FOUND**
* Engine: AquaCrop-OSPy 3.1.0; model status PROVISIONAL; not calibrated or validated for Cambodia
* Weather: `prey_veng_angkor_tret_2019_2023`, scenario **drought**; series SHA-256 `d7fac7e6d74791f74c43ea2b2d5f440e87a70756cb37527a72882addc83d7641`
* Objective: minimize I_total subject to Y_candidate >= 0.95 x Y_baseline and I_total <= 500 mm
* Baseline: Y_baseline: yield of the full-irrigation reference (soil-moisture targets 100 % TAW in every growth stage, max 25 mm per event, no seasonal cap) under the SAME weather, crop, planting date and initial conditions
* Scope: The selected strategy is the best candidate WITHIN THE EVALUATED, BOUNDED SET under this objective. It is not a global optimum and not a guarantee of the best real-world farming strategy.

## Statements

* SIMULATED EXPERIMENT, NOT AGRICULTURAL ADVICE. Every number comes from the provisional, uncalibrated AquaCrop-OSPy model run on this computer; irrigation 'savings' are differences between simulations, not real-world water savings.
* The selected strategy is the best candidate WITHIN THE EVALUATED, BOUNDED SET under this objective. It is not a global optimum and not a guarantee of the best real-world farming strategy.
* DROUGHT and EXCESS WATER are controlled synthetic perturbations of the real 2021 weather record (rainfall multiplied by a documented factor). They are stress-test scenarios: not weather forecasts and not observed weather.
* The selected engine has no validated paddy waterlogging yield response: excess water cannot reduce simulated yield here. Flood damage is NOT simulated and NOT claimed; surplus water appears only as runoff, deep percolation and ponding.
* ILLUSTRATIVE ESTIMATE from user-configured or synthetic placeholder prices. Not real Cambodian farm profit and not measured farmer income.

## Comparison

| Strategy | Irrigation schedule | Yield (t/ha) | Irrigation gross (mm) | Events | Water productivity (kg/m3) | Mean ponded (mm) | Revenue (USD) | Irrigation cost (USD) | Other costs (USD) | Total cost (USD) | Net profit (USD) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Selected: Threshold 30 % TAW (all stages), max 25 mm per event | SMT 30/30/30/30 % TAW | 7.279 | 100.0 | 4 | 1.207 | 19.1 | 2183.70 | 40.00 | 590.00 | 630.00 | 1553.70 |
| Full-irrigation reference (baseline): Full-irrigation reference (100 % TAW targets, no seasonal cap) | SMT 100/100/100/100 % TAW | 7.403 | 198.0 | 38 | 1.056 | 29.4 | 2220.82 | 79.18 | 590.00 | 669.18 | 1551.64 |
| NORMAL (rainfed, recorded weather): Rainfed (no irrigation) | none | 7.323 | 0.0 | 0 | 0.815 | 79.5 | 2196.85 | 0.00 | 590.00 | 590.00 | 1606.85 |

## Hashes (full SHA-256)

* Selected: input `bc4ca0e016928fbdac08de1c39e62757e28c66f252108b788fa7ba040fd96a52`, result `806973419e95275c5a05aa7ba7d3df65c0ab9ac413c48a12ce53ab5162138366`, weather series `d7fac7e6d74791f74c43ea2b2d5f440e87a70756cb37527a72882addc83d7641`
* Full-irrigation reference (baseline): input `f88e1c0020aef9930dc14ecd81777e29b490149c974473e822402820b96106f5`, result `ac40a103a7d94bd6e9c02c02f6f91878ed5730918b6ee47f63769650d924eed7`, weather series `d7fac7e6d74791f74c43ea2b2d5f440e87a70756cb37527a72882addc83d7641`
* NORMAL (rainfed, recorded weather): input `83caa0de2c3b4320edf2aaccdcc58ca26b89ceef30861f3a3b42f9e1df6fc61b`, result `034c84e04ac006ab8c20277345b681591e85cf2411dffb1fcc07f292180bf67a`, weather series `9bfdee450f2fa61a7d2239cd7ffcb4f83a724df10bf632543eccc9eb71fa1b04`

## Applied irrigation events (engine, field average, gross mm)

* Selected: 2021-08-06 (day 53) 25.0, 2021-08-11 (day 58) 25.0, 2021-08-17 (day 64) 25.0, 2021-08-22 (day 69) 25.0
* Full-irrigation reference (baseline): 2021-06-27 (day 13) 6.2, 2021-06-28 (day 14) 6.0, 2021-06-29 (day 15) 5.6, 2021-06-30 (day 16) 4.7, 2021-07-01 (day 17) 4.6, 2021-07-02 (day 18) 6.0, 2021-07-03 (day 19) 6.1, 2021-07-04 (day 20) 5.7, 2021-07-05 (day 21) 1.4, 2021-07-30 (day 46) 5.1, 2021-07-31 (day 47) 5.4, 2021-08-01 (day 48) 6.5, 2021-08-02 (day 49) 6.1, 2021-08-03 (day 50) 4.8, 2021-08-04 (day 51) 5.5, 2021-08-05 (day 52) 4.5, 2021-08-06 (day 53) 5.5, 2021-08-07 (day 54) 5.1, 2021-08-08 (day 55) 6.0, 2021-08-09 (day 56) 5.2, 2021-08-10 (day 57) 6.0, 2021-08-11 (day 58) 5.2, 2021-08-12 (day 59) 5.3, 2021-08-13 (day 60) 5.5, 2021-08-14 (day 61) 4.1, 2021-08-15 (day 62) 4.9, 2021-08-17 (day 64) 9.4, 2021-08-18 (day 65) 4.4, 2021-08-19 (day 66) 5.3, 2021-08-20 (day 67) 5.6, 2021-08-21 (day 68) 4.8, 2021-08-22 (day 69) 5.9, 2021-08-23 (day 70) 4.5, 2021-08-24 (day 71) 2.4, 2021-08-25 (day 72) 6.5, 2021-08-26 (day 73) 3.2, 2021-08-27 (day 74) 4.1, 2021-08-28 (day 75) 5.0
* NORMAL (rainfed, recorded weather): none

## Why

* 37 candidates were executed by the engine; 26 met both constraints (yield >= 95 % of the baseline, irrigation <= 500 mm). Baseline (full-irrigation reference): 7.403 t/ha with 198.0 mm.
* Selected: Threshold 30 % TAW (all stages), max 25 mm per event. It uses 100.0 mm, the least irrigation among the 26 feasible candidates.
* Its simulated yield is 7.279 t/ha = 98.3 % of the baseline (target >= 95 %), and it stays within the 500 mm budget.
* Compared with the full-irrigation reference it uses 98.0 mm less simulated irrigation, with a simulated yield difference of -0.124 t/ha (model differences, not measured savings).
* Why not less water: the next cheaper candidate, Fixed schedule: 15 mm every 14 days, days 15-95 after planting (90.0 mm), was rejected because yield 6.586 t/ha is 89.0 % of the baseline, below the 95 % target.
* On the Pareto frontier.
* The selected strategy is the best candidate WITHIN THE EVALUATED, BOUNDED SET under this objective. It is not a global optimum and not a guarantee of the best real-world farming strategy.

## Search

* rainfed: 1 candidate (no irrigation)
* threshold_uniform: soil-moisture target 10, 20, 30, 40, 50, 60, 70, 80, 90, 100 % TAW (same in all 4 growth stages) x max depth per event 15, 25 mm = 20 candidates; seasonal cap = budget
* schedule_interval: one event every 5, 7, 10, 14 days from day 15 to day 95 after planting x depth 10, 15, 20, 25 mm = 16 candidates; seasonal cap = budget
* 37 candidates, 37 evaluated, 0 failed, 26 feasible; Pareto frontier: rainfed, threshold_smt10_d15, threshold_smt10_d25, threshold_smt20_d15, threshold_smt30_d25, threshold_smt40_d15, threshold_smt50_d15, schedule_every7d_15mm, schedule_every10d_25mm

## Economic assumptions (illustrative placeholders unless user-configured)

```json
{
 "currency": "USD",
 "price_per_kg_usd": 0.3,
 "seed_cost_per_ha_usd": 60.0,
 "fertilizer_cost_per_ha_usd": 150.0,
 "labor_cost_per_ha_usd": 300.0,
 "irrigation_cost_per_ha_usd": 0.0,
 "other_cost_per_ha_usd": 80.0,
 "area_ha": 1.0,
 "yield_basis": "dry"
}
{
 "cost_per_mm_per_ha_usd": 0.4
}
```

## Units

* yield: t/ha dry grain (simulated)
* irrigation: mm per season, GROSS applied (1 mm on 1 ha = 10 m3)
* water_productivity: kg/m3
* ponded_depth: mm
* money: USD (illustrative estimates)
* dates: ISO 8601, planting day = day 1 after planting

## Limitations

* AquaCrop-OSPy mirrors FAO AquaCrop 7.1 and is not the official FAO 7.3 software. The cross-check against FAO 7.3 is BLOCKED BY PERMISSION and has not been run.
* Not calibrated and not validated for Cambodia: no field observations exist.
* Yields are potential-level (about twice the national paddy average, secondary source). They are not forecasts.
* The crop file has no waterlogging response: excess water cannot reduce yield in this engine (surplus is reported separately).
* Initial ponding (40 mm) and bund height (150 mm) are synthetic project assumptions; one field-average result, no spatial detail.
* AquaCrop-OSPy licensing is unresolved: it is executed locally only and is not redistributed or deployed publicly.
* Threshold irrigation (engine method 1) is triggered by ROOT-ZONE DEPLETION. While water stands on the field the root zone is saturated, so it never maintains a ponding depth: AquaCrop-OSPy has no ponding-depth irrigation rule.
* Irrigation is one field-average depth per day: no canal hydraulics, no water source, no conveyance or plot-to-plot differences. The 3D plots show the same field-average value.
* Per-event and seasonal caps are enforced by the engine (MaxIrr, MaxIrrSeason, both on GROSS depth); with an application efficiency below 100 % the lost fraction never enters the field and is not tracked anywhere.
* The candidate search is a finite grid with documented ranges and resolution; strategies between grid points were not evaluated.
* No measured irrigation, yield or water-use observations exist for the study site; nothing here is validated.
