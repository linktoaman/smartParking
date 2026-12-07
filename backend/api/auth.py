"""Verify sessions and enforce current employee and Facilities access."""

from dataclasses import dataclass
from hashlib import pbkdf2_hmac, sha256
from secrets import compare_digest, token_urlsafe
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, SecretStr
from starlette.concurrency import run_in_threadpool

SESSION_COOKIE = "__Host-parking_session"
CSRF_HEADER = "X-CSRF-Token"
_SESSION_SECONDS = 3600
_SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}

session_router = APIRouter(prefix="/v1/session", tags=["session"])
demo_router = APIRouter(prefix="/v1/session", tags=["session"])


@dataclass(frozen=True)
class Principal:
    """Represent a verified employee and their current entitlements."""

    employee_id: str
    eligible: bool
    facilities: bool


@dataclass(frozen=True, repr=False)
class DemoAccount:
    """Keep an employee record and a salted password hash."""

    principal: Principal
    salt: bytes
    password_hash: bytes


@dataclass(frozen=True, repr=False)
class _Session:
    employee_id: str
    csrf_token: str
    expires_at: float


class DemoCredentials(BaseModel):
    """Accept only bounded credentials, never client assertions."""

    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=1024)


class Capabilities(BaseModel):
    """Describe UI actions; these are not API authorization claims."""

    employee: bool
    facilities: bool


class SessionResponse(BaseModel):
    """Return verified identity and the token for same-origin mutations."""

    employee_id: str
    capabilities: Capabilities
    csrf_token: str


def hash_password(password: str, salt: bytes) -> bytes:
    """Derive a PBKDF2-SHA256 hash using an account-specific salt."""
    return pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def _token_digest(token: str) -> bytes:
    return sha256(token.encode()).digest()


class DemoIdentity:
    """Hold demo accounts and revocable, expiring sessions in one process."""

    def __init__(self, accounts: dict[str, DemoAccount]) -> None:
        self.accounts = accounts
        self._dummy_account = accounts["demo-employee"]
        self._sessions: dict[bytes, _Session] = {}

    async def verify_credentials(self, data: DemoCredentials) -> Principal:
        """Verify the password without accepting identity claims."""
        employee_id = f"demo-{data.username}"
        account = self.accounts.get(employee_id)
        verifier = account or self._dummy_account
        candidate = await run_in_threadpool(
            hash_password, data.password.get_secret_value(), verifier.salt
        )
        if (
            not compare_digest(candidate, verifier.password_hash)
            or account is None
            or self.accounts.get(employee_id) is not account
        ):
            raise HTTPException(401, "Invalid demo credentials")
        return account.principal

    def issue(self, employee_id: str) -> tuple[str, _Session]:
        """Mint a new opaque session and prune expired entries."""
        now = monotonic()
        self._sessions = {
            key: session
            for key, session in self._sessions.items()
            if session.expires_at > now
        }
        token = token_urlsafe(32)
        session = _Session(
            employee_id, token_urlsafe(32), now + _SESSION_SECONDS
        )
        self._sessions[_token_digest(token)] = session
        return token, session

    def resolve(self, token: str) -> tuple[Principal, _Session]:
        """Re-read the current account rather than trusting stale claims."""
        key = _token_digest(token)
        session = self._sessions.get(key)
        if session is None:
            raise HTTPException(401, "Authentication required")
        if session.expires_at <= monotonic():
            self._sessions.pop(key, None)
            raise HTTPException(401, "Authentication required")
        account = self.accounts.get(session.employee_id)
        if account is None:
            raise HTTPException(401, "Authentication required")
        return account.principal, session

    def revoke(self, token: str) -> None:
        """Invalidate the token on the server, even if copied previously."""
        self._sessions.pop(_token_digest(token), None)


@dataclass(frozen=True, repr=False)
class _VerifiedSession:
    identity: DemoIdentity
    principal: Principal
    token: str
    session: _Session


async def _require_session(request: Request) -> _VerifiedSession:
    identity: DemoIdentity | None = getattr(
        request.app.state, "demo_identity", None
    )
    token = request.cookies.get(SESSION_COOKIE)
    if identity is None or not token:
        raise HTTPException(401, "Authentication required")

    principal, session = identity.resolve(token)
    if request.method not in _SAFE_METHODS and not compare_digest(
        request.headers.get(CSRF_HEADER, "").encode(),
        session.csrf_token.encode(),
    ):
        raise HTTPException(403, "Invalid CSRF token")
    return _VerifiedSession(identity, principal, token, session)


def _check_eligibility(principal: Principal) -> None:
    if not principal.eligible:
        raise HTTPException(403, "Employee is not eligible")


async def require_eligible_employee(
    verified: Annotated[_VerifiedSession, Depends(_require_session)],
) -> Principal:
    """Require a verified, currently eligible employee."""
    _check_eligibility(verified.principal)
    return verified.principal


async def require_facilities(
    principal: Annotated[Principal, Depends(require_eligible_employee)],
) -> Principal:
    """Require an eligible employee with the Facilities entitlement."""
    if not principal.facilities:
        raise HTTPException(403, "Facilities entitlement required")
    return principal


def _session_response(
    principal: Principal, session: _Session
) -> SessionResponse:
    return SessionResponse(
        employee_id=principal.employee_id,
        capabilities=Capabilities(
            employee=True, facilities=principal.facilities
        ),
        csrf_token=session.csrf_token,
    )


@session_router.get(
    "",
    response_model=SessionResponse,
    responses={
        401: {"description": "Sign-in required"},
        403: {"description": "Employee is not eligible"},
    },
)
async def get_session(
    response: Response,
    principal: Annotated[Principal, Depends(require_eligible_employee)],
    verified: Annotated[_VerifiedSession, Depends(_require_session)],
) -> SessionResponse:
    """Return only server-verified identity and capabilities."""
    response.headers["Cache-Control"] = "no-store"
    return _session_response(principal, verified.session)


@demo_router.post(
    "/demo",
    response_model=SessionResponse,
    responses={
        401: {"description": "Invalid demo credentials"},
        403: {"description": "Employee is not eligible"},
        415: {"description": "JSON content type required"},
    },
)
async def sign_in_demo(
    data: DemoCredentials, request: Request, response: Response
) -> SessionResponse:
    """Exchange demo credentials for an opaque cookie session."""
    identity: DemoIdentity | None = getattr(
        request.app.state, "demo_identity", None
    )
    if identity is None:
        raise HTTPException(404, "Not found")
    content_type = request.headers.get("Content-Type", "").partition(";")[0]
    if content_type.strip().lower() != "application/json":
        raise HTTPException(415, "Expected application/json")

    principal = await identity.verify_credentials(data)
    _check_eligibility(principal)
    previous = request.cookies.get(SESSION_COOKIE)
    if previous:
        identity.revoke(previous)

    token, session = identity.issue(principal.employee_id)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=_SESSION_SECONDS,
        path="/",
        secure=True,
        httponly=True,
        samesite="strict",
    )
    response.headers["Cache-Control"] = "no-store"
    return _session_response(principal, session)


@session_router.delete(
    "",
    status_code=204,
    response_class=Response,
    responses={
        401: {"description": "Sign-in required"},
        403: {"description": "Invalid CSRF token"},
    },
)
async def sign_out(
    verified: Annotated[_VerifiedSession, Depends(_require_session)],
) -> Response:
    """Revoke the verified session and remove its browser cookie."""
    verified.identity.revoke(verified.token)
    response = Response(
        status_code=204, headers={"Cache-Control": "no-store"}
    )
    response.delete_cookie(
        SESSION_COOKIE, path="/", secure=True, httponly=True, samesite="strict"
    )
    return response
