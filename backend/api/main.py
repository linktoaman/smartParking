"""FastAPI entry point for Smart Parking Slot."""

from collections.abc import AsyncIterator
from contextlib import AsyncExitStack, asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from api.auth import DemoIdentity, demo_router, session_router
from api.db import database
from api.offices import router as offices_router
from api.settings import Settings
from demo.seed import seed_accounts


class HealthResponse(BaseModel):
    """Public liveness response with no environmental details."""

    status: Literal["ok"]


async def health() -> HealthResponse:
    """Return an unauthenticated liveness response."""
    return HealthResponse(status="ok")


async def _redact_validation_error(
    _request: Request, error: RequestValidationError
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "detail": [
                {key: detail[key] for key in ("type", "loc", "msg")}
                for detail in error.errors()
            ],
        },
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Configure the API without enabling demo identity by default."""
    config = settings if settings is not None else Settings()
    demo_enabled = config.app_env == "demo"
    if demo_enabled:
        database_url = config.demo_postgres_url()
    else:
        database_url = (
            config.postgres_url() if config.database_url is not None else None
        )

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        async with AsyncExitStack() as stack:
            if database_url is not None:
                sessions = await stack.enter_async_context(
                    database(database_url)
                )
                application.state.office_sessions = sessions
            try:
                if demo_enabled:
                    accounts = await run_in_threadpool(seed_accounts, config)
                    application.state.demo_identity = DemoIdentity(accounts)
                yield
            finally:
                application.state.demo_identity = None
                application.state.office_sessions = None

    application = FastAPI(
        title="Smart Parking Slot API",
        docs_url="/docs" if config.api_docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.api_docs_enabled else None,
        lifespan=lifespan,
    )
    application.add_exception_handler(
        RequestValidationError, _redact_validation_error
    )
    application.add_api_route(
        "/api/health",
        health,
        methods=["GET"],
        response_model=HealthResponse,
        summary="Check API liveness",
        description="Reports liveness without querying downstream services.",
        tags=["health"],
    )
    application.include_router(session_router)
    application.include_router(offices_router)
    if demo_enabled:
        application.include_router(demo_router)
    return application


app = create_app()
