"""Regenerate the committed SYNTHETIC demonstration season (and its manifest). Deterministic: running it twice gives identical bytes.

    python backend/scripts/generate_synthetic_fixture.py [--check]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.synthetic import demo_season as ds  # noqa: E402

OUT = ROOT / "frontend" / "src" / "fixtures"


def main() -> int:
    r = ds.build()
    text = ds.to_json_text(r)
    man = json.dumps(ds.manifest(r, text), indent=2) + "\n"
    if "--check" in sys.argv:
        ok = (OUT / "synthetic_demo_season_v1.json").read_text(encoding="ascii") == text and (OUT / "synthetic_demo_season_v1.manifest.json").read_text(encoding="ascii") == man
        print("fixture matches generator:", ok)
        return 0 if ok else 1
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "synthetic_demo_season_v1.json").write_text(text, encoding="ascii", newline="\n")
    (OUT / "synthetic_demo_season_v1.manifest.json").write_text(man, encoding="ascii", newline="\n")
    print("written", len(text), "bytes; result_sha256", r.result_sha256)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
