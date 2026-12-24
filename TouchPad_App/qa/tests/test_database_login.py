"""The login that search uses can read the search view and nothing else."""

import pytest
from psycopg import errors


@pytest.mark.parametrize("statement", [
    "INSERT INTO imports (source, region, record_count) VALUES ('sample', 'x', 0)",
    "UPDATE results SET eventtime = 1",
    "UPDATE swim_results SET time_seconds = 1",
    "DELETE FROM results",
    "DELETE FROM swimmers",
    "TRUNCATE results CASCADE",
    "DROP TABLE results CASCADE",
    "DROP VIEW swim_results",
    "ALTER TABLE swimmers ADD COLUMN extra TEXT",
    "CREATE TABLE extra (id INTEGER)",
])
def test_cannot_change_anything(reader, statement):
    # The login starts read-only, but any session can switch that off. Permissions must hold alone.
    reader.execute("SET default_transaction_read_only = off")
    with pytest.raises((errors.InsufficientPrivilege, errors.ObjectNotInPrerequisiteState)):
        # Always undone, so a login with too many permissions fails the test without losing data.
        with reader.transaction(force_rollback=True):
            reader.execute(statement)


@pytest.mark.parametrize("table", ["swimmers", "results", "teams", "meets", "splits"])
def test_cannot_read_the_tables_behind_the_view(reader, table):
    with pytest.raises(errors.InsufficientPrivilege):
        reader.execute(f"SELECT * FROM {table}")


def test_can_read_what_search_needs(reader):
    assert reader.execute("SELECT count(*) FROM swim_results").fetchone()[0] > 0
    assert reader.execute("SELECT count(*) FROM imports").fetchone()[0] > 0
