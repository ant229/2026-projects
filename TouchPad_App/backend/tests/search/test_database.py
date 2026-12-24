import psycopg
import pytest

from touchpad.models import SearchFilters
from touchpad.search.wording import interpretation


def search(database, **filters):
    return database.search(SearchFilters(**filters))


@pytest.mark.parametrize("text", ["%", "_", "' OR 1=1 --", "\\"])
def test_special_characters_match_nothing(database, text):
    assert search(database, team=text) == (0, [])
    if text != "' OR 1=1 --":
        assert search(database, swimmer_name=text) == (0, [])


def test_team_matches_part_of_a_name_or_a_whole_code(database):
    assert search(database, team="stingray")[0] == 12
    assert search(database, team="stng")[0] == 12
    assert search(database, team="STN")[0] == 0


def test_name_words_match_in_any_order(database):
    total, [result] = search(database, swimmer_name="falkenrath NICO")
    assert (total, result.swimmer.name) == (1, "Nico Falkenrath")


def test_missing_values_stay_missing(database):
    _, [no_year] = search(database, swimmer_name="Gideon Wrenfield")
    _, [no_team] = search(database, swimmer_name="Lucian Harrowgate")
    _, [long_course_seed] = search(database, swimmer_name="Ansel Brightwater")
    assert no_year.swimmer.grad_year is None
    assert no_team.team is None
    assert long_course_seed.drop_seconds is None
    assert no_year.swimmer.url is None


def test_limit_cuts_a_tie(database):
    total, results = search(database, team="Otters", limit=1)
    assert (total, [r.rank for r in results]) == (10, [1])


def test_the_login_cannot_write_or_see_swimmers(reader_url):
    with psycopg.connect(reader_url, autocommit=True) as connection:
        connection.execute("SET default_transaction_read_only = off")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            connection.execute("DELETE FROM results")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            connection.execute("SELECT * FROM swimmers")


@pytest.mark.parametrize(
    ("filters", "words"),
    [
        ({}, "Fastest first"),
        ({"grad_year_min": 2027, "grad_year_max": 2027}, "Class of 2027, fastest first"),
        ({"time_under": 100}, "Faster than 1:40.00, fastest first"),
        (
            {"date_from": "2026-02-01", "date_to": "2026-02-28", "limit": 5},
            "Swum in February 2026, fastest first, top 5",
        ),
    ],
)
def test_interpretation(filters, words):
    assert interpretation(SearchFilters(**filters)) == words
