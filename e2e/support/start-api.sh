set -euo pipefail

mode=$1
port=$2
runtime="$PWD/../e2e/.tmp"
mkdir -p "$runtime"
export PYTHONDONTWRITEBYTECODE=1
unset DATABASE_URL DEMO_DATABASE_URL DEMO_EMPLOYEE_PASSWORD DEMO_FACILITIES_PASSWORD API_DOCS_ENABLED

(
  flock 9
  if [[ ! -x "$runtime/backend-venv/bin/python" ]] || ! cmp -s requirements.txt "$runtime/requirements-installed"; then
    python3 -m venv "$runtime/backend-venv"
    "$runtime/backend-venv/bin/python" -m pip install -r requirements.txt
    cp requirements.txt "$runtime/requirements-installed"
  fi
) 9>"$runtime/backend-install.lock"

python="$runtime/backend-venv/bin/python"
application=api.main:app
if [[ "$mode" == production ]]; then
  export APP_ENV=production DEPLOYMENT_ENV=production
else
  export APP_ENV=demo DEPLOYMENT_ENV=demo
  export DEMO_EMPLOYEE_PASSWORD="$PARKING_E2E_EMPLOYEE_PASSWORD"
  export DEMO_FACILITIES_PASSWORD="$PARKING_E2E_FACILITIES_PASSWORD"
  export DEMO_DATABASE_URL="${PARKING_E2E_DATABASE_READER_URL:-postgresql://parking_demo_reader@127.0.0.1:1/parking_demo}"
  if [[ -n "${PARKING_E2E_DATABASE_READER_URL:-}${PARKING_E2E_DATABASE_SEEDER_URL:-}${PARKING_E2E_DATABASE_MIGRATOR_URL:-}" ]]; then
    "$python" ../e2e/support/check-demo-database.py
    if [[ "$mode" == demo ]]; then
      APP_ENV=local DEPLOYMENT_ENV=local DATABASE_URL="$PARKING_E2E_DATABASE_MIGRATOR_URL" \
        env -u DEMO_DATABASE_URL -u DEMO_EMPLOYEE_PASSWORD -u DEMO_FACILITIES_PASSWORD "$python" -m alembic upgrade head
      DEMO_DATABASE_URL="$PARKING_E2E_DATABASE_SEEDER_URL" "$python" -m demo.seed
    fi
  fi
  if [[ "$mode" == eligibility ]]; then
    export PYTHONPATH="$PWD:$PWD/../e2e/support"
    application=eligibility_app:app
  fi
fi

exec "$python" -m uvicorn "$application" --host 127.0.0.1 --port "$port" --no-access-log
