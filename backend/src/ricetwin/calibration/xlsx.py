"""Minimal, dependency-free reader for .xlsx workbooks (Office Open XML = a zip of XML parts). Read-only; values only (no formulas, no styles).

Used for the published NIS CAS tabulation workbooks so that no new package enters the project lock. Cell values are returned as the strings stored in the
file (shared strings resolved); numeric conversion is left to the caller, which must validate it.
"""
from __future__ import annotations

import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

_NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
_M = "{%s}" % _NS["m"]
_COL = re.compile(r"([A-Z]+)")


class WorkbookError(ValueError):
    """The file is not a readable .xlsx workbook or lacks a requested sheet."""


@dataclass(frozen=True)
class Row:
    number: int  # 1-based row number as in the spreadsheet
    cells: dict[str, str]  # column letter -> value (non-empty cells only)

    def get(self, col: str) -> str | None:
        return self.cells.get(col)


class Workbook:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        try:
            self._z = zipfile.ZipFile(self.path)
            self._shared = self._shared_strings()
            self._sheets = self._sheet_parts()
        except (zipfile.BadZipFile, KeyError, ET.ParseError) as exc:
            raise WorkbookError(f"{self.path.name}: not a readable .xlsx workbook ({type(exc).__name__}: {exc})") from exc

    def _shared_strings(self) -> list[str]:
        if "xl/sharedStrings.xml" not in self._z.namelist():
            return []
        root = ET.fromstring(self._z.read("xl/sharedStrings.xml"))
        return ["".join(t.text or "" for t in si.iter(_M + "t")) for si in root.findall("m:si", _NS)]

    def _sheet_parts(self) -> dict[str, str]:
        wb = ET.fromstring(self._z.read("xl/workbook.xml"))
        rels = ET.fromstring(self._z.read("xl/_rels/workbook.xml.rels"))
        target = {r.get("Id"): r.get("Target") for r in rels}
        out = {}
        for s in wb.find("m:sheets", _NS):
            t = target[s.get("{%s}id" % _NS["r"])].lstrip("/")
            out[s.get("name")] = t if t.startswith("xl/") else "xl/" + t
        return out

    @property
    def sheet_names(self) -> list[str]:
        return list(self._sheets)

    def rows(self, sheet: str) -> Iterator[Row]:
        if sheet not in self._sheets:
            raise WorkbookError(f"{self.path.name}: no sheet {sheet!r} (sheets: {', '.join(self._sheets)})")
        root = ET.fromstring(self._z.read(self._sheets[sheet]))
        for row in root.iter(_M + "row"):
            cells: dict[str, str] = {}
            for c in row.findall("m:c", _NS):
                col = _COL.match(c.get("r")).group(1)
                v = c.find("m:v", _NS)
                kind = c.get("t")
                if kind == "s" and v is not None:
                    val = self._shared[int(v.text)]
                elif kind == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter(_M + "t"))
                else:
                    val = v.text if v is not None else None
                if val is not None and val != "":
                    cells[col] = val
            if cells:
                yield Row(int(row.get("r")), cells)
