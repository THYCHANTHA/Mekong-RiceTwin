"""Record real API responses as TEST DATA for the front end:
  * the local scientific source (documented NORMAL configuration): real AquaCrop-OSPy 3.1.0 adapter output, and
  * the synthetic demonstration, exactly as the API serves it.

They are captured through the real HTTP API and used only by Vitest (nothing in the app imports them, so they are not in the production bundle), to prove that the
front end maps ACTUAL engine output (whose shape differs from the synthetic fixture) and the server's real provenance. They contain only numbers produced by
running the pip-installed package; no AquaCrop source code.

    python backend/scripts/generate_recorded_result.py [--check]

--check compares result_sha256 and simulation_id with a fresh run (the files also hold run-specific timestamps, so bytes are not compared).
"""
from __future__ import annotations

import json
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
warnings.filterwarnings("ignore")
from fastapi.testclient import TestClient  # noqa: E402

from ricetwin.api.app import create_app  # noqa: E402

OUT_DIR = ROOT / "frontend" / "src" / "test-data"
NL = "\n"
# name -> request body. Both are recorded through the real HTTP API.
RECORDINGS = {
    "ospy_normal_2021_envelope": ("/api/simulations", {"source": "local_scientific", "scenario": "normal"}),
    "synthetic_demo_envelope": ("/api/simulations", {"source": "synthetic_demonstration"}),
    "comparison_report": ("/api/comparisons", {}),
}
NOTES = {
    "ospy_normal_2021_envelope": "Real AquaCrop-OSPy 3.1.0 adapter output (documented NORMAL configuration, frozen NASA POWER weather 2021, PaddyRice). TEST DATA ONLY: not imported by the app. Provisional, not calibrated, not validated for Cambodia.",
    "synthetic_demo_envelope": "The synthetic demonstration season as served by the API. SYNTHETIC: not engine output, not measured. TEST DATA ONLY: not imported by the app.",
    "comparison_report": "Real AquaCrop-OSPy 3.1.0 scenario comparison (NORMAL, DROUGHT, EXCESS WATER; controlled synthetic stress tests of the 2021 weather; default illustrative economics). TEST DATA ONLY: not imported by the app. Provisional, not calibrated.",
}


def fetch(client: TestClient, path: str, body: dict) -> dict:
    r = client.post(path, json=body)
    r.raise_for_status()
    return r.json()


def main() -> int:
    client = TestClient(create_app(), client=("127.0.0.1", 50000))
    check = "--check" in sys.argv
    ok = True
    for name, (path, body) in RECORDINGS.items():
        env = fetch(client, path, body)
        is_report = "report_sha256" in env
        ident = env["comparison_id"] if is_report else env["simulation_id"]
        digest = env["report_sha256"] if is_report else env["result"]["result_sha256"]
        out, manifest = OUT_DIR / f"{name}.json", OUT_DIR / f"{name}.manifest.json"
        if check:
            old = json.loads(out.read_text(encoding="utf-8"))
            old_digest = old["report_sha256"] if is_report else old["result"]["result_sha256"]
            old_ident = old["comparison_id"] if is_report else old["simulation_id"]
            same = old_digest == digest and old_ident == ident
            print(name, "matches a fresh run:", same)
            ok = ok and same
            continue
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(env, separators=(",", ":"), ensure_ascii=True) + NL, encoding="ascii", newline=NL)
        meta = {
            "kind": "RECORDED_API_RESPONSE_FOR_TESTS",
            "note": NOTES[name],
            "request": body,
            "simulation_id" if not is_report else "comparison_id": ident,
            "result_sha256" if not is_report else "report_sha256": digest,
            "engine": (f'{env["provenance"]["engine_name"]} {env["provenance"]["engine_version"]}' if not is_report else f'{env["manifest"]["engine_name"]} {env["manifest"]["engine_version"]}'),
            "generated_by": "backend/scripts/generate_recorded_result.py",
        }
        manifest.write_text(json.dumps(meta, indent=2) + NL, encoding="ascii", newline=NL)
        print("written", out.name, ident)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
