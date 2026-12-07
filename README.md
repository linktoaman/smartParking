# Smart Parking Slot

This scaffold includes a React preview, a FastAPI liveness endpoint, and a
PostgreSQL office directory. It does not include sign-in or parking operations.

## Setup

Use Python 3.11+ and Node.js 20.19+ (20.x), 22.13+ (22.x), or 24+. Start
each setup block from the repository root.

```sh
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

```sh
cd frontend
npm ci
```

## Migrate PostgreSQL

Use an application-owned PostgreSQL database. From `backend/`, with the
virtual environment active, inject `DATABASE_URL` as a `postgresql://` URL
for the migration role, then run:

```sh
python -m alembic upgrade head
```

Alembic applies `migrations/001_offices.sql` as revision `001_offices`.
It creates an empty `offices` directory with a UUID primary key, nonblank
name, and a time zone checked against PostgreSQL's IANA names. Supply a
stable UUID per office when loading verified inventory; no legacy data is
migrated. On a disposable, empty database, `python -m alembic downgrade base`
reverses the baseline. It drops the directory, so do not use it to roll back
live data.

Parking writes must use `office_transaction` in `backend/api/db.py` before
reading any state that informs the write. It locks the existing office row
until commit or rollback. Keep the transaction short and defer non-database
I/O until after it completes.

## Local Development

In separate terminals, run `python -m uvicorn api.main:app --reload` from
`backend/` (with the virtual environment active) and `npm run dev` from
`frontend/`. Open the URL printed by Vite. Requests to `/api` and `/v1` stay
on that origin and are proxied to `http://127.0.0.1:8000`. To change the
upstream, set `PARKING_API_PROXY_TARGET` when starting Vite.

`GET /api/health` returns `{"status":"ok"}` without credentials or a database
connection. It is a liveness check, not a database readiness check. Set
`API_DOCS_ENABLED=true` to enable FastAPI's `/docs` and `/openapi.json` locally.

## Built Preview And Deployment

For a local build preview, start the API from `backend/` with
`python -m uvicorn api.main:app` (without reload), and run `npm run build`
then `npm run preview` from `frontend/`. Preview uses the same proxy routes.

Do not use Vite as a production server. Serve `frontend/dist/` from the
deployment platform and route `/api` and `/v1` to FastAPI under the same
HTTPS origin. Keep API documentation disabled by default. Use approved
runtime secret injection, TLS and platform encryption, isolated resources,
and a least-privilege runtime database role separate from the migration role.
Remove the migration role's credentials from the runtime environment. The
supported PostgreSQL major and remaining production gates are tracked in
`docs/ard.md`.
