"""The CropEngine abstraction: what the rest of RiceTwin may rely on, independent of any third-party package."""
from __future__ import annotations

from typing import Protocol, runtime_checkable

from .models import EngineMetadata, SimulationRequest, SimulationResult, WeatherSeries


@runtime_checkable
class CropEngine(Protocol):
    """A crop-water engine that executes ONE full season and returns an immutable, self-describing result.

    Contract:
      * `metadata()` names the engine and its exact version (never claims to be something it is not).
      * `validate()` raises `InvalidConfigurationError` / `WeatherDataError` and executes nothing.
      * `run()` validates, executes the whole season BEFORE reading any output, and returns a `SimulationResult`
        whose daily arrays share one date index. Outputs the engine cannot provide are absent from the contract,
        never invented. Same inputs -> identical `result_sha256`.
      * No third-party object ever crosses this interface.
    """

    def metadata(self) -> EngineMetadata: ...

    def validate(self, request: SimulationRequest, weather: WeatherSeries) -> None: ...

    def run(self, request: SimulationRequest, weather: WeatherSeries) -> SimulationResult: ...
