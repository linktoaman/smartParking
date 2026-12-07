"""Tests for the API and office directory foundation."""

from dataclasses import replace
from pathlib import Path
from secrets import token_urlsafe
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import Depends
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from api.auth import CSRF_HEADER, SESSION_COOKIE, require_facilities
from api.db import OfficeNotFoundError, database, office_transaction
from api.main import app, create_app
from api.office_directory import Office
from api.offices import get_office_directory
from api.settings import Settings
from demo.seed import DEMO_OFFICES, seed_accounts, seed_offices

POSTGRES_URL = "postgresql://parking@localhost/parking"
DEMO_READER_URL = "postgresql://parking_demo_reader@localhost/parking_demo"
DEMO_SEEDER_URL = "postgresql://parking_demo_seeder@localhost/parking_demo"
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
        with (
            patch("api.db.create_async_engine", return_value=engine) as create,
            self.assertRaisesRegex(RuntimeError, "caller failed"),
        ):
            async with database(settings.postgres_url()) as sessions:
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
            with (
                self.subTest(value=value),
                self.assertRaisesRegex(ValueError, "must be a PostgreSQL"),
            ):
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


class DemoIdentityTests(IsolatedAsyncioTestCase):
    """Exercise demo identity and directory authorization over ASGI."""

    async def asyncSetUp(self):
        """Start the app with a substitute office-directory operation."""
        self.credentials = {
            "employee": token_urlsafe(24),
            "facilities": token_urlsafe(24),
        }
        self.application = create_app(self._demo_settings())
        self.application.add_api_route(
            "/test/facilities",
            self.facilities_route,
            dependencies=[Depends(require_facilities)],
        )

        self.directory = AsyncMock(
            return_value=[Office.model_validate(row) for row in DEMO_OFFICES]
        )

        async def override_office_directory():
            return await self.directory()

        self.application.dependency_overrides[get_office_directory] = (
            override_office_directory
        )
        self.addCleanup(self.application.dependency_overrides.clear)
        await self.enterAsyncContext(
            self.application.router.lifespan_context(self.application)
        )
        self.client = await self.enterAsyncContext(
            AsyncClient(
                transport=ASGITransport(app=self.application),
                base_url="https://parking.test",
            )
        )

    def _demo_settings(
        self, deployment_env="demo", demo_database_url=DEMO_READER_URL
    ):
        return Settings(
            app_env="demo",
            deployment_env=deployment_env,
            database_url=None,
            demo_database_url=demo_database_url,
            demo_employee_password=self.credentials["employee"],
            demo_facilities_password=self.credentials["facilities"],
        )

    @staticmethod
    async def facilities_route():
        """Probe the reusable Facilities dependency without a feature API."""
        return {"allowed": True}

    async def _login(self, username):
        return await self.client.post(
            "/v1/session/demo",
            json={
                "username": username,
                "password": self.credentials[username],
            },
        )

    async def test_verified_roles_and_office_directory(self):
        """Run bf57eed4a4434704bfeca877e146ef76, TASK-002, AC-002.

        Verify both seeded roles, secure cookies, and exact office fields.
        """
        for username in self.credentials:
            with self.subTest(username=username):
                login = await self._login(username)
                self.assertEqual(login.status_code, 200)
                cookie = login.headers["Set-Cookie"]
                self.assertTrue(cookie.startswith(f"{SESSION_COOKIE}="))
                flags = ("Secure", "HttpOnly", "Path=/", "SameSite=strict")
                for flag in flags:
                    self.assertIn(flag, cookie)
                self.assertNotIn("Domain=", cookie)

                session = await self.client.get("/v1/session")
                self.assertEqual(session.json(), login.json())
                self.assertEqual(
                    session.json()["employee_id"], f"demo-{username}"
                )
                self.assertEqual(
                    session.json()["capabilities"],
                    {"employee": True, "facilities": username == "facilities"},
                )

                offices = await self.client.get("/v1/offices")
                self.assertEqual(offices.status_code, 200)
                entries = offices.json()
                self.assertEqual(
                    [(row["name"], row["time_zone"]) for row in entries],
                    [
                        ("Seattle · Harbor Office", "America/Los_Angeles"),
                        ("Denver · Union Office", "America/Denver"),
                        ("Boston · Seaport Office", "America/New_York"),
                    ],
                )
                for row in entries:
                    self.assertEqual(set(row), {"id", "name", "time_zone"})
                facilities = await self.client.get("/test/facilities")
                self.assertEqual(
                    facilities.status_code,
                    200 if username == "facilities" else 403,
                )
        self.assertEqual(self.directory.await_count, 2)

    async def test_denials_ignore_client_claims_and_recheck_eligibility(self):
        """Run bf57eed4a4434704bfeca877e146ef76, TASK-002, AC-002.

        Verify signed-out, tampered, ineligible, and role-denied requests.
        """
        protected = ("/v1/session", "/v1/offices", "/test/facilities")
        for path in protected:
            response = await self.client.get(path)
            self.assertEqual(response.status_code, 401)
        response = await self.client.get(
            "/v1/offices", headers={"Cookie": f"{SESSION_COOKIE}=forged"}
        )
        self.assertEqual(response.status_code, 401)

        credentials = {
            "username": "employee", "password": self.credentials["employee"]
        }
        response = await self.client.post(
            "/v1/session/demo",
            json={**credentials, "capabilities": {"facilities": True}},
        )
        self.assertEqual(response.status_code, 422)
        self.assertNotIn(credentials["password"], response.text)
        self.assertEqual((await self._login("employee")).status_code, 200)
        response = await self.client.get(
            "/test/facilities",
            params={"facilities": "true", "employee_id": "demo-facilities"},
            headers={"X-Facilities": "true"},
        )
        self.assertEqual(response.status_code, 403)

        self.assertEqual((await self._login("facilities")).status_code, 200)
        accounts = self.application.state.demo_identity.accounts
        facilities = accounts["demo-facilities"]
        accounts["demo-facilities"] = replace(
            facilities,
            principal=replace(facilities.principal, facilities=False),
        )
        response = await self.client.get("/v1/session")
        self.assertFalse(response.json()["capabilities"]["facilities"])
        response = await self.client.get("/test/facilities")
        self.assertEqual(response.status_code, 403)

        accounts["demo-facilities"] = replace(
            facilities, principal=replace(facilities.principal, eligible=False)
        )
        for path in protected:
            response = await self.client.get(path)
            self.assertEqual(response.status_code, 403)
        self.directory.assert_not_awaited()

    async def test_wrong_password_csrf_and_revocation(self):
        """Run bf57eed4a4434704bfeca877e146ef76, TASK-002, AC-002.

        Verify password checks, session-bound CSRF, and cookie revocation.
        """
        invalid = await self.client.post(
            "/v1/session/demo",
            json={
                "username": "employee",
                "password": self.credentials["facilities"],
            },
        )
        self.assertEqual(invalid.status_code, 401)
        self.assertNotIn("Set-Cookie", invalid.headers)

        first = await self._login("facilities")
        login = await self._login("employee")
        self.assertEqual(login.status_code, 200)
        token = self.client.cookies[SESSION_COOKIE]
        for headers in ({}, {CSRF_HEADER: first.json()["csrf_token"]}):
            response = await self.client.delete("/v1/session", headers=headers)
            self.assertEqual(response.status_code, 403)

        signed_out = await self.client.delete(
            "/v1/session", headers={CSRF_HEADER: login.json()["csrf_token"]}
        )
        self.assertEqual(signed_out.status_code, 204)
        self.assertNotIn(SESSION_COOKIE, self.client.cookies)
        response = await self.client.get(
            "/v1/session", headers={"Cookie": f"{SESSION_COOKIE}={token}"}
        )
        self.assertEqual(response.status_code, 401)

    async def test_production_rejects_demo_configuration_and_sessions(self):
        """Run bf57eed4a4434704bfeca877e146ef76, TASK-002, AC-002.

        Verify production cannot start with demo credentials or use seeds.
        """
        with self.assertRaisesRegex(ValidationError, "APP_ENV=demo"):
            Settings(
                app_env="production",
                demo_employee_password=self.credentials["employee"],
                demo_facilities_password=self.credentials["facilities"],
            )
        production = Settings(
            app_env="production",
            deployment_env="production",
            database_url=None,
            demo_database_url=None,
            demo_employee_password=None,
            demo_facilities_password=None,
        )
        with self.assertRaisesRegex(ValidationError, "DEPLOYMENT_ENV=demo"):
            self._demo_settings(deployment_env="production")

        rejected_demo = self._demo_settings(
            demo_database_url=DEMO_SEEDER_URL
        ).model_copy(update={"deployment_env": "production"})
        for settings in (production, rejected_demo):
            with self.assertRaisesRegex(RuntimeError, "DEPLOYMENT_ENV=demo"):
                seed_accounts(settings)
            with self.assertRaisesRegex(RuntimeError, "DEPLOYMENT_ENV=demo"):
                await seed_offices(settings)
        with self.assertRaisesRegex(RuntimeError, "DEPLOYMENT_ENV=demo"):
            create_app(rejected_demo)

        login = await self._login("employee")
        self.assertEqual(login.status_code, 200)
        cookie = self.client.cookies[SESSION_COOKIE]
        application = create_app(production)
        self.assertNotIn("/v1/session/demo", application.openapi()["paths"])
        async with (
            application.router.lifespan_context(application),
            AsyncClient(
                transport=ASGITransport(app=application),
                base_url="https://parking.test",
                headers={"Cookie": f"{SESSION_COOKIE}={cookie}"},
            ) as client,
        ):
            response = await client.post(
                "/v1/session/demo",
                json={
                    "username": "employee",
                    "password": self.credentials["employee"],
                },
            )
            self.assertEqual(response.status_code, 404)
            for path in ("/v1/session", "/v1/offices"):
                response = await client.get(path)
                self.assertEqual(response.status_code, 401)

    async def test_demo_database_roles_are_separate(self):
        """Run bf57eed4a4434704bfeca877e146ef76, TASK-002, AC-002.

        Verify seeds cannot use the runtime role or a non-demo database.
        """
        seeder = self._demo_settings(demo_database_url=DEMO_SEEDER_URL)
        with self.assertRaisesRegex(ValueError, "parking_demo_reader"):
            create_app(seeder)

        for url in (
            DEMO_READER_URL,
            POSTGRES_URL,
            DEMO_SEEDER_URL.replace("/parking_demo", "/parking"),
        ):
            with (
                self.subTest(url=url),
                self.assertRaisesRegex(ValueError, "parking_demo_seeder"),
            ):
                await seed_offices(self._demo_settings(demo_database_url=url))

        redirected_url = f"{DEMO_SEEDER_URL}?dbname=parking"
        with self.assertRaisesRegex(ValueError, "query options"):
            await seed_offices(
                self._demo_settings(demo_database_url=redirected_url)
            )
