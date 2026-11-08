# DEVELOPMENT_LOG — Mekong RiceTwin

Append-only. Each day: goal, actions with exact commands, results, deviations, open items. Raw outputs under `docs/evidence/dayNN/`.

---

## Day 1 — 2026-11-08 — Research, decisions, planning
**Goal:** inspect environment, research AquaCrop 7.3 / Python implementations / NASA POWER, evaluate architecture, define contracts, write requirements and a 21-day plan. **No application code written** (by design).

### 1. Environment inspection
Commands (PowerShell/Git Bash) and results:
- `Get-ChildItem -Force "…\Mekong RiceTwin"` → folder was empty; not a git repository.
- `node --version` → v24.11.1 · `npm --version` → 11.6.2 · `python --version` → Python 3.12.5 (only 3.12 installed per `py --list`) · `git --version` → 2.52.0.windows.1 · `pnpm` → not found.
- Hardware: 31.8 GB RAM, 21.6 GB free on C:, GPU NVIDIA RTX 3050 Laptop + Intel Iris Xe.
- Global Python already has fastapi 0.128.0, pytest 9.0.3, pydantic 2.12.3, numpy 2.4.3, scipy 1.17.0, numba 0.63.1, httpx 0.28.1. (Global pandas 2.3.3 failed under `python -I` with "No module named dateutil" — an isolated-mode artefact; global environment is not used for the project, a venv will be.)
- `npm view <pkg> version` → react 19.3.1, vite 8.3.6, three 0.187.0, @react-three/fiber 9.8.2, @react-three/drei 10.7.9, playwright 1.65.0.
- Native-binary tests (because a policy blocked one earlier, see below): in a scratch venv numpy 2.5.4, matplotlib 3.11.2, tqdm load OK; `esbuild 0.28.2` installed with npm and transformed TypeScript OK.
- **Finding R-ENV-1:** in a fresh venv `pip install aquacrop` pulled `pandas 3.1.1`; `import pandas` failed: *"DLL load failed while importing pandas_parser: An Application Control policy has blocked this file."* Installing `pandas==2.3.3` fixed it. Seaborn (imports pandas) failed for the same reason before the pin.

### 2. Research performed
| Subject | Method | Findings |
|---|---|---|
| FAO AquaCrop 7.3 announcement | WebSearch + WebFetch of the FAO news page | Released 2026-07-30; "first Python implementation of its source code"; new: automatic soil hydraulic properties from texture, frequency analysis; official repo `https://github.com/un-fao/fao-AquaCrop`. |
| 7.3 release note PDF | WebFetch | Could not extract text (compressed streams). Only the table-of-contents titles were visible via search (transpiration coefficient ageing, *fcumul* default, root-zone extraction). **Detailed 7.3 changes not read** → open item. A copy was saved by the tool at `C:\Users\chant\.claude\projects\…\tool-results\webfetch-1794122688247-h6s61w.pdf`; Day 2/5: extract with a PDF tool. |
| FAO repo contents | `git clone --depth 1 https://github.com/un-fao/fao-AquaCrop.git` into scratchpad; file listing; read LICENSE/README/COPYRIGHT/entry points; imports census; `py_compile` of all `.py` on Python 3.12.5 | HEAD `227bca87ee9b0e083ee262baf77908e38ba378a0` (2026-08-03). **License: FAO copyright — non-commercial use free "upon request"; commercial/educational reproduction not permitted** (verbatim saved). Python source: `AquaCrop73_src/src/modules/*.py`, 31,814 lines, file-driven, module globals (482 `global` in `run.py`), `tkinter` progress window, only NumPy as third-party import, no tests directory, stray `simul.py.codexbak`. All 20 `.py` compile on 3.12.5. Release archives: GUI zip, standalone zips for Windows/Linux/macOS. Archive SHA-256s in `docs/evidence/day01/fao_repo_inspection.txt`. |
| Rice parameters in FAO 7.3 distribution | Python `zipfile` listing/extraction of `gui/GUI_AC7.3.zip` | `DATA/PaddyRice.CRO` ("Default Paddy Rice, Calendar (LosBanos, 15Jan04)", AquaCrop version tag 7.3), `PaddyRiceGDD.CRO`, `PADDY.SOL`, `ExampleBunds.MAN` (bund 0.25 m), `LosBanos.*` and `Phanrang.*` (Vietnam) climate files. Rice files are **not** in the Python source tree. Crop file sets anaerobiotic point = 0 (no aeration/waterlogging stress). |
| Standalone executable | Listed contents only | Windows zip has `AquaCrop73.exe`, `SIMUL/` and PyInstaller `_internal` (numpy 2.4.6). **Not executed on Day 1.** |
| AquaCrop-OSPy | WebSearch/WebFetch of `aquacropos/aquacrop`; `pip install aquacrop` into scratch venv; read installed source | README: not official, mirrors FAO v7.1 minus salinity/fertility/weeds/perennials; Apache-2.0 `LICENSE` in wheel (METADATA classifier says MIT); installed version **3.1.0** (web search snippet had said 3.0.11 — the installed version is authoritative); `Requires-Python >=3.9`; deps matplotlib, numpy, pandas, seaborn, tqdm. Crops include `PaddyRice`, `PaddyRiceGDD`, `localpaddy`; `Soil('Paddy')`; `FieldMngt(bunds, z_bund, mulches…)`. |
| NASA POWER | WebSearch; live API call | Endpoint `/api/temporal/daily/point` with `parameters, community, longitude, latitude, start, end, format`; OpenAPI at `/api/temporal/daily/openapi.json` (not fetched). Real request succeeded (below). The resolution/known-bias statements and the acknowledgement wording were **not** read from the official docs → open item. |

### 3. Live data and smoke tests
```
curl -s -m 60 "https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR,ALLSKY_SFC_SW_DWN,RH2M,WS2M,EVPTRNS&community=AG&longitude=105.99&latitude=11.48&start=20230101&end=20231231&format=JSON"
→ HTTP 200, 43048 bytes
```
API v2.10.3, sources MERRA2/SYN1DEG/POWER, fill_value -999, 365 values per parameter, 0 fill values. Ranges 2023: Tmax 25.4–41.5 °C, Tmin 17.5–29.5 °C, rain 0–30.0 mm/d (annual 1485 mm), Rs 8.4–25.3 MJ/m²/d, RH 45–94 %, wind 0.5–4.1 m/s. Saved as `docs/evidence/day01/nasa_power_daily_11.48N_105.99E_2023.json` (SHA-256 `5d9541d4…fb42`).

```
venv_ospy\Scripts\python.exe -I docs\evidence\day01\smoke_ospy_paddyrice.py <power json>
```
- Quick FAO-56 ETo (unvalidated): annual 1604 mm, mean 4.39 mm/d.
- OSPy `PaddyRice`, planting 15 Jun, sim 1 Jun–30 Nov 2023, `Soil('Paddy')`, saturated start, bunds 0.15 m: **0.19 s**; harvest 2023-09-27; dry yield **7.47 t/ha**, fresh 8.30, potential 7.51, irrigation 0 mm.
- The script's second half (manual stepping through `_initialize/_perform_timestep`) was sloppy: it ran 5 steps and then `get_crop_growth()` raised *"cannot get results without running the model"*. Exit code 1. This confirmed that the public getters need `run_model()`; stepping is **not** used in the design. (The script is preserved as-is as evidence, including that failure.)

### 4. Decisions made (details in ARCHITECTURE §1, MODEL_ASSUMPTIONS)
1. Engine = AquaCrop-OSPy 3.1.0 behind a `CropEngine` interface; labelled "AquaCrop-compatible, not FAO AquaCrop".
2. FAO 7.3 = local validation oracle only; not vendored; license question to FAO pending.
3. Batch run + playback (single immutable `SimulationResult`); no per-day streaming.
4. Contracts: Pydantic → JSON Schema → TypeScript types.
5. pandas pinned to 2.3.3 (R-ENV-1).
6. Validation tolerances pre-registered before any comparison.
7. Excess-water scenario will not be tuned to reduce yield; flood damage, if shown, is a separate labelled non-AquaCrop indicator (decision on Day 6).

### 5. Files created today
`PROJECT_PLAN.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `MODEL_ASSUMPTIONS.md`, `DEVELOPMENT_LOG.md`, `docs/evidence/day01/{environment.txt, fao_repo_inspection.txt, nasa_power_daily_…2023.json, smoke_ospy_paddyrice.py}`.
Scratch (not in project, may be deleted by OS): FAO clone, extracted GUI data, `venv_ospy`, in the session scratchpad.

### 6. Tests / checks run today
No project test suite exists yet (no project code). Checks performed: tool-version probes; native-import probes (numpy, matplotlib, tqdm OK; pandas 3.1.1 blocked; pandas 2.3.3 OK; esbuild OK); `py_compile` of 20 FAO source files on 3.12.5 (all OK); live NASA POWER request (200, schema and fill-value check); OSPy smoke run (completed; stepping probe failed as noted).

### 7. Not done / unverified (explicitly)
- The FAO 7.3 standalone/Python **was not executed**; no FAO-vs-OSPy numbers exist yet.
- 7.3 release-note details not read; NASA POWER resolution/acknowledgement text not read; Cambodian yield statistics not sourced; farm point's province/elevation not verified.
- OSPy daily ponding/flux output **not inspected**; water-balance closure not tested; whether `drainage_events` or threshold ponding can be represented is unknown.
- Playwright/Chromium/WebGL, Vite 8 + R3F 9 + React 19 compatibility **not tested**.
- No git repository yet; nothing committed.
- The smoke test's 7.47 t/ha is **not** a validated or Cambodia-representative result.

### 8. Next task (Day 2) — see PROJECT_PLAN "Day 2" and the final Day-1 report.
