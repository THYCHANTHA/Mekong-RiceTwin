import hashlib
import json
import socket

import pytest

from ricetwin.weather.cache import RAW_NAME, META_NAME, RawCache, cache_key, canonical_json, sha256_hex
from ricetwin.weather.errors import CacheConflictError, CacheIntegrityError

RAW = b'{"a": 1,\r\n "b": "\xc3\xa9"}  \n'  # deliberately odd whitespace/CRLF/UTF-8: bytes must survive untouched


def test_offline_guard_blocks_external_addresses():
    s = socket.socket()
    try:
        for addr in (("93.184.216.34", 80), ("power.larc.nasa.gov", 443), ("8.8.8.8", 53)):
            with pytest.raises(RuntimeError, match="NETWORK ACCESS BLOCKED"):
                s.connect(addr)
            with pytest.raises(RuntimeError, match="NETWORK ACCESS BLOCKED"):
                s.connect_ex(addr)
    finally:
        s.close()


def test_offline_guard_leaves_loopback_alone():
    s = socket.socket()
    try:
        # nothing listens on port 9: a real OS-level refusal (not our guard) proves loopback is not blocked
        assert s.connect_ex(("127.0.0.1", 9)) != 0
    finally:
        s.close()


def test_sha256_known_vector():
    assert sha256_hex(b"abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    assert sha256_hex(b"") == hashlib.sha256(b"").hexdigest()


def test_cache_key_is_order_independent_and_sensitive_to_every_field():
    base = {"endpoint": "e", "query": {"a": "1", "b": "2", "time-standard": "LST", "community": "AG"}}
    reordered = {"query": {"community": "AG", "time-standard": "LST", "b": "2", "a": "1"}, "endpoint": "e"}
    assert cache_key(base) == cache_key(reordered)
    assert canonical_json(base) == canonical_json(reordered)
    for field, new in (("time-standard", "UTC"), ("community", "RE"), ("a", "9")):
        changed = {"endpoint": "e", "query": dict(base["query"], **{field: new})}
        assert cache_key(changed) != cache_key(base), field


def test_roundtrip_stores_bytes_exactly_and_records_metadata(tmp_path):
    c = RawCache(tmp_path)
    entry = c.put("k1", RAW, {"retrieved_utc": "2026-11-08T00:00:00+00:00", "query": {"x": "y"}})
    assert (tmp_path / "k1" / RAW_NAME).read_bytes() == RAW  # byte-identical, CRLF and all
    got = c.get("k1")
    assert got.raw == RAW and got.meta["response_sha256"] == hashlib.sha256(RAW).hexdigest()
    assert got.meta["response_bytes"] == len(RAW) and got.meta["cache_key"] == "k1" and got.meta["retrieved_utc"].startswith("2026-11-08")
    assert entry.meta == got.meta
    assert not [p for p in (tmp_path / "k1").iterdir() if p.suffix == ".tmp"]


def test_get_missing_returns_none(tmp_path):
    assert RawCache(tmp_path).get("nope") is None


def test_tampered_raw_is_detected_and_not_returned(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    (tmp_path / "k" / RAW_NAME).write_bytes(RAW + b" ")
    with pytest.raises(CacheIntegrityError, match="SHA-256 mismatch"):
        c.get("k")


def test_single_flipped_bit_detected(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    b = bytearray(RAW)
    b[3] ^= 0x01
    (tmp_path / "k" / RAW_NAME).write_bytes(bytes(b))
    with pytest.raises(CacheIntegrityError):
        c.get("k")


def test_tampered_metadata_hash_detected(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    meta = json.loads((tmp_path / "k" / META_NAME).read_text())
    meta["response_sha256"] = "0" * 64
    (tmp_path / "k" / META_NAME).write_text(json.dumps(meta))
    with pytest.raises(CacheIntegrityError):
        c.get("k")


def test_incomplete_entry_is_an_error(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    (tmp_path / "k" / META_NAME).unlink()
    with pytest.raises(CacheIntegrityError, match="incomplete"):
        c.get("k")


def test_meta_for_another_key_detected(tmp_path):
    c = RawCache(tmp_path)
    c.put("a", RAW, {})
    (tmp_path / "b").mkdir()
    (tmp_path / "b" / RAW_NAME).write_bytes(RAW)
    (tmp_path / "b" / META_NAME).write_bytes((tmp_path / "a" / META_NAME).read_bytes())
    with pytest.raises(CacheIntegrityError, match="belongs to key"):
        c.get("b")


def test_put_same_bytes_twice_is_idempotent_and_keeps_first_timestamp(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {"retrieved_utc": "first"})
    again = c.put("k", RAW, {"retrieved_utc": "second"})
    assert again.meta["retrieved_utc"] == "first"


def test_put_different_bytes_never_overwrites(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    with pytest.raises(CacheConflictError, match="refusing to overwrite"):
        c.put("k", RAW + b"x", {})
    assert c.get("k").raw == RAW  # original evidence intact


def test_put_checks_integrity_of_existing_entry_first(tmp_path):
    c = RawCache(tmp_path)
    c.put("k", RAW, {})
    (tmp_path / "k" / RAW_NAME).write_bytes(b"corrupt")
    with pytest.raises(CacheIntegrityError):
        c.put("k", RAW, {})
