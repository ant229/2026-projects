"""Checks records from a source and saves them. It doesn't know or care which source it has."""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from psycopg import Connection, Cursor, sql
from pydantic import ValidationError

from touchpad.ingest.records import Meet, Record, Swimmer, Team, explain
from touchpad.ingest.sources import ResultSource
from touchpad.models import DataSource

START_FRESH = (
    "TRUNCATE imports, results, splits, swimmers, meets, teams RESTART IDENTITY"
)
# DATABASE_URL is only in .env, not in the person's shell, so the command has to read it from there.
START_FRESH_COMMAND = (
    f"""uv run --env-file ../.env sh -c 'psql "$DATABASE_URL" -c "{START_FRESH}"'"""
)


class LoadRefused(Exception):
    """The load was stopped on purpose, and nothing was saved. The message says what to do."""


@dataclass(frozen=True)
class Skipped:
    record_id: str
    reason: str


@dataclass(frozen=True)
class LoadReport:
    import_id: int
    saved: int
    skipped: list[Skipped]


def load(source: ResultSource, connection: Connection) -> LoadReport:
    """Save every good record from the source, and report the ones that were skipped.

    Everything is saved in one transaction, or nothing is. If the caller has already begun a
    transaction, the load joins it, and the caller must commit.
    """
    records, skipped = _check(source.records())
    if not records:
        raise LoadRefused(f"No usable records ({len(skipped)} skipped), so nothing was saved.")

    with connection.transaction(), connection.cursor() as cursor:
        # Two loads at once could each miss the other's data in the check below, so take turns.
        # Searches can still read while this is held.
        cursor.execute("LOCK TABLE imports IN EXCLUSIVE MODE")
        _refuse_to_mix(cursor, source.name)
        cursor.execute(
            "INSERT INTO imports (source, region, record_count) VALUES (%s, %s, %s) RETURNING id",
            (source.name, source.region, len(records)),
        )
        import_id = cursor.fetchone()[0]
        _save(cursor, records, import_id)
    return LoadReport(import_id, len(records), skipped)


def _check(raw_records: Iterable[Any]) -> tuple[list[Record], list[Skipped]]:
    good: dict[int, Record] = {}  # by id, so a record sent twice is saved once
    skipped = []
    for position, raw in enumerate(raw_records, start=1):
        try:
            record = Record.model_validate(raw)
        except ValidationError as error:
            record_id = raw.get("id") if isinstance(raw, dict) else None
            label = f"number {position} (no id)" if record_id is None else str(record_id)
            skipped.append(Skipped(label, explain(error)))
        else:
            good[record.id] = record
    return list(good.values()), skipped


def _refuse_to_mix(cursor: Cursor, new_source: DataSource) -> None:
    opposite = "source <> 'sample'" if new_source == "sample" else "source = 'sample'"
    cursor.execute(f"SELECT EXISTS (SELECT FROM imports WHERE {opposite})")
    if cursor.fetchone()[0]:
        held, new = ("real", "sample") if new_source == "sample" else ("sample", "real")
        raise LoadRefused(
            f"This database holds {held} data, so {new} data can't be added to it. "
            f"To start fresh, delete everything in it by running this from backend/, "
            f"then load again:\n{START_FRESH_COMMAND}"
        )


def _save(cursor: Cursor, records: list[Record], import_id: int) -> None:
    def distinct(parts: Iterable[Swimmer | Meet | Team]) -> list[dict]:
        return list({part.id: part.model_dump() for part in parts}.values())

    _upsert(cursor, "teams", distinct(r.team for r in records if r.team))
    _upsert(cursor, "swimmers", distinct(r.swimmer for r in records))
    _upsert(cursor, "meets", distinct(r.meet for r in records))
    _upsert(
        cursor,
        "results",
        [
            {
                **r.model_dump(exclude={"swimmer", "meet", "team", "split"}),
                "swimmer_id": r.swimmer.id,
                "meet_id": r.meet.id,
                "team_id": r.team.id if r.team else None,
                "import_id": import_id,
            }
            for r in records
        ],
        ignore_when_comparing=("import_id",),
    )
    _upsert(
        cursor,
        "splits",
        [
            {"result_id": r.id, **r.split.model_dump()}
            for r in records
            if r.split and r.split.splittimes
        ],
    )


def _upsert(
    cursor: Cursor, table: str, rows: list[dict], ignore_when_comparing: tuple[str, ...] = ()
) -> None:
    """Add new rows and update changed ones. Rows that already match are left alone.

    The first column of a row is its key. Leaving matching rows alone keeps results.import_id
    pointing at the load that last changed the swim.
    """
    if not rows:
        return
    key, *others = rows[0]
    compared = [column for column in others if column not in ignore_when_comparing]

    def columns(names: list[str], prefix: str | None = None) -> sql.Composed:
        return sql.SQL(", ").join(
            sql.Identifier(prefix, name) if prefix else sql.Identifier(name) for name in names
        )

    query = sql.SQL(
        "INSERT INTO {table} ({all}) VALUES ({values}) ON CONFLICT ({key}) DO UPDATE "
        "SET ({others}) = ROW ({new_others}) "
        "WHERE ({old_compared}) IS DISTINCT FROM ({new_compared})"
    ).format(
        table=sql.Identifier(table),
        all=columns([key, *others]),
        values=sql.SQL(", ").join(sql.Placeholder(name) for name in (key, *others)),
        key=sql.Identifier(key),
        others=columns(others),
        new_others=columns(others, "excluded"),
        old_compared=columns(compared, table),
        new_compared=columns(compared, "excluded"),
    )
    cursor.executemany(query, rows)
