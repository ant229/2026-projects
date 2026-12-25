"""Every query search runs. The SQL is fixed; anything from a question travels as a parameter."""

from datetime import date, datetime
from typing import NamedTuple

from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from touchpad.models import DataSource, Meet, SearchFilters, SwimResult, Swimmer, Team
from touchpad.search.wording import display_time

SITE = "https://www.swimcloud.com"

# strpos rather than LIKE, so that % and _ are ordinary characters.
SEARCH_SQL = """
WITH matching AS (
    SELECT *,
           CASE %(sort)s::text
                WHEN 'fastest' THEN time_seconds
                WHEN 'most_recent' THEN DATE '1970-01-01' - swim_date
                WHEN 'biggest_drop' THEN -drop_seconds
           END AS sort_key
    FROM swim_results
    WHERE NOT EXISTS (
              SELECT FROM unnest(%(name_words)s::text[]) AS word
              WHERE strpos(lower(swimmer_name), lower(word)) = 0)
      AND (%(team)s::text IS NULL
           OR strpos(lower(team_name), lower(%(team)s::text)) > 0
           OR lower(%(team)s::text) IN (lower(team_abbr), lower(team_code)))
      AND (%(grad_year_min)s::int IS NULL OR grad_year >= %(grad_year_min)s::int)
      AND (%(grad_year_max)s::int IS NULL OR grad_year <= %(grad_year_max)s::int)
      AND (%(time_under)s::numeric IS NULL OR time_seconds < %(time_under)s::numeric)
      AND (%(time_at_least)s::numeric IS NULL OR time_seconds >= %(time_at_least)s::numeric)
      AND (%(date_from)s::date IS NULL OR swim_date >= %(date_from)s::date)
      AND (%(date_to)s::date IS NULL OR swim_date <= %(date_to)s::date)
      AND (%(sort)s::text <> 'biggest_drop' OR drop_seconds > 0)
), one_each AS (
    SELECT DISTINCT ON (swimmer_id) *
    FROM matching
    ORDER BY swimmer_id, sort_key, time_seconds, swim_date, result_id
)
SELECT *, rank() OVER (ORDER BY sort_key) AS rank, count(*) OVER () AS total
FROM one_each
ORDER BY sort_key, time_seconds, swim_date, result_id
LIMIT %(limit)s
"""

LATEST_IMPORT_SQL = "SELECT source, loaded_at FROM imports ORDER BY id DESC LIMIT 1"

SUMMARY_SQL = """
SELECT count(DISTINCT swimmer_id) AS swimmer_count,
       min(swim_date) AS first_swim_date, max(swim_date) AS last_swim_date
FROM swim_results
"""

# Names sharing at least one word with the question. Python then checks the word order.
NAMES_SQL = r"""
SELECT DISTINCT 'swimmer' AS kind, swimmer_name AS name, NULL AS abbr, NULL AS code
FROM swim_results
WHERE regexp_split_to_array(lower(swimmer_name), '[\s-]+') && %(words)s::text[]
UNION ALL
SELECT DISTINCT 'team', team_name, team_abbr, team_code
FROM swim_results
WHERE regexp_split_to_array(lower(team_name), '[\s-]+') && %(words)s::text[]
   OR lower(team_abbr) = ANY (%(words)s::text[])
   OR lower(team_code) = ANY (%(words)s::text[])
"""


class NoData(Exception):
    """The database is reachable, but nothing has been loaded into it."""


class TeamName(NamedTuple):
    name: str
    abbr: str
    code: str


class KnownNames(NamedTuple):
    swimmers: list[str]
    teams: list[TeamName]


class Summary(NamedTuple):
    data_source: DataSource
    loaded_at: datetime
    swimmer_count: int
    first_swim_date: date
    last_swim_date: date


def _link(path: str | None) -> str | None:
    return SITE + path if path else None


def _to_result(row: dict) -> SwimResult:
    drop, points = row["drop_seconds"], row["points"]
    return SwimResult(
        result_id=row["result_id"],
        rank=row["rank"],
        swimmer=Swimmer(
            id=row["swimmer_id"],
            name=row["swimmer_name"],
            grad_year=row["grad_year"],
            url=_link(row["swimmer_path"]),
        ),
        team=None if row["team_id"] is None else Team(id=row["team_id"], name=row["team_name"]),
        meet=Meet(id=row["meet_id"], name=row["meet_name"], url=_link(row["meet_path"])),
        swim_date=row["swim_date"],
        time_seconds=float(row["time_seconds"]),
        time_display=display_time(float(row["time_seconds"])),
        drop_seconds=None if drop is None else float(drop),
        points=None if points is None else float(points),
    )


class SwimDatabase:
    def __init__(self, pool: ConnectionPool):
        self._pool = pool

    def _rows(self, sql: str, params: dict | None = None) -> list[dict]:
        with self._pool.connection() as connection:
            with connection.cursor(row_factory=dict_row) as cursor:
                return cursor.execute(sql, params).fetchall()

    def _latest_import(self) -> dict:
        rows = self._rows(LATEST_IMPORT_SQL)
        if not rows:
            raise NoData
        return rows[0]

    def data_source(self) -> DataSource:
        return self._latest_import()["source"]

    def search(self, filters: SearchFilters) -> tuple[int, list[SwimResult]]:
        """Return how many swimmers match, and the results to show."""
        params = filters.model_dump(exclude={"swimmer_name"})
        params["name_words"] = (filters.swimmer_name or "").split()
        rows = self._rows(SEARCH_SQL, params)
        return (rows[0]["total"] if rows else 0), [_to_result(row) for row in rows]

    def summary(self) -> Summary:
        latest, counts = self._latest_import(), self._rows(SUMMARY_SQL)[0]
        if not counts["swimmer_count"]:
            raise NoData
        return Summary(data_source=latest["source"], loaded_at=latest["loaded_at"], **counts)

    def names_sharing(self, words: list[str]) -> KnownNames:
        """Return the swimmers and teams whose names contain any of these lower-case words."""
        rows = self._rows(NAMES_SQL, {"words": words})
        return KnownNames(
            swimmers=[r["name"] for r in rows if r["kind"] == "swimmer"],
            teams=[TeamName(r["name"], r["abbr"], r["code"]) for r in rows if r["kind"] == "team"],
        )
