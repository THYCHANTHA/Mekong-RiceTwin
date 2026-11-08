"""FastAPI application factory. Day 2: health endpoint only (no agricultural logic)."""
from fastapi import FastAPI
from pydantic import BaseModel

SERVICE_NAME = "mekong-rice-twin-api"


class HealthResponse(BaseModel):
    status: str
    service: str


def create_app() -> FastAPI:
    app = FastAPI(title="Mekong RiceTwin API", version="0.0.1")

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        return HealthResponse(status="ok", service=SERVICE_NAME)

    return app


app = create_app()
