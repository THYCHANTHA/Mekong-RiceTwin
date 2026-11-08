"""Exceptions raised by the crop-engine layer. Messages are written for humans; nothing is silently corrected."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class FieldError:
    """One problem with one input field."""

    field: str
    message: str

    def __str__(self) -> str:
        return f"{self.field}: {self.message}"


class EngineError(Exception):
    """Base class for all crop-engine errors."""


class InvalidConfigurationError(EngineError, ValueError):
    """The simulation request is invalid or unsupported. Nothing was executed."""

    def __init__(self, errors: list[FieldError]):
        self.errors = list(errors)
        super().__init__("invalid simulation request: " + "; ".join(str(e) for e in self.errors))


class WeatherDataError(EngineError, ValueError):
    """The supplied weather series cannot be used (missing/invalid/non-contiguous data). Nothing is filled or dropped."""

    def __init__(self, errors: list[FieldError]):
        self.errors = list(errors)
        super().__init__("unusable weather data: " + "; ".join(str(e) for e in self.errors))


class UnsupportedEngineVersionError(EngineError):
    """The installed engine package is not the exact version this adapter was verified against."""


class EngineExecutionError(EngineError):
    """The third-party engine raised an exception while running."""


class IncompleteOutputError(EngineError):
    """The engine finished but an expected output is missing or inconsistent (e.g. crop never reached harvest).

    No substitute values are generated."""
