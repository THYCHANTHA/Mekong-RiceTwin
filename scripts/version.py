"""Day 19: one project version for Mekong RiceTwin.

The project version lives in the root file VERSION and is copied into every place that states it:
  backend/pyproject.toml (version), backend/src/ricetwin/__init__.py (__version__, shown by the API: FastAPI app version and GET /api/health),
  frontend/package.json (version) and frontend/package-lock.json (the two copies npm keeps).
It is separate from the interface versions, which change only when an interface changes: the result contract (CONTRACT_VERSION, "1.0.0") and the
API versions ("1") - see docs/release/VERSIONING.md.

    python scripts/version.py              print the version and where it is stated
    python scripts/version.py --check      exit 1 if any place differs from VERSION, if VERSION is not MAJOR.MINOR.PATCH, or if CHANGELOG.md has no section for it
    python scripts/version.py --set 1.0.0  write a new version into every place (then add its CHANGELOG.md section)
Standard library only.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEMVER = re.compile(r"^\d+\.\d+\.\d+$")

# (file, regex with one group around the version, replacement template)
TEXT_PLACES = [
    ("backend/pyproject.toml", re.compile(r'(?m)^version = "([^"]+)"'), 'version = "{v}"'),
    ("backend/src/ricetwin/__init__.py", re.compile(r'(?m)^__version__ = "([^"]+)"'), '__version__ = "{v}"'),
]


def read_version() -> str:
    return (ROOT / "VERSION").read_text(encoding="utf-8").strip()


def stated() -> dict[str, str | None]:
    out: dict[str, str | None] = {"VERSION": read_version()}
    for rel, rx, _ in TEXT_PLACES:
        m = rx.search((ROOT / rel).read_text(encoding="utf-8"))
        out[rel] = m.group(1) if m else None
    pkg = json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))
    out["frontend/package.json"] = pkg.get("version")
    lock = json.loads((ROOT / "frontend/package-lock.json").read_text(encoding="utf-8"))
    out["frontend/package-lock.json (version)"] = lock.get("version")
    out["frontend/package-lock.json (packages[''])"] = lock.get("packages", {}).get("", {}).get("version")
    return out


def changelog_has(version: str) -> bool:
    path = ROOT / "CHANGELOG.md"
    return path.exists() and re.search(rf"(?m)^## \[?{re.escape(version)}\]?", path.read_text(encoding="utf-8")) is not None


def set_version(v: str) -> None:
    if not SEMVER.match(v):
        raise SystemExit(f"not MAJOR.MINOR.PATCH: {v!r}")
    (ROOT / "VERSION").write_text(v + "\n", encoding="utf-8", newline="\n")
    for rel, rx, template in TEXT_PLACES:
        p = ROOT / rel
        text = p.read_text(encoding="utf-8")
        if not rx.search(text):
            raise SystemExit(f"{rel}: version line not found")
        p.write_text(rx.sub(template.format(v=v), text, count=1), encoding="utf-8", newline="\n")
    # JSON files: replace only the version values, keeping npm's formatting byte for byte elsewhere
    pkg = ROOT / "frontend/package.json"
    text = pkg.read_text(encoding="utf-8")
    pkg.write_text(re.sub(r'(?m)^(  "version": )"[^"]+"', rf'\g<1>"{v}"', text, count=1), encoding="utf-8", newline="\n")
    lock = ROOT / "frontend/package-lock.json"
    text = lock.read_text(encoding="utf-8")
    text = re.sub(r'(?m)^(  "version": )"[^"]+"', rf'\g<1>"{v}"', text, count=1)  # top level
    text = re.sub(r'(?s)("packages": \{\s*"": \{\s*"name": "[^"]+",\s*"version": )"[^"]+"', rf'\g<1>"{v}"', text, count=1)
    lock.write_text(text, encoding="utf-8", newline="\n")


def main(argv: list[str]) -> int:
    if "--set" in argv:
        set_version(argv[argv.index("--set") + 1])
    places = stated()
    v = places["VERSION"]
    for where, value in places.items():
        print(f"{'ok  ' if value == v else 'DIFF'} {where}: {value}")
    if "--check" in argv:
        problems = [w for w, val in places.items() if val != v]
        if not SEMVER.match(v or ""):
            problems.append(f"VERSION {v!r} is not MAJOR.MINOR.PATCH")
        if not changelog_has(v):
            problems.append(f"CHANGELOG.md has no section for {v}")
        for p in problems:
            print(f"PROBLEM: {p}")
        print("version check:", "ok" if not problems else "FAILED")
        return 1 if problems else 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
