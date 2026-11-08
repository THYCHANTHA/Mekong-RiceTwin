"""Exception hierarchy for the weather pipeline. Every error message is meant to be read by a human."""


class WeatherError(Exception):
    """Base class."""


class RequestValidationError(WeatherError, ValueError):
    """The requested coordinates / dates / parameters are invalid (nothing was sent)."""


class PowerTransientError(WeatherError):
    """Network failure, timeout, HTTP 429 or 5xx persisted after all retries."""


class PowerPermanentError(WeatherError):
    """HTTP 4xx (other than 429) or another failure that will not be retried."""


class PowerResponseError(WeatherError):
    """The server answered, but the body is not a valid POWER daily point response."""


class CacheIntegrityError(WeatherError):
    """A cached raw response does not match its recorded SHA-256 (possible corruption/tampering)."""


class CacheConflictError(WeatherError):
    """Refusing to overwrite an existing raw cache entry with different bytes."""


class WeatherQualityError(WeatherError):
    """Hard quality errors block the requested processing operation."""

    def __init__(self, message: str, report: object | None = None):
        super().__init__(message)
        self.report = report
