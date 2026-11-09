# Pareto analysis (Day 9, gate G8)

Code: `backend/src/ricetwin/decision/optimizer.py::pareto`, `dominates`. Status: **SIMULATED, PROVISIONAL.**

## 1. Objectives

| Id | Objective | Direction | Unit | Definition |
|---|---|---|---|---|
| `yield_t_ha` | simulated dry grain yield | maximise | t/ha | engine yield on the harvest day |
| `irrigation_gross_mm` | seasonal irrigation (gross) | minimise | mm | sum of the engine's daily `IrrDay` (compared at 1e-6 mm resolution) |
| `water_productivity_kg_m3` | estimated water productivity | maximise | kg/m3 | yield (kg/ha) / ((season rainfall + gross irrigation) mm x 10 m3/ha per mm); undefined (ranked lowest) if no water entered |

## 2. Dominance

Candidate A **dominates** candidate B if A's yield >= B's, A's irrigation <= B's and A's water productivity >= B's, **with at least one of the three strictly better**.
The **frontier** is the set of evaluated candidates that no other candidate dominates. Identical objective vectors do not dominate each other: both stay on the frontier
(the report lists such tie groups, e.g. thresholds that never trigger behave exactly like rainfed under the NORMAL weather).

* Population: **every successfully evaluated candidate**, feasible and infeasible (trade-offs are not hidden by the constraints); failed candidates are listed as excluded;
  the reference runs (baseline, NORMAL) are not part of it.
* Algorithm: exhaustive pairwise comparison (n <= 100), deterministic; frontier ordered by irrigation, then yield (descending), then candidate index.
* Each candidate reports `pareto_optimal` and up to five candidates that dominate it.

## 3. A property stated, not hidden

Within one search every candidate receives the same weather, so season rainfall R is identical. Then WP = Y / (R + I) increases with Y and decreases with I, so:
if A dominates B in (yield, irrigation), A also has at least B's water productivity and dominates B in all three; and dominance in all three requires a strict
improvement in yield or irrigation. **The 3-objective frontier is therefore exactly the 2-objective (yield, irrigation) frontier.** Water productivity is still reported
for every candidate because its ranking is not the yield ranking. This equivalence is checked by a randomised test (100 sets) and stated in every report.

The selected strategy is always on the frontier: a dominating candidate would use no more water and give at least the same yield, so it would also be feasible and
would have been preferred by the selection rule or its tie-break (tested on the real report).

## 4. Display

`ParetoChart.tsx` plots yield against irrigation for every evaluated candidate: feasible filled, infeasible hollow (identity never by colour alone), the frontier as a dashed
line through the server's frontier points, the selected candidate ringed and labelled, the budget and the yield threshold as reference lines, a hover tooltip naming the
dominating candidates, and the candidate table as the table view. Frontier membership is the server's; the browser does not recompute it.

## 5. Verification

Unit tests: dominance definition (strict condition, ties, trade-offs, undefined productivity), frontier = brute-force non-dominated set, tie groups noted, the 3-vs-2
objective equivalence. Integration: the real report's flags equal a brute-force recomputation; every listed dominator really dominates; the frontier is smaller than the
population (real trade-offs exist). Mutation: removing the strictly-better condition is caught.
