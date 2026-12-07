# Smart Parking Slot

This project includes a React preview, a FastAPI liveness endpoint, and a
PostgreSQL office directory protected by demo sign-in. It does not include
production sign-in or parking operations.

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

## Isolated Demo Identity

Provision a separate PostgreSQL instance with a `parking_demo` database. Give
`parking_demo_reader` permission to read offices and `parking_demo_seeder`
permission to read and insert offices. Do not provision these roles or grant
them access in production. Migrate the demo database separately with its own
migration role and `DATABASE_URL` using the migration steps above.

Have the deployment platform set `DEPLOYMENT_ENV=demo` independently of the
`APP_ENV=demo` feature switch. Inject `DEMO_EMPLOYEE_PASSWORD` and
`DEMO_FACILITIES_PASSWORD` through the runtime secret mechanism. Use distinct
randomly generated passwords of 16 to 1024 characters; do not reuse real
employee credentials or commit secrets. The synthetic usernames are `employee`
and `facilities`.

Run `python -m demo.seed` from `backend/` with `DEMO_DATABASE_URL` for the
seeder role. This idempotently inserts the Seattle, Denver, and Boston sample
offices. Start the API with `DEMO_DATABASE_URL` for the reader role instead.
Do not inject `DATABASE_URL` into either demo process. Only `sslmode` and
`sslrootcert` are supported as query parameters on the demo URL.

Serve browser requests under one HTTPS origin. Submit `username` and `password`
as JSON to `POST /v1/session/demo`. `GET /v1/session` returns the verified
`employee_id`, server-derived `capabilities` (`employee` and `facilities`), and
`csrf_token`. The capabilities are for display; the API independently checks
current eligibility and entitlement. `GET /v1/offices` returns a list of
`{id, name, time_zone}` objects to eligible employees. Send `csrf_token` in the
`X-CSRF-Token` header for `DELETE /v1/session`, which returns 204, revokes the
server session, and clears the cookie. Protected requests without a valid
session receive 401; an authenticated but unauthorized request receives 403.

Use one API worker for the demo. Demo password hashes and one-hour sessions
are held in process memory, so restart invalidates all sessions. Keep the demo
access-controlled and rate-limit sign-in at ingress. Never log credentials,
session cookies, or CSRF tokens.

Set `VITE_PARKING_DEMO=true` for the isolated demo frontend. To build demo
assets, run `npm run build -- --mode demo` from `frontend/` with that setting.
Production-mode builds do not display the demo form.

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

Have the deployment platform set `DEPLOYMENT_ENV=production` and set
`APP_ENV=production` for the application. The production classification rejects
an explicit `APP_ENV=demo` request even if demo secrets are supplied. The demo
sign-in route is not registered and the seed command refuses to run. Protected
APIs deny access until company authentication is implemented. Local defaults
also disable demo identity and seeds.

Once an approved company identity adapter is available, set
`VITE_PARKING_COMPANY_SIGN_IN_PATH` to its same-origin entry path when building
the frontend. Until then the sign-in view shows no company sign-in action.
