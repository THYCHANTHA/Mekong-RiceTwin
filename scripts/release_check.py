"""Day 19: the automated part of the release checklist (docs/release/RELEASE_CHECKLIST.md).

    backend\\.venv\\Scripts\\python.exe scripts\\release_check.py [--json report.json] [--machine-only]

Machine-checkable items (PASS / FAIL):
  version       one project version everywhere and a CHANGELOG section for it (scripts/version.py)
  notices       THIRD_PARTY_NOTICES.md matches the installed packages and the npm lock (scripts/generate_notices.py; needs the backend venv)
  evidence      every SHA-256 manifest verifies: docs/evidence/dayNN/evidence_hashes.txt, docs/status/evidence_hashes_days01-07.txt, the frozen weather MANIFEST
                (one known, documented Day 1 mismatch is reported as KNOWN, not hidden and not new)
  secrets       no credential-like strings in tracked files (scripts/check_secrets.py)
  restricted    no NIS originals, FAO files or .env files tracked by git
  documents     the release documents exist
  git           working tree clean; no tags
Owner items (BLOCKER until resolved; read from the checklist's own table, never assumed resolved): licence, G4, G9, second machine, CI on GitHub, ...

Exit code: 1 if any machine check FAILs; 2 if all machine checks pass but blockers remain (NOT READY FOR RELEASE); 0 only when nothing blocks.
--machine-only ignores the blockers (for CI): exit 1 on a FAIL, else 0.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import subprocess
import sys
from contextlib import redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

KNOWN_MISMATCHES = {
    # recorded on Day 1 from a working copy whose bytes differed from the committed file; documented in DEVELOPMENT_LOG (Day 10 continuation)
    "docs/evidence/day01/fao_repo_inspection.txt": "Day 1 hash recorded from a working copy that differed from the committed file (DEVELOPMENT_LOG, Day 10 continuation)",
}
REQUIRED_DOCS = ["README.md", "LICENSE", "CHANGELOG.md", "THIRD_PARTY_NOTICES.md", "VERSION", "docs/USER_GUIDE.md", "docs/LIMITATIONS.md", "docs/SETUP_WINDOWS.md",
                 "docs/deployment/DEPLOYMENT_READINESS.md", "docs/release/RELEASE_CHECKLIST.md", "docs/release/VERSIONING.md", "docs/ci/CI.md",
                 "docs/status/RELEASE_READINESS.md", ".env.example"]


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout


def quiet(fn, *args):
    buf = io.StringIO()
    with redirect_stdout(buf):
        code = fn(*args)
    return code, buf.getvalue()


def check_version():
    import version
    code, out = quiet(version.main, ["--check"])
    return ("PASS" if code == 0 else "FAIL"), f"{version.read_version()} everywhere, CHANGELOG section present" if code == 0 else out.strip().splitlines()[-3:]


def check_notices():
    import generate_notices
    try:
        text = generate_notices.render()
    except Exception as exc:  # noqa: BLE001
        return "FAIL", f"could not render: {exc}"
    current = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8") if (ROOT / "THIRD_PARTY_NOTICES.md").exists() else ""
    if "NOT INSTALLED" in text:
        return "FAIL", "run with the backend virtual environment (package metadata missing)"
    return ("PASS", "up to date") if text == current else ("FAIL", "out of date: run scripts/generate_notices.py")


def verify_manifest(manifest: Path, base: Path):
    ok, bad, known, missing = 0, [], [], []
    for line in manifest.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^([0-9a-f]{64}) [ *]?(.+)$", line.strip())
        if not m:
            continue
        digest, rel = m.group(1), m.group(2).strip()
        path = base / rel
        repo_rel = path.resolve().relative_to(ROOT).as_posix()
        if not path.exists():
            missing.append(repo_rel)
            continue
        if hashlib.sha256(path.read_bytes()).hexdigest() == digest:
            ok += 1
        elif repo_rel in KNOWN_MISMATCHES:
            known.append(repo_rel)
        else:
            bad.append(repo_rel)
    return ok, bad, known, missing


def check_evidence():
    manifests = sorted((ROOT / "docs" / "evidence").glob("day*/evidence_hashes.txt"))
    pairs = [(m, m.parent) for m in manifests]
    pairs.append((ROOT / "docs/status/evidence_hashes_days01-07.txt", ROOT))
    weather = ROOT / "data/weather/prey_veng_angkor_tret_2019_2023/MANIFEST.sha256"
    if weather.exists():
        pairs.append((weather, weather.parent))
    total, bad, known, missing = 0, [], [], []
    for m, base in pairs:
        o, b, k, mi = verify_manifest(m, base)
        total += o
        bad += b
        known += k
        missing += mi
    detail = f"{len(pairs)} manifests, {total} files verified"
    if known:
        detail += f"; KNOWN (documented): {', '.join(known)}"
    if bad or missing:
        return "FAIL", f"{detail}; MISMATCH: {bad}; MISSING: {missing}"
    return "PASS", detail


def check_secrets():
    import check_secrets
    code, out = quiet(check_secrets.main)
    return ("PASS" if code == 0 else "FAIL"), out.strip().splitlines()[-1]


def check_restricted():
    tracked = git("ls-files").splitlines()
    hits = [p for p in tracked if p.startswith("data/reference/cambodia_agriculture/raw/") or p.startswith("reference/")
            or re.search(r"(^|/)\.env($|\.)", p) and not p.endswith(".env.example")]
    return ("PASS", f"{len(tracked)} tracked files; no NIS originals, FAO files or .env") if not hits else ("FAIL", f"tracked restricted files: {hits}")


def check_documents():
    missing = [d for d in REQUIRED_DOCS if not (ROOT / d).exists()]
    return ("PASS", f"{len(REQUIRED_DOCS)} documents present") if not missing else ("FAIL", f"missing: {missing}")


def check_git():
    dirty = [ln for ln in git("status", "--porcelain").splitlines() if ln.strip()]
    tags = git("tag", "--list").split()
    branch = git("rev-parse", "--abbrev-ref", "HEAD").strip()
    head = git("rev-parse", "--short", "HEAD").strip()
    problems = []
    if dirty:
        problems.append(f"{len(dirty)} uncommitted change(s)")
    if tags:
        problems.append(f"tags exist: {tags}")
    return ("FAIL", "; ".join(problems) + f" (branch {branch} at {head})") if problems else ("PASS", f"clean; branch {branch} at {head}; no tags")


def owner_blockers():
    """Rows of the checklist's owner table whose status is not 'resolved'."""
    path = ROOT / "docs/release/RELEASE_CHECKLIST.md"
    if not path.exists():
        return [("checklist", "docs/release/RELEASE_CHECKLIST.md missing")]
    rows = []
    in_table = False
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("## 2. Owner decisions and external items"):
            in_table = True
            continue
        if in_table and line.startswith("## "):
            break
        if in_table and line.startswith("| ") and not line.startswith("| #") and not line.startswith("|---"):
            cells = [c.strip() for c in line.strip("|").split("|")]
            if len(cells) >= 3 and not cells[2].lower().startswith("resolved"):
                rows.append((cells[1], cells[2]))
    return rows


def main(argv: list[str]) -> int:
    checks = [("version", check_version), ("notices", check_notices), ("evidence", check_evidence), ("secrets", check_secrets),
              ("restricted", check_restricted), ("documents", check_documents), ("git", check_git)]
    results = []
    for name, fn in checks:
        try:
            status, detail = fn()
        except Exception as exc:  # noqa: BLE001 - a check that crashes is a failed check
            status, detail = "FAIL", f"check crashed: {exc}"
        results.append({"check": name, "status": status, "detail": detail if isinstance(detail, str) else " | ".join(detail)})
        print(f"[{status}] {name}: {results[-1]['detail']}")
    blockers = [] if "--machine-only" in argv else owner_blockers()
    for item, state in blockers:
        print(f"[BLOCKER] {item}: {state}")
    failed = any(r["status"] == "FAIL" for r in results)
    if failed:
        verdict = "MACHINE CHECKS FAILED"
    elif "--machine-only" in argv:  # owner blockers were not evaluated: never say READY here (CI logs must not overstate)
        verdict = "MACHINE CHECKS PASSED (owner blockers not evaluated; run without --machine-only for the release verdict)"
    else:
        verdict = "NOT READY FOR RELEASE (owner blockers)" if blockers else "READY"
    print(f"\nRELEASE CHECK: {verdict}")
    if "--json" in argv:
        Path(argv[argv.index("--json") + 1]).write_text(json.dumps({"verdict": verdict, "checks": results,
                                                                     "blockers": [{"item": i, "status": s} for i, s in blockers]}, indent=2) + "\n", encoding="utf-8")
    return 1 if failed else (2 if blockers else 0)


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
