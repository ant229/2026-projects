"""Checks each "done when" line of ticket TP-1."""

import copy

import psycopg
import pytest

from touchpad.ingest import __main__ as command
from touchpad.ingest.loader import START_FRESH, LoadRefused, load
from touchpad.ingest.sources import SAMPLE_FILE, SampleSource

TABLES = {
    "teams": "*",
    "swimmers": "*",
    "meets": "*",
    "results": "*",
    "splits": "*",
    "imports": "id, source, region, record_count",  # not loaded_at, which always differs
}
SAMPLE = list(SampleSource().records())


class MadeUpSource:
    """A second source: a coach's flat spreadsheet rows, turned into the agreed shape."""

    name = "swimcloud_api"
    region = "lsc_VA"

    def __init__(self, rows=((1, "Test Swimmer", "121.5"),)):
        self.rows = rows

    def records(self):
        for number, swimmer, time in self.rows:
            first, last = swimmer.split()
            yield {
                "id": number, "eventgender": "M", "eventdistance": 200, "eventstroke": "3",
                "eventcourse": "Y", "eventtime": time, "dateofswim": "2026-12-12",
                "legal": True, "isValid": True, "unexpected": {"extra": "field"},
                "swimmer": {"id": number, "display_name": swimmer, "first_name": first,
                            "last_name": last, "gender": "M", "zipcode": "00000"},
                "meet": {"id": 1, "name": "Test Meet", "startdate": "2026-12-12",
                         "enddate": "2026-12-12"},
            }


class Records:
    """A sample source that returns exactly the records it is given."""

    name = "sample"
    region = "lsc_VA"

    def __init__(self, *records):
        self._records = records

    def records(self):
        return self._records


def contents(connection):
    return {
        table: connection.execute(f"SELECT {columns} FROM {table} ORDER BY 1").fetchall()
        for table, columns in TABLES.items()
    }


def changed(record, **changes):
    """Copy a record with some fields replaced. Use part__field for a nested one."""
    record = copy.deepcopy(record)
    for name, value in changes.items():
        *parts, field = name.split("__")
        target = record
        for part in parts:
            target = target[part]
        target[field] = value
    return record


def test_loading_the_sample_matches_the_sample_sql(connection, new_database):
    report = load(SampleSource(), connection)

    assert (report.saved, report.skipped) == (len(SAMPLE), [])
    with psycopg.connect(new_database()) as expected:
        expected.execute((SAMPLE_FILE.parent / "sample_data.sql").read_text(encoding="utf-8"))
        assert contents(connection) == contents(expected)


def test_loading_twice_only_adds_an_import(connection):
    load(SampleSource(), connection)
    first = contents(connection)
    load(SampleSource(), connection)
    second = contents(connection)

    assert len(second.pop("imports")) == len(first.pop("imports")) + 1
    assert second == first


def test_a_changed_record_is_updated_and_others_are_kept(connection):
    load(SampleSource(), connection)
    before = contents(connection)
    report = load(
        Records(changed(SAMPLE[0], eventtime="118.00", swimmer__gradhs=2031, team=None)), connection
    )

    row = connection.execute(
        "SELECT eventtime::text, gradhs, team_id, import_id FROM results r "
        "JOIN swimmers s ON s.id = r.swimmer_id WHERE r.id = %s", (SAMPLE[0]["id"],)
    ).fetchone()
    assert row == ("118.00", 2031, None, report.import_id)
    after = contents(connection)
    assert after["results"][1:] == before["results"][1:]
    assert after["teams"] == before["teams"]


@pytest.mark.parametrize(
    ("changes", "reason"),
    [
        ({"swimmer": None}, "swimmer is missing"),
        ({"eventtime": None}, "eventtime is missing"),
        ({"eventtime": ""}, "eventtime is missing"),
        ({"eventtime": "DQ"}, "eventtime: Input should be a valid decimal"),
        ({"eventtime": "NaN"}, "eventtime: Input should be a finite number"),
        ({"eventtime": "0.00"}, "eventtime: Value error, must be more than zero"),
        ({"eventtime": "0.001"}, "eventtime: Value error, must be more than zero"),
        ({"eventtime": "1e9"}, "eventtime: Input should be less than 99999"),
        ({"dateofswim": "someday"}, "dateofswim: Input should be a valid date"),
        ({"id": 2**31}, "id: Input should be less than or equal to 2147483647"),
        ({"swimmer__gender": "?"}, "swimmer.gender: Input should be 'M' or 'F'"),
        ({"meet__name": "a\x00b"}, "meet.name: Value error, contains a character"),
    ],
)
def test_a_bad_record_is_skipped_and_reported(connection, changes, reason):
    bad = changed(SAMPLE[0], **changes)
    report = load(Records(bad, SAMPLE[1]), connection)

    assert report.saved == 1
    [skipped] = report.skipped
    assert skipped.record_id == str(bad["id"])
    assert skipped.reason.startswith(reason)
    assert connection.execute("SELECT id FROM results").fetchall() == [(SAMPLE[1]["id"],)]


def test_records_with_no_id_are_reported_by_position(connection):
    report = load(Records(SAMPLE[0], "not a record", changed(SAMPLE[1], id=None)), connection)
    assert [s.record_id for s in report.skipped] == ["number 2 (no id)", "number 3 (no id)"]


def test_blank_optional_fields_are_saved_as_missing(connection):
    load(Records(changed(SAMPLE[0], seedtime="", swimmer__gradhs="", split=None)), connection)
    assert connection.execute(
        "SELECT seedtime, gradhs FROM results r JOIN swimmers s ON s.id = r.swimmer_id"
    ).fetchall() == [(None, None)]
    assert contents(connection)["splits"] == []


def test_a_load_with_nothing_usable_is_refused(connection):
    with pytest.raises(LoadRefused, match="1 skipped"):
        load(Records({}), connection)
    assert contents(connection)["imports"] == []


def test_a_database_failure_partway_keeps_nothing(connection):
    load(Records(SAMPLE[0]), connection)
    before = contents(connection)
    # Splits are saved last, so by this point everything else has been written.
    connection.execute("ALTER TABLE splits ADD CHECK (result_id <> %d)" % SAMPLE[-1]["id"])

    with pytest.raises(psycopg.errors.CheckViolation):
        load(SampleSource(), connection)
    assert contents(connection) == before


@pytest.mark.parametrize(
    ("first", "second"), [(SampleSource, MadeUpSource), (MadeUpSource, SampleSource)]
)
def test_sample_and_real_data_never_mix(connection, first, second):
    load(first(), connection)
    before = contents(connection)

    with pytest.raises(LoadRefused) as refusal:
        load(second(), connection)
    assert contents(connection) == before

    # Following the advice in the message works.
    assert START_FRESH in str(refusal.value)
    connection.execute(START_FRESH)
    assert load(second(), connection).import_id == 1


def test_a_new_source_needs_no_loader_change(connection):
    report = load(
        MadeUpSource([(1, "Ann Example", "121.5"), (2, "Bob Example", "x")]), connection
    )

    assert (report.saved, [s.record_id for s in report.skipped]) == (1, ["2"])
    assert connection.execute(
        "SELECT swimmer_name, time_seconds::text, team_name, drop_seconds FROM swim_results"
    ).fetchall() == [("Ann Example", "121.50", None, None)]
    assert contents(connection)["imports"] == [(1, "swimcloud_api", "lsc_VA", 1)]


def test_command_saves_to_the_database_in_database_url(
    monkeypatch, capsys, database_url, connection
):
    monkeypatch.setenv("DATABASE_URL", database_url)
    assert command.main() == 0
    assert "Saved 68 records, skipped 0." in capsys.readouterr().out
    assert len(contents(connection)["results"]) == 68


def test_command_explains_a_missing_database_url(monkeypatch, capsys):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    assert command.main() == 1
    assert "DATABASE_URL isn't set" in capsys.readouterr().err
