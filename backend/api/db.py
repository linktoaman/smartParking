"""PostgreSQL transaction helpers for office-scoped state."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from .settings import Settings

_LOCK_OFFICE = text("SELECT id FROM offices WHERE id = :office_id FOR UPDATE")


class OfficeNotFoundError(LookupError):
    """An office-scoped transaction could not lock an existing office."""


@asynccontextmanager
async def database(
    settings: Settings,
) -> AsyncIterator[async_sessionmaker[AsyncSession]]:
    """Own a session factory and dispose of its engine at shutdown."""
    engine = create_async_engine(
        settings.postgres_url(),
        isolation_level="READ COMMITTED",
        hide_parameters=True,
    )
    try:
        yield async_sessionmaker(engine, expire_on_commit=False)
    finally:
        await engine.dispose()


@asynccontextmanager
async def transaction(
    sessions: async_sessionmaker[AsyncSession],
) -> AsyncIterator[AsyncSession]:
    """Commit on success or roll back on error, then close the session."""
    async with sessions.begin() as session:
        yield session


@asynccontextmanager
async def office_transaction(
    sessions: async_sessionmaker[AsyncSession],
    office_id: UUID,
) -> AsyncIterator[AsyncSession]:
    """Lock the office before yielding a transaction for parking writes.

    Only perform database I/O while the lock is held. Keep the office ID
    stable and let this context control commit and rollback.
    """
    async with transaction(sessions) as session:
        locked_id = await session.scalar(_LOCK_OFFICE, {"office_id": office_id})
        if locked_id is None:
            raise OfficeNotFoundError("Office does not exist")
        yield session
