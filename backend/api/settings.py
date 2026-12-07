"""Environment-based settings for the API and migration runner."""

from pydantic import SecretStr
from pydantic_settings import BaseSettings
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError


class Settings(BaseSettings):
    """Keep connection credentials out of settings representations."""

    database_url: SecretStr | None = None
    api_docs_enabled: bool = False

    def postgres_url(self) -> URL:
        """Resolve the configured PostgreSQL URL with the psycopg driver."""
        if self.database_url is None:
            raise ValueError("DATABASE_URL is required for database access")

        try:
            url = make_url(self.database_url.get_secret_value())
        except (ArgumentError, ValueError):
            raise ValueError("DATABASE_URL must be a PostgreSQL URL") from None
        if url.drivername not in {"postgresql", "postgresql+psycopg"}:
            raise ValueError("DATABASE_URL must be a PostgreSQL URL")

        return url.set(drivername="postgresql+psycopg")
