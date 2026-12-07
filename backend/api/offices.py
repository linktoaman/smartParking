"""Expose the PostgreSQL office directory to eligible employees."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response

from api.auth import require_eligible_employee
from api.office_directory import Office, read_office_directory

router = APIRouter(prefix="/v1/offices", tags=["offices"])


async def get_office_directory(request: Request) -> list[Office]:
    """Load the directory using the application's configured database."""
    sessions = getattr(request.app.state, "office_sessions", None)
    if sessions is None:
        raise HTTPException(503, "Office directory unavailable")
    return await read_office_directory(sessions)


@router.get(
    "",
    response_model=list[Office],
    dependencies=[Depends(require_eligible_employee)],
    responses={
        401: {"description": "Sign-in required"},
        403: {"description": "Employee is not eligible"},
        503: {"description": "Office directory unavailable"},
    },
)
async def list_offices(
    response: Response,
    directory: Annotated[list[Office], Depends(get_office_directory)],
) -> list[Office]:
    """Read only directory fields, without opening a parking write lock."""
    response.headers["Cache-Control"] = "no-store"
    return directory
