# FAO AquaCrop 7.3 oracle validation report (gate G4)

## Verdict: **G4 BLOCKED BY PERMISSION** (not passed, not failed)

No FAO 7.3 binary has been downloaded or executed. No oracle output exists, so this report contains **no** comparison results, RMSE values,
relative errors or harvest-date comparisons, and none are implied.

## Objective and scope
Cross-implementation check of AquaCrop-OSPy 3.1.0 against the official FAO AquaCrop 7.3 on identical inputs. It is **not** empirical validation of
Cambodian yield; FAO outputs are model outputs, not field observations.

## Licence / permission status
* Evidence reviewed: the FAO repository COPYRIGHT file (verbatim in `docs/evidence/day01/fao_repo_inspection.txt`, repository HEAD
  `227bca87ee9b0e083ee262baf77908e38ba378a0`) and the README, re-read on 2026-11-08 ("AquaCrop v7.3 is released as open-source Python code, by the
  Food and Agriculture Organization (FAO) of the United Nations").
* COPYRIGHT: "All rights reserved ... Non-commercial uses will be authorized free of charge, upon request. Reproduction for resale or other
  commercial purposes, including educational purposes, is not permitted." No separate open-source licence file was found in what was read.
* Written authorization from FAO: **none present** in the repository, `docs/` or the project folder; no `reference/` directory exists. The request
  has not been sent (draft: `docs/validation/fao_permission_request.md`). Public availability is not treated as permission.
* Consequence: binary not downloaded, not executed; `reference/scripts/run_fao_oracle.py` not written (Task 3 is conditional on permission).

## Work done instead
* Input-parity design: `docs/validation/input_parity_matrix.md` (18 settings; none verified equivalent yet).
* Draft permission request (not sent).
* Day 4 integrity checks and a full re-run of the mutation suite: `docs/evidence/day05/`.

## Sections that cannot be filled until the oracle is run
Oracle software version, output-field mapping, daily comparison plots, RMSE and relative errors, harvest-date comparison, pass/fail per metric,
explanation of differences: **not available**.

## To unblock
1. Send the request and obtain written authorization; store the reply as text in `docs/validation/permission/`.
2. Then download release v7.3 into the git-ignored `reference/`, verify its SHA-256 against `docs/evidence/day01/fao_repo_inspection.txt`
   (Windows standalone `4fc7a4a3...e5b`), generate inputs, run, and compare under the unchanged Day 1 tolerances.
