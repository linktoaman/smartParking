"""Seed synthetic accounts and a separate demo PostgreSQL database."""

import asyncio
from secrets import token_bytes
from uuid import UUID

from sqlalchemy import text

from api.auth import DemoAccount, Principal, hash_password
from api.db import database, transaction
from api.settings import Settings

DEMO_OFFICES = (
    {
        "id": UUID("2e30c1a9-ba81-4a22-a430-e69414c7440c"),
        "name": "Seattle · Harbor Office",
        "time_zone": "America/Los_Angeles",
    },
    {
        "id": UUID("4c6e5e52-0afa-4866-8583-ecac50c74b1b"),
        "name": "Denver · Union Office",
        "time_zone": "America/Denver",
    },
    {
        "id": UUID("a8c91e26-af00-4356-9cad-cd78af400955"),
        "name": "Boston · Seaport Office",
        "time_zone": "America/New_York",
    },
)
_INSERT_OFFICE = text(
    "INSERT INTO offices (id, name, time_zone) "
    "VALUES (:id, :name, :time_zone) ON CONFLICT (id) DO NOTHING"
)


def seed_accounts(settings: Settings) -> dict[str, DemoAccount]:
    """Build two demo-only accounts with stable synthetic employee IDs."""
    settings.require_demo()
    employee = settings.demo_employee_password
    facilities = settings.demo_facilities_password
    if employee is None or facilities is None:
        raise RuntimeError("Demo credentials are unavailable")

    accounts = {}
    for password, principal in (
        (employee, Principal("demo-employee", True, False)),
        (facilities, Principal("demo-facilities", True, True)),
    ):
        salt = token_bytes(16)
        accounts[principal.employee_id] = DemoAccount(
            principal, salt, hash_password(password.get_secret_value(), salt)
        )
    return accounts


async def seed_offices(settings: Settings) -> None:
    """Insert missing sample offices after the demo database is migrated."""
    url = settings.demo_postgres_url(for_seeding=True)
    async with database(url) as sessions, transaction(sessions) as session:
        await session.execute(_INSERT_OFFICE, list(DEMO_OFFICES))


if __name__ == "__main__":
    asyncio.run(seed_offices(Settings()))
