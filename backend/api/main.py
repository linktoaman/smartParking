"""FastAPI entry point for Smart Parking Slot."""

from typing import Literal

from fastapi import FastAPI
from pydantic import BaseModel

from .settings import Settings

settings = Settings()
app = FastAPI(
    title="Smart Parking Slot API",
    docs_url="/docs" if settings.api_docs_enabled else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.api_docs_enabled else None,
)


class HealthResponse(BaseModel):
    """Public liveness response with no environmental details."""

    status: Literal["ok"]


@app.get(
    "/api/health",
    response_model=HealthResponse,
    summary="Check API liveness",
    description="Reports API liveness without querying downstream services.",
    tags=["health"],
)
async def health() -> HealthResponse:
    """Return an unauthenticated liveness response."""
    return HealthResponse(status="ok")
