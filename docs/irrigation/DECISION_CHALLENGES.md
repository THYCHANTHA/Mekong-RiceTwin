# Decision challenges (Day 9, gate G8)

**EXPERIMENT - NOT AGRICULTURAL ADVICE.** The challenges are CONFIGURATIONS served by `GET /api/decisions/capabilities` (`backend/src/ricetwin/decision/capabilities.py`).
Loading one fills the lab's controls, which stay editable; every number a visitor sees comes from running it on the real engine. The results below were produced by
`backend/scripts/export_decision_evidence.py` (`docs/evidence/day09/decision_summary.json`, AquaCrop-OSPy 3.1.0, provisional, not calibrated for Cambodia, default
candidate grid of 37, default illustrative economics). All three use the DROUGHT stress test of the 2021 weather (no rain on days 30-75 after planting), because under
the recorded NORMAL weather rainfed rice already reaches 98.9 % of the reference yield in this model and the answer to every water question is "no irrigation".

Common references under DROUGHT: full-irrigation baseline **7.403 t/ha with 198.0 mm** (gross); NORMAL (rainfed, recorded weather) **7.323 t/ha**; rainfed under DROUGHT 3.493 t/ha.

## Challenge A - save water, keep 95 % of the yield

Configuration: DROUGHT, alpha = 0.95, budget 500 mm. Result `opt_ada7807abc05e5f44061`: **FEASIBLE_STRATEGY_FOUND**; 26 of 37 candidates feasible; 9 on the frontier.
Selected **threshold 30 % TAW, max 25 mm per event: 100.0 mm in 4 events, 7.279 t/ha (98.3 % of the baseline)**, i.e. 98.0 mm less simulated irrigation than the reference for
-0.124 t/ha. Why not less: the next cheaper candidate (schedule 15 mm every 14 days, 90 mm) reached only 89.0 %.

## Challenge B - a limited seasonal budget

Configuration: DROUGHT, alpha = 0.95, budget **100 mm** (engine cap for every generated candidate). Result `opt_95e4ea920393877ea85b`: **FEASIBLE_STRATEGY_FOUND**; 12 feasible.
Selected **threshold 50 % TAW, max 15 mm per event: 100.0 mm (cap reached) in 7 events, 7.383 t/ha (99.7 %)**. With the same 100 mm, smaller and more frequent events
triggered at a higher target used the water at better times than Challenge A's choice: the cap is part of the strategy. With 20 mm and a 100 % target the lab returns
**NO_FEASIBLE_STRATEGY** (browser test), naming the best candidate within the budget and changing nothing.

## Challenge C - yield, water and estimated profit

Configuration: DROUGHT, alpha = 0.85, budget 300 mm. Result `opt_71c06ffd66285b48ac7f`: **FEASIBLE_STRATEGY_FOUND**; 34 feasible; 9 on the frontier.
Selected (least water) **threshold 10 % TAW, max 25 mm per event: 50.0 mm, 6.329 t/ha (85.5 %), estimated profit about USD 1,289/ha**. The highest estimated profit among
the candidates is **threshold 40 % TAW, max 15 mm: 120 mm, about USD 1,595/ha**; the full-irrigation reference about USD 1,552/ha. The objective minimises water, not
profit: the comparison table and the Pareto chart show the trade-off instead of hiding it. Profit figures are ILLUSTRATIVE ESTIMATES from placeholder prices
(0.30 USD/kg, 590 USD/ha other costs, 0.40 USD per mm per ha of water), not farmer income.

## Reading the results honestly

* These are differences between simulations of one provisional, uncalibrated model on one synthetic stress test of one year; they are not real-world water savings.
* The best candidate is the best **in the evaluated grid**, not a global optimum.
* Threshold irrigation reacts to root-zone depletion; the model cannot keep a ponding depth and has no waterlogging damage.
* Change the weather, the budget, the target or the economic assumptions and run again: the lab is for experimenting, not for deciding a farm's irrigation.
