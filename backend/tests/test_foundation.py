"""Tests for the API and office directory foundation."""

from pathlib import Path
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from alembic.config import Config
from alembic.script import ScriptDirectory
from httpx import ASGITransport, AsyncClient

from api.db import OfficeNotFoundError, database, office_transaction
from api.main import app
from api.settings import Settings

POSTGRES_URL = "postgresql://parking@localhost/parking"
ALEMBIC_CONFIG = Path(__file__).resolve().parents[1] / "alembic.ini"


class HealthTests(IsolatedAsyncioTestCase):
    """Exercise the FastAPI entry point without external services."""

    async def test_public_health_response(self):
        """Feature bf57eed4a4434704bfeca877e146ef76, TASK-001, AC-001.

        Verify the documented API entry point serves public liveness.
        """
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            response = await client.get("/api/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})


class DatabaseTests(IsolatedAsyncioTestCase):
    """Exercise transaction boundaries without a database connection."""

    async def test_database_disposes_engine_on_error(self):
        """Release engine resources if the caller fails."""
        engine = MagicMock()
        engine.dispose = AsyncMock()
        settings = Settings(database_url=POSTGRES_URL)
        with patch("api.db.create_async_engine", return_value=engine) as create:
            with self.assertRaisesRegex(RuntimeError, "caller failed"):
                async with database(settings) as sessions:
                    self.assertIs(sessions.kw["bind"], engine)
                    raise RuntimeError("caller failed")

        create.assert_called_once_with(
            settings.postgres_url(),
            isolation_level="READ COMMITTED",
            hide_parameters=True,
        )
        engine.dispose.assert_awaited_once()

    async def test_office_transaction_locks_before_yielding(self):
        """Acquire the parameterized row lock before exposing the session."""
        office_id = uuid4()
        sessions = MagicMock()
        transaction = sessions.begin.return_value
        session = transaction.__aenter__.return_value
        session.scalar.return_value = office_id

        async with office_transaction(sessions, office_id) as locked_session:
            self.assertIs(locked_session, session)
            session.scalar.assert_awaited_once()
            statement, params = session.scalar.await_args.args
            self.assertIn("FOR UPDATE", str(statement))
            self.assertEqual(params, {"office_id": office_id})

        transaction.__aexit__.assert_awaited_once_with(None, None, None)

    async def test_missing_office_aborts_transaction(self):
        """Raise before yielding and signal failure to the transaction."""
        sessions = MagicMock()
        transaction = sessions.begin.return_value
        transaction.__aenter__.return_value.scalar.return_value = None

        with self.assertRaises(OfficeNotFoundError):
            async with office_transaction(sessions, uuid4()):
                self.fail("A missing office must not yield a transaction")

        transaction.__aexit__.assert_awaited_once()
        self.assertIs(
            transaction.__aexit__.await_args.args[0], OfficeNotFoundError
        )


class SettingsTests(TestCase):
    """Verify configuration errors and PostgreSQL driver selection."""

    def test_postgres_url_uses_psycopg(self):
        """Translate a plain PostgreSQL URL to the configured driver."""
        settings = Settings(database_url=POSTGRES_URL)
        self.assertEqual(
            settings.postgres_url().drivername, "postgresql+psycopg"
        )

    def test_postgres_url_rejects_invalid_configuration(self):
        """Reject missing, malformed, and non-PostgreSQL URLs."""
        with self.assertRaisesRegex(ValueError, "DATABASE_URL is required"):
            Settings(database_url=None).postgres_url()

        for value in ("invalid", "sqlite:///:memory:"):
            with self.subTest(value=value):
                with self.assertRaisesRegex(ValueError, "must be a PostgreSQL"):
                    Settings(database_url=value).postgres_url()


class MigrationTests(TestCase):
    """Verify the baseline revision delegates its DDL to Alembic."""

    def test_baseline_revision_uses_packaged_ddl(self):
        """Load the ordered revision and check its upgrade and downgrade."""
        scripts = ScriptDirectory.from_config(Config(ALEMBIC_CONFIG))
        revision = scripts.get_revision(scripts.get_current_head())
        self.assertEqual(revision.revision, "001_offices")
        self.assertIsNone(revision.down_revision)

        with patch.object(revision.module, "op") as operations:
            revision.module.upgrade()
            execute = operations.get_bind.return_value.exec_driver_sql
            execute.assert_called_once()
            self.assertIn("CREATE TABLE offices", execute.call_args.args[0])

            revision.module.downgrade()
            self.assertEqual(
                [call.args[0] for call in operations.execute.call_args_list],
                [
                    "DROP TABLE offices",
                    "DROP FUNCTION validate_office_time_zone()",
                ],
            )
