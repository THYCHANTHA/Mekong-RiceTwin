"""Raw-response cache keyed by the canonical request, verified by SHA-256.

Layout:  <root>/<cache_key>/response.raw   (the bytes exactly as received, never re-encoded)
                          /meta.json       (canonical request, retrieval time, sha256, bytes, status, ...)
Rules: raw bytes are stored unchanged; the hash is re-computed on every read; an existing entry is never
overwritten with different bytes.
"""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
from dataclasses import dataclass
from pathlib import Path

from .errors import CacheConflictError, CacheIntegrityError

RAW_NAME = "response.raw"
META_NAME = "meta.json"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def canonical_json(obj: object) -> str:
    """Deterministic JSON used for cache keys (sorted keys, no whitespace)."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def cache_key(canonical_request: dict) -> str:
    return sha256_hex(canonical_json(canonical_request).encode("ascii"))


@dataclass(frozen=True)
class CacheEntry:
    key: str
    raw: bytes
    meta: dict


def _atomic_write(path: Path, data: bytes) -> None:
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


class RawCache:
    def __init__(self, root: str | Path):
        self.root = Path(root)

    def _dir(self, key: str) -> Path:
        return self.root / key

    def get(self, key: str) -> CacheEntry | None:
        d = self._dir(key)
        raw_path, meta_path = d / RAW_NAME, d / META_NAME
        if not raw_path.exists() and not meta_path.exists():
            return None
        if not (raw_path.exists() and meta_path.exists()):
            raise CacheIntegrityError(f"cache entry {key} is incomplete (missing {RAW_NAME} or {META_NAME}) in {d}")
        raw = raw_path.read_bytes()
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        actual = sha256_hex(raw)
        if meta.get("response_sha256") != actual:
            raise CacheIntegrityError(
                f"cache entry {key}: SHA-256 mismatch (recorded {meta.get('response_sha256')}, actual {actual}). "
                f"The file {raw_path} was modified or corrupted; it was NOT used."
            )
        if meta.get("response_bytes") != len(raw):
            raise CacheIntegrityError(f"cache entry {key}: byte length differs from the recorded value")
        if meta.get("cache_key") != key:
            raise CacheIntegrityError(f"cache entry {key}: meta.json belongs to key {meta.get('cache_key')}")
        return CacheEntry(key, raw, meta)

    def put(self, key: str, raw: bytes, meta: dict) -> CacheEntry:
        """Store a new entry. Same bytes already stored -> no-op. Different bytes -> CacheConflictError."""
        digest = sha256_hex(raw)
        existing_dir = self._dir(key)
        if (existing_dir / RAW_NAME).exists():
            prior = self.get(key)  # verifies integrity first
            assert prior is not None
            if prior.meta["response_sha256"] == digest:
                return prior
            raise CacheConflictError(
                f"refusing to overwrite cache entry {key}: stored sha256 {prior.meta['response_sha256']} "
                f"differs from new response sha256 {digest}. Inspect both, then remove the entry manually if intended."
            )
        existing_dir.mkdir(parents=True, exist_ok=True)
        full_meta = dict(meta, cache_key=key, response_sha256=digest, response_bytes=len(raw))
        _atomic_write(existing_dir / RAW_NAME, raw)
        _atomic_write(existing_dir / META_NAME, (json.dumps(full_meta, indent=2, sort_keys=True) + "\n").encode("utf-8"))
        return CacheEntry(key, raw, full_meta)
