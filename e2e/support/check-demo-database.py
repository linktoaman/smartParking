from os import environ

from sqlalchemy.engine import make_url

targets = []
for role in ("MIGRATOR", "SEEDER", "READER"):
    variable = f"PARKING_E2E_DATABASE_{role}_URL"
    try:
        url = make_url(environ[variable])
    except Exception:
        raise SystemExit(f"A valid {variable} is required") from None
    if (
        url.drivername not in {"postgresql", "postgresql+psycopg"}
        or url.host not in {"localhost", "127.0.0.1", "::1"}
        or url.database != "parking_demo"
        or url.query.keys() - {"sslmode", "sslrootcert"}
        or (role != "MIGRATOR" and url.username != f"parking_demo_{role.lower()}")
    ):
        raise SystemExit(f"{variable} must target the disposable loopback parking_demo database with the required role")
    targets.append((url.host, url.port or 5432))

if len(set(targets)) != 1:
    raise SystemExit("The migration, seed and reader connections must target the same disposable database")
