"""Create the office directory and its time zone guard."""

from pathlib import Path

from alembic import op

revision = "001_offices"
down_revision = None

_SQL_PATH = Path(__file__).resolve().parents[1] / "001_offices.sql"


def upgrade() -> None:
    """Apply the first SQL migration in one PostgreSQL transaction."""
    op.get_bind().exec_driver_sql(
        _SQL_PATH.read_text(encoding="utf-8"),
        execution_options={"no_parameters": True},
    )


def downgrade() -> None:
    """Drop the directory and its time zone validation function."""
    op.execute("DROP TABLE offices")
    op.execute("DROP FUNCTION validate_office_time_zone()")
