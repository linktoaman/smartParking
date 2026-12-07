"""Read the verified office directory from PostgreSQL."""

from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

_DIRECTORY_QUERY = text(
    "SELECT id, name, time_zone FROM offices ORDER BY name, id"
)


class Office(BaseModel):
    """Public fields of a verified office directory entry."""

    id: UUID
    name: str
    time_zone: str


async def read_office_directory(
    sessions: async_sessionmaker[AsyncSession],
) -> list[Office]:
    """Load directory entries without acquiring a parking write lock."""
    async with sessions() as session:
        result = await session.execute(_DIRECTORY_QUERY)
        return [Office.model_validate(row) for row in result.mappings()]
