"""Day 18: fail if a tracked file looks like it contains a credential. Standard library only; used by CI and runnable locally:

    python scripts/check_secrets.py            (exit 0: nothing found, 1: possible secrets, listed with file and line)

It scans the files git tracks (so ignored files such as .env are not scanned, and are not committed either). Patterns cover the common formats of private
keys and cloud / code-hosting tokens, plus generic `password = "..."`-style assignments with a long literal value. A finding is a reason to look, not proof.
To accept a deliberate, harmless match (for example a documented placeholder), put `secret-scan: allow` on the same line.
"""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = {
    "private key block": re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----"),
    "AWS access key id": re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),
    "GitHub token": re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b"),
    "Slack token": re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}\b"),
    "Google API key": re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b"),
    "Anthropic / OpenAI style key": re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_\-]{32,}\b"),
    "generic secret assignment": re.compile(
        r"""(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\b\s*[:=]\s*["']([^"'\s]{16,})["']"""),
}
# Lock files hold registry hashes (long base64 strings) and evidence folders hold recorded tool output; neither is written by hand.
SKIP_SUFFIXES = (".lock", "package-lock.json", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".xlsx", ".xls", ".zip", ".parquet", ".npz", ".glb")
SKIP_PREFIXES = ("docs/evidence/",)
ALLOW_MARK = "secret-scan: allow"


def tracked_files() -> list[str]:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
    return [p for p in out.decode("utf-8").split("\0") if p]


def scan_text(text: str) -> list[tuple[int, str]]:
    hits = []
    for number, line in enumerate(text.splitlines(), start=1):
        if ALLOW_MARK in line:
            continue
        for name, pattern in PATTERNS.items():
            if pattern.search(line):
                hits.append((number, name))
    return hits


def main() -> int:
    findings = []
    files = [p for p in tracked_files() if not p.endswith(SKIP_SUFFIXES) and not p.startswith(SKIP_PREFIXES)]
    for rel in files:
        path = ROOT / rel
        try:
            data = path.read_bytes()
        except OSError:
            continue
        if b"\0" in data[:4096]:  # binary
            continue
        for number, name in scan_text(data.decode("utf-8", errors="replace")):
            findings.append(f"{rel}:{number}: {name}")
    for f in findings:
        print(f"POSSIBLE SECRET  {f}")
    print(f"secret scan: {len(files)} tracked text files checked, {len(findings)} possible secret(s)")
    return 1 if findings else 0


if __name__ == "__main__":
    raise SystemExit(main())
