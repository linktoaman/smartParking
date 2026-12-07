"""Environment-based settings for the API and migration runner."""

from typing import Literal, Self

from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError


def _parse_postgres_url(secret: SecretStr, setting: str) -> URL:
    try:
        url = make_url(secret.get_secret_value())
    except (ArgumentError, ValueError):
        raise ValueError(f"{setting} must be a PostgreSQL URL") from None
    if url.drivername not in {"postgresql", "postgresql+psycopg"}:
        raise ValueError(f"{setting} must be a PostgreSQL URL")
    return url.set(drivername="postgresql+psycopg")


class Settings(BaseSettings):
    """Keep connection credentials out of settings representations."""

    model_config = SettingsConfigDict(frozen=True, hide_input_in_errors=True)

    app_env: Literal["local", "demo", "production"] = "local"
    deployment_env: Literal["local", "demo", "production"] = "local"
    demo_employee_password: SecretStr | None = None
    demo_facilities_password: SecretStr | None = None
    demo_database_url: SecretStr | None = None
    database_url: SecretStr | None = None
    api_docs_enabled: bool = False

    @model_validator(mode="after")
    def validate_demo_configuration(self) -> Self:
        """Reject demo credentials outside an explicitly isolated demo."""
        employee = self.demo_employee_password
        facilities = self.demo_facilities_password
        if self.app_env != "demo":
            if any(
                secret is not None
                for secret in (employee, facilities, self.demo_database_url)
            ):
                raise ValueError("Demo secrets require APP_ENV=demo")
            return self

        if self.deployment_env != "demo":
            raise ValueError("Demo mode requires DEPLOYMENT_ENV=demo")
        if self.database_url is not None:
            raise ValueError("Demo mode must not receive DATABASE_URL")
        if (
            employee is None
            or facilities is None
            or not 16 <= len(employee.get_secret_value()) <= 1024
            or not 16 <= len(facilities.get_secret_value()) <= 1024
            or employee == facilities
        ):
            raise ValueError("Demo requires two distinct injected passwords")
        return self

    def require_demo(self) -> None:
        """Reject demo operations outside an approved demo deployment."""
        if self.deployment_env != "demo" or self.app_env != "demo":
            raise RuntimeError(
                "Demo operations require DEPLOYMENT_ENV=demo and APP_ENV=demo"
            )

    def postgres_url(self) -> URL:
        """Resolve the configured PostgreSQL URL with the psycopg driver."""
        if self.database_url is None:
            raise ValueError("DATABASE_URL is required for database access")

        return _parse_postgres_url(self.database_url, "DATABASE_URL")

    def demo_postgres_url(self, *, for_seeding: bool = False) -> URL:
        """Require the isolated database and the role for this operation."""
        self.require_demo()
        if self.demo_database_url is None:
            raise ValueError("DEMO_DATABASE_URL is required for demo access")
        url = _parse_postgres_url(self.demo_database_url, "DEMO_DATABASE_URL")
        role = "parking_demo_seeder" if for_seeding else "parking_demo_reader"
        if url.database != "parking_demo" or url.username != role:
            raise ValueError(f"Demo access requires {role} on parking_demo")
        if url.query.keys() - {"sslmode", "sslrootcert"}:
            raise ValueError("Unsupported DEMO_DATABASE_URL query options")
        return url
