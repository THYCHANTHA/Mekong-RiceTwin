"""Source register: what each official dataset is, how it was obtained, its access conditions, and the SHA-256 of every file retrieved.

Original files are kept in `data/reference/cambodia_agriculture/raw/` which is git-ignored: NIS publishes them without a licence and with "all rights reserved",
so they are NOT redistributed. The committed manifest (`SOURCES.json`) holds metadata and hashes only. Registration is write-once: an existing original is never
overwritten; a different file under the same name is an error.
"""
from __future__ import annotations

import hashlib
import json
import shutil
from datetime import date
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Access = Literal["public_download_no_licence_stated", "public_use_microdata_registration_required", "public_report_secondary_source"]


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class SourceFile(_Frozen):
    file_name: str
    url: str
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    size_bytes: int = Field(gt=0)
    retrieved_utc: str
    media_type: str
    committed_to_repository: bool = False  # originals are never committed (licence not stated)


class DataSource(_Frozen):
    source_id: str = Field(pattern=r"^[a-z0-9_]+$")
    publisher: str
    dataset_name: str
    dataset_version: str
    publication_date: str  # as stated by the publisher; "not stated" if absent
    reference_period_start: date | None
    reference_period_end: date | None
    reference_period_note: str
    geographic_coverage: str
    sampling_design: str
    unit_of_analysis: str
    rice_classification: str
    season_classification: str
    yield_definition: str
    measurement_units: str
    moisture_basis: str
    access_conditions: str
    access: Access
    attribution: str
    landing_page: str
    files: tuple[SourceFile, ...] = ()
    limitations: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _period(self) -> "DataSource":
        if self.reference_period_start and self.reference_period_end and self.reference_period_end < self.reference_period_start:
            raise ValueError(f"{self.source_id}: reference period ends before it starts")
        return self


class RegistrationError(ValueError):
    """A source file is missing, altered, or would overwrite a different original."""


def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def preserve_original(src: str | Path, raw_dir: str | Path) -> Path:
    """Copy a downloaded file into the raw store WITHOUT ever overwriting: identical content is accepted, different content under the same name is refused."""
    src, raw_dir = Path(src), Path(raw_dir)
    raw_dir.mkdir(parents=True, exist_ok=True)
    dst = raw_dir / src.name
    if dst.exists():
        if sha256_file(dst) != sha256_file(src):
            raise RegistrationError(f"{dst.name}: a different original is already preserved; refusing to overwrite (store the new version under a new name)")
        return dst
    shutil.copy2(src, dst)
    return dst


def verify_files(source: DataSource, raw_dir: str | Path) -> list[str]:
    """Problems with the locally preserved originals of one source (empty = all present and unaltered)."""
    out = []
    for f in source.files:
        p = Path(raw_dir) / f.file_name
        if not p.exists():
            out.append(f"{f.file_name}: not present locally (download it from {f.url}; originals are not committed)")
            continue
        if p.stat().st_size != f.size_bytes or sha256_file(p) != f.sha256:
            out.append(f"{f.file_name}: content differs from the registered SHA-256 (altered or a newer publication)")
    return out


def load_register(path: str | Path) -> tuple[DataSource, ...]:
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    sources = tuple(DataSource.model_validate(s) for s in data["sources"])
    ids = [s.source_id for s in sources]
    if len(set(ids)) != len(ids):
        raise RegistrationError("duplicate source_id in the register")
    return sources
