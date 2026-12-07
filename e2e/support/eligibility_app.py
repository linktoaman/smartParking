from dataclasses import replace

from fastapi import HTTPException, Response

from api.main import app


@app.put("/_e2e/identity/{employee_id}/ineligible", status_code=204, include_in_schema=False)
async def make_ineligible(employee_id: str):
    accounts = app.state.demo_identity.accounts
    if employee_id not in accounts:
        raise HTTPException(404, "Unknown synthetic employee")
    account = accounts[employee_id]
    accounts[employee_id] = replace(account, principal=replace(account.principal, eligible=False))
    return Response(status_code=204)
