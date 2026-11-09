# Irrigation capabilities of the installed engine (Day 9, Task 1)

Inspected 2026-11-09 in the project environment (`backend/.venv`, `aquacrop==3.1.0`, pinned in `requirements.lock`). Sources read, not documentation:
`aquacrop/entities/irrigationManagement.py`, `aquacrop/solution/irrigation.py`, `aquacrop/solution/infiltration.py` (how irrigation enters a bunded field),
`aquacrop/solution/soil_evaporation.py` (`WetSurf`), `aquacrop/solution/transpiration.py` (net irrigation), `aquacrop/initialize/read_irrigation_management.py`
(schedule handling), `aquacrop/timestep/run_single_timestep.py` (order of processes, `IrrDay` output), and the project's own `crop_engine/adapter.py` and `crop_engine/models.py`.
Behaviour was then confirmed by executing the engine (probe runs below; full evidence in `docs/evidence/day09/`).

## 1. Methods in AquaCrop-OSPy 3.1.0 (`IrrigationManagement(irrigation_method=...)`)

| Code | Engine method | Engine parameters | Exposed by `OspyAdapter` (`IrrigationSpec.method`) | In the decision lab | Why |
|---|---|---|---|---|---|
| 0 | Rainfed | none | `none` | **RAINFED** | |
| 1 | Soil-moisture targets | `SMT` (4 values, % TAW, one per growth stage), `MaxIrr`, `AppEff`, `MaxIrrSeason` | `soil_moisture_threshold` | **THRESHOLD** | |
| 2 | Fixed interval | `IrrInterval` (days), `MaxIrr`, `AppEff` | **not exposed** | no | The Day 4 adapter contract does not map it; the same behaviour is available as a fixed schedule generated on an interval (the search does exactly that). |
| 3 | Pre-defined schedule | `Schedule` (DataFrame Date, Depth), `MaxIrr`, `MaxIrrSeason` | `schedule` | **FIXED SCHEDULE** | |
| 4 | Net irrigation | `NetIrrSMT` (% TAW) | `net` | no | Adds water directly to the soil after transpiration, bypassing the surface and the application efficiency. It is a water-requirement device, not an applied irrigation strategy, and its "irrigation" is net, not gross. |
| 5 | Constant depth | `depth` (mm every season day) | `constant_depth` | no | Same depth every day of the season; intended for step-by-step external control. Not offered as a farm strategy. |
| - | Keep a ponding depth | - | - | no | **No engine method irrigates to a standing-water target.** |
| - | Wetted surface | `WetSurf` (%) | not exposed | no | Affects soil evaporation only; stays at the engine default 100 %. |

"OPTIMIZED" in the lab is not an engine method: it is the bounded candidate search over rainfed, threshold and fixed-schedule strategies (`docs/irrigation/OPTIMIZATION_METHOD.md`).

## 2. Units and defaults (engine, verified in source)

| Setting | Unit | Engine default | Lab contract (`IrrigationStrategy`) |
|---|---|---|---|
| `SMT` | % of total available water (TAW) of the root zone, 4 growth stages | `[100]*4` for method 1 | `threshold.soil_moisture_targets_pct`, each in (0, 100] |
| `MaxIrr` | mm per day (cap on one day's GROSS depth) | 25 | `max_depth_per_event_mm`, (0, 100], default 25 |
| `MaxIrrSeason` | mm per season (cap on cumulative GROSS depth) | 10 000 (= no cap) | `season_water_budget_mm`, (0, 2000] or none |
| `AppEff` | % | 100 | `application_efficiency_pct`, [1, 100], default 100 |
| `Schedule` | date, mm (gross) | empty | `schedule[]` of the existing engine `IrrigationEvent` (date, depth_mm > 0) |
| `WetSurf` | % | 100 | not settable |
| `IrrInterval` | days | 3 (method 2) | not available |
| `NetIrrSMT` | % TAW | 80 | not available |

Output used by the lab: `water_flux.IrrDay` (mm, gross; for method 4 net) -> contract `daily.water.irrigation_reported_mm`; the part entering the field
(`IrrDay x AppEff/100`) -> `irrigation_to_field_mm`; `surface_storage` -> `ponded_water_mm`; plus runoff, deep percolation, infiltration, Es, Tr.

## 3. How each supported method actually behaves (source + probe)

* **Threshold (method 1).** On a growing-season day the engine computes root-zone depletion `Dr` (adjusted for that day's potential ET, rain and runoff) and
  irrigates when `Dr / TAW > 1 - SMT/100`. The depth is the depletion (refill to field capacity) multiplied by `(200 - AppEff)/100` and capped at `MaxIrr`.
  **While water is ponded the root zone is at or above field capacity, so the threshold does not trigger: threshold irrigation never maintains a ponding depth.**
  Probe (NORMAL 2021 weather): SMT 20-60 % -> 0 mm (identical to rainfed), SMT 100 % -> 46.5 mm in 9 events. DROUGHT stress test: SMT 20 % -> 100 mm, SMT 100 % -> 198 mm in 38 events.
* **Schedule (method 3).** The schedule is re-indexed to the simulation calendar (`reindex(..., fill_value=0)`); each day applies `min(Schedule[day], MaxIrr)`.
  Dates outside the growing season are not applied (the engine sets `Irr = 0` when `growing_season` is false), so events after maturity are silently lost:
  the lab reports `planned_irrigation_mm` next to the applied `irrigation_gross_mm`. Depths above `MaxIrr` would be capped silently: the adapter and the lab contract **reject** them.
* **Seasonal cap.** After the method's depth is decided: `if IrrCum + Irr > MaxIrrSeason: Irr = max(0, MaxIrrSeason - IrrCum)` (all methods). The cap counts GROSS depth.
  The last event is therefore partial; the daily values add up to the cap only to floating-point precision (e.g. 99.99999999999 mm), which is why the lab compares irrigation at 1e-6 mm resolution.
* **Bunded field.** Irrigation x `AppEff/100` is added to infiltration; with bunds, water that cannot infiltrate (above `Ksat` of layer 1) is stored as ponding up to the bund height; above it, runoff.
  So irrigation CAN raise the ponded depth, but there is no rule that targets a depth.
* **Efficiency.** The lost fraction `(1 - AppEff)` never enters the field and is not tracked by the engine (it is not runoff, not percolation). The water balance closes on the to-field amount.

## 4. Model limitations that matter for irrigation decisions

1. No ponding-depth irrigation rule (see above); alternate wetting and drying, continuous flooding targets or drainage management cannot be expressed.
2. One field-average water balance; no canal, pump, water source, conveyance loss or spatial distribution. The 3D plots show the same field-average values.
3. The crop file has no waterlogging response (`Aer=-1e10`): more water can never reduce simulated yield; flood damage is not simulated.
4. The model is not calibrated for Cambodia (ADR-002, PROVISIONAL): absolute yields are potential-level, about twice the national mean.
5. Irrigation does not change nutrients, salinity, weeds, pests or lodging (not modelled).
6. One season per run; the planting date must leave at least 200 days of weather (Day 7 rule).

## 5. Contract decisions taken from this inspection

* Supported in the lab: RAINFED, FIXED_SCHEDULE, THRESHOLD, and OPTIMIZED as a search over them. Anything else is rejected by the Pydantic contract (`extra="forbid"`, `method` literal), never ignored.
* The seasonal budget of a search is passed to every generated irrigated candidate as `MaxIrrSeason` (water availability, enforced by the engine) and re-checked on the applied irrigation.
* `OspyAdapter` and the `crop_engine` package were **not changed**; `SimulationService.scenario_inputs` gained optional `irrigation`, `initial_ponding_mm`, `initial_water` parameters (defaults keep every earlier caller identical) and a guarded `run_prepared` on the same single engine worker.
