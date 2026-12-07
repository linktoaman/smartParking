"""Run ordered SQL revisions against the configured PostgreSQL database."""

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from api.settings import Settings

engine = create_engine(
    Settings().postgres_url(), poolclass=NullPool, hide_parameters=True
)
try:
    with engine.connect() as connection:
        context.configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()
finally:
    engine.dispose()
