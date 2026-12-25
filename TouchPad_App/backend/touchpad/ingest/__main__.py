"""Loads the sample data. Run from backend/:

uv run --env-file ../.env python -m touchpad.ingest
"""

import os
import sys

import psycopg

from touchpad.ingest.loader import LoadRefused, load
from touchpad.ingest.sources import SampleSource


def main() -> int:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        print(
            "DATABASE_URL isn't set. Copy .env.example to .env, then run:\n"
            "  uv run --env-file ../.env python -m touchpad.ingest",
            file=sys.stderr,
        )
        return 1
    try:
        with psycopg.connect(database_url) as connection:
            report = load(SampleSource(), connection)
    except LoadRefused as refusal:
        print(refusal, file=sys.stderr)
        return 1
    except psycopg.Error as error:
        # The full error can quote a swimmer's row, so show only the database's one-line summary.
        summary = error.diag.message_primary or type(error).__name__
        print(f"Database problem, so nothing was saved: {summary}", file=sys.stderr)
        if isinstance(error, psycopg.errors.UndefinedTable):
            print("The database isn't set up yet. Run db/setup.sh first.", file=sys.stderr)
        elif isinstance(error, psycopg.OperationalError):
            print("Check that PostgreSQL is running and DATABASE_URL is right.", file=sys.stderr)
        return 1

    for record in report.skipped:
        print(f"Skipped record {record.record_id}: {record.reason}", file=sys.stderr)
    print(f"Saved {report.saved} records, skipped {len(report.skipped)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
