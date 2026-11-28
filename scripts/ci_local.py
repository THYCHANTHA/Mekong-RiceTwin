"""Day 18: replay the blocking jobs of .github/workflows/ci.yml on this machine, from the workflow file itself (no hand-copied commands).

    python scripts/ci_local.py [--jobs backend,frontend] [--report path.json]

Each `run:` step is executed the way GitHub Actions runs a `shell: pwsh` step: the script is written to a temporary .ps1 file with
`$ErrorActionPreference = 'stop'` first and `exit $LASTEXITCODE` last, then run with `pwsh -NoProfile -NonInteractive -File`, in the step's working
directory, with the workflow and job `env`. `uses:` steps are not executed; what they would provide is checked instead:
  actions/checkout     -> the current folder is a git working copy (run this in a clean clone to imitate a fresh checkout)
  actions/setup-python -> `python` is the version named in the workflow
  actions/setup-node   -> `node` is the version named in the workflow
  actions/upload-artifact -> the uploaded paths exist
  actions/cache        -> nothing (only a speed-up)
Jobs with an `if:` (the manual browser job) are not replayed. Needs PyYAML in the Python that runs this script (the CI itself does not).
Exit code 0 only if every replayed step succeeded.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

try:
    import yaml
except ImportError:  # pragma: no cover
    sys.exit("ci_local.py needs PyYAML (python -m pip install pyyaml) in the Python that runs it; the CI workflow itself does not need it")

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"


def version_of(cmd: list[str]) -> str:
    try:
        return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout.strip() or subprocess.run(cmd, capture_output=True, text=True).stderr.strip()
    except (OSError, subprocess.CalledProcessError) as exc:
        return f"unavailable ({exc})"


def run_step(script: str, workdir: Path, env: dict[str, str]) -> tuple[int, float]:
    body = "$ErrorActionPreference = 'stop'\n" + script + "\nif ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }\n"
    with tempfile.NamedTemporaryFile("w", suffix=".ps1", delete=False, encoding="utf-8") as f:
        f.write(body)
        path = f.name
    try:
        t0 = time.time()
        code = subprocess.run(["pwsh", "-NoProfile", "-NonInteractive", "-File", path], cwd=workdir, env=env).returncode
        return code, time.time() - t0
    finally:
        os.unlink(path)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", default="backend,frontend")
    ap.add_argument("--report")
    args = ap.parse_args()
    wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    wf_env = {k: str(v) for k, v in (wf.get("env") or {}).items()}
    report = {"workflow": str(WORKFLOW.relative_to(ROOT)).replace("\\", "/"), "root": str(ROOT), "started_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
              "git_head": version_of(["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"]), "jobs": []}
    ok_all = True
    for job_id in args.jobs.split(","):
        job = wf["jobs"][job_id]
        if "if" in job:
            print(f"== job {job_id}: has a condition ({job['if']}), not replayed")
            continue
        job_env = {**os.environ, **wf_env, **{k: str(v) for k, v in (job.get("env") or {}).items()}}
        default_wd = (job.get("defaults", {}).get("run", {}) or {}).get("working-directory", ".")
        steps_out = []
        print(f"\n== job {job_id} ({job.get('name', '')})")
        for i, step in enumerate(job["steps"], start=1):
            name = step.get("name") or step.get("uses") or f"step {i}"
            entry = {"step": i, "name": name}
            if "uses" in step:
                action = step["uses"].split("@")[0]
                if action == "actions/setup-python":
                    have = version_of(["python", "--version"])
                    entry.update(kind="uses", check=f"python is {have}", ok=have.split()[-1].startswith(wf_env["PYTHON_VERSION"]))
                elif action == "actions/setup-node":
                    have = version_of(["node", "--version"])
                    entry.update(kind="uses", check=f"node is {have}", ok=have.lstrip("v") == wf_env["NODE_VERSION"])
                elif action == "actions/checkout":
                    inside = version_of(["git", "-C", str(ROOT), "rev-parse", "--is-inside-work-tree"]) == "true"
                    entry.update(kind="uses", check="git working copy", ok=inside)
                elif action == "actions/upload-artifact":
                    paths = [p.strip() for p in str(step["with"]["path"]).splitlines() if p.strip()]
                    present = [p for p in paths if (ROOT / p).exists()]
                    entry.update(kind="uses", check=f"artifact paths present: {present} of {paths}", ok=bool(present) or step.get("if") == "always()")
                else:
                    entry.update(kind="uses", check="not replayed (speed-up only)", ok=True)
                print(f"  [{'ok' if entry['ok'] else 'FAIL'}] {name}: {entry['check']}")
            else:
                wd = ROOT / step.get("working-directory", default_wd)
                env = {**job_env, **{k: str(v) for k, v in (step.get("env") or {}).items()}}
                print(f"  -> {name}  (in {wd.relative_to(ROOT) if wd != ROOT else '.'})", flush=True)
                code, secs = run_step(step["run"], wd, env)
                entry.update(kind="run", exit_code=code, seconds=round(secs, 1), ok=code == 0)
                print(f"  [{'ok' if code == 0 else 'FAIL'}] {name}  exit={code}  {secs:.1f}s", flush=True)
            ok_all &= bool(entry["ok"])
            steps_out.append(entry)
        report["jobs"].append({"job": job_id, "ok": all(s["ok"] for s in steps_out), "steps": steps_out})
    report["ok"] = ok_all
    report["finished_utc"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if args.report:
        Path(args.report).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"\nCI REPLAY {'PASSED' if ok_all else 'FAILED'}")
    return 0 if ok_all else 1


if __name__ == "__main__":
    raise SystemExit(main())
