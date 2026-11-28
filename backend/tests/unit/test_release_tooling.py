"""Day 19: the release tooling in scripts/ (version, secret scan, release check) behaves as documented and can fail."""
import hashlib
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts"))

import check_secrets  # noqa: E402
import release_check  # noqa: E402
import version  # noqa: E402


def test_one_project_version_everywhere_and_a_changelog_section():
    places = version.stated()
    assert len(set(places.values())) == 1, places
    assert version.SEMVER.match(places["VERSION"])
    assert version.changelog_has(places["VERSION"])


def test_the_api_reports_the_project_version():
    from ricetwin import __version__
    from ricetwin.api.app import app

    assert __version__ == version.read_version() == app.version


# The credential shapes are assembled from pieces so that this file itself does not trip the repository's secret scan.
@pytest.mark.parametrize("line", [
    "-----BEGIN RSA " + "PRIVATE KEY-----",
    "aws = 'AKIA" + "ABCDEFGHIJKLMNOP'",
    "token: ghp_" + "a" * 36,
    "pass" + 'word = "correct-horse-battery-staple"',
    "API" + "_KEY='0123456789abcdef0123'",
    "xox" + "b-1234567890-abcdefghij",
])
def test_secret_scan_finds_credential_shapes(line):
    assert check_secrets.scan_text(line)


@pytest.mark.parametrize("line", [
    "RICETWIN_ACCESS_TOKEN=",
    "token = os.environ.get('RICETWIN_ACCESS_TOKEN')",
    "password = ''",
    'password = "correct-horse-battery-staple"  # secret-scan: allow',
    "the word secret in prose",
])
def test_secret_scan_ignores_placeholders_and_allowed_lines(line):
    assert check_secrets.scan_text(line) == []


def test_manifest_verification_detects_changes_and_missing_files(tmp_path, monkeypatch):
    monkeypatch.setattr(release_check, "ROOT", tmp_path)
    (tmp_path / "a.txt").write_bytes(b"alpha")
    (tmp_path / "b.txt").write_bytes(b"beta")
    good = hashlib.sha256(b"alpha").hexdigest()
    stale = hashlib.sha256(b"old beta").hexdigest()
    manifest = tmp_path / "m.txt"
    manifest.write_text(f"{good} *a.txt\n{stale} *b.txt\n{good} *gone.txt\n", encoding="utf-8")
    ok, bad, known, missing = release_check.verify_manifest(manifest, tmp_path)
    assert (ok, bad, known, missing) == (1, ["b.txt"], [], ["gone.txt"])


def test_owner_blockers_are_read_from_the_checklist_and_resolved_rows_are_dropped(tmp_path, monkeypatch):
    (tmp_path / "docs/release").mkdir(parents=True)
    (tmp_path / "docs/release/RELEASE_CHECKLIST.md").write_text(
        "## 2. Owner decisions and external items\n\n| # | Item | Status | Evidence |\n|---|---|---|---|\n"
        "| 1 | Licence | open: owner | x |\n| 2 | Chart text | resolved on Day 19 | y |\n\n## 3. Other\n| 9 | not part | open | z |\n", encoding="utf-8")
    monkeypatch.setattr(release_check, "ROOT", tmp_path)
    assert release_check.owner_blockers() == [("Licence", "open: owner")]


def test_the_real_checklist_is_parsed_and_lists_the_open_aquacrop_licence_question():
    # Day 20: the project licence (MIT) and possibly G9 were resolved; the AquaCrop-OSPy licence question stays open until its maintainers answer
    items = [i for i, _ in release_check.owner_blockers()]
    assert any("AquaCrop-OSPy" in i for i in items)
    assert not any(i.startswith("Project licence") for i in items)


def test_machine_only_mode_never_claims_ready(monkeypatch, capsys):
    for name in ("check_version", "check_notices", "check_evidence", "check_secrets", "check_restricted", "check_documents", "check_git"):
        monkeypatch.setattr(release_check, name, lambda: ("PASS", "stubbed"))
    assert release_check.main(["--machine-only"]) == 0
    out = capsys.readouterr().out
    assert "RELEASE CHECK: MACHINE CHECKS PASSED (owner blockers not evaluated" in out and "RELEASE CHECK: READY" not in out
    assert release_check.main([]) == 2  # the real checklist still has open owner items
    assert "NOT READY FOR RELEASE" in capsys.readouterr().out