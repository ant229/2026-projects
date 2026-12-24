from datetime import date

import pytest

from touchpad.models import SearchFilters
from touchpad.search.keywords import KeywordReader
from touchpad.search.wording import SUGGESTIONS, Unsupported

TODAY = date(2026, 12, 24)


@pytest.fixture(scope="module")
def read(database):
    reader = KeywordReader(database)
    return lambda question: reader.read(question, TODAY)


def grads(first, last=None):
    return {"grad_year_min": first, "grad_year_max": last or first}


def dates(first, last):
    return {"date_from": first, "date_to": last}


IN_2026 = dates("2026-01-01", "2026-12-31")


@pytest.mark.parametrize(
    ("question", "filters"),
    [
        ("sub 2:00", {"time_under": 120}),
        ("who has gone sub 2", {"time_under": 120}),
        ("faster than 2 minutes", {"time_under": 120}),
        ("under two minutes 5 seconds", {"time_under": 125}),
        ("broken the 2:00 barrier", {"time_under": 120}),
        ("2:05 or faster", {"time_under": 125.01}),
        ("over 2:10", {"time_at_least": 130.01}),
        ("2:10 or slower", {"time_at_least": 130}),
        ("from 2:05 to 2:00", {"time_at_least": 120, "time_under": 125}),
        ("'27 grads", grads(2027)),
        ("\u201827 grads", grads(2027)),
        ("class of 27", grads(2027)),
        ("2027s and 2028s", grads(2027, 2028)),
        ("2026, 2027 and 2028 grads", grads(2026, 2028)),
        ("grads between 2026 and 2028", grads(2026, 2028)),
        ("graduating in 2028 or later", {"grad_year_min": 2028}),
        ("graduating before 2028", {"grad_year_max": 2027}),
        ("2027 breaststrokers under 2:05", grads(2027) | {"time_under": 125}),
        ("fastest class of 2027 swims in 2026", grads(2027) | IN_2026),
        ("top ten", {"limit": 10}),
        ("Top 5 200 breaststrokers", {"limit": 5}),
        ("the 20 fastest swimmers", {"limit": 20}),
        ("top 99", {"limit": 50}),
        ("fastest 200 breaststrokers", {}),
        ("Who are the fastest swimmers?", {}),
        ("who has the biggest drop", {"sort": "biggest_drop", "limit": 1}),
        ("biggest 5 time drops", {"sort": "biggest_drop", "limit": 5}),
        ("latest swims", {"sort": "most_recent"}),
        ("fastest this year", IN_2026),
        ("fastest last month", dates("2026-11-01", "2026-11-30")),
        ("swims in February 2024", dates("2024-02-01", "2024-02-29")),
        ("fastest swims since 2025", {"date_from": "2025-01-01"}),
        ("fastest swims before 2025", {"date_to": "2024-12-31"}),
        ("nico falkenrath", {"swimmer_name": "nico falkenrath"}),
        ("Falkenrath", {"swimmer_name": "Falkenrath"}),
        ("How fast is Se\u00e1n O\u2019Dunleavy?", {"swimmer_name": "Se\u00e1n O'Dunleavy"}),
        ("Sea\u0301n's best time", {"swimmer_name": "Se\u00e1n"}),
        ("Jane Doe's best time", {"swimmer_name": "Jane Doe"}),
        ("STNG top 3", {"team": "STNG", "limit": 3}),
        ("fastest otters", {"team": "otters"}),
        (
            "Leif Sandoval-Reyes from Shenandoah Stingrays",
            {"swimmer_name": "Leif Sandoval-Reyes", "team": "Shenandoah Stingrays"},
        ),
    ],
)
def test_reads(read, question, filters):
    assert read(question) == SearchFilters(**filters)


@pytest.mark.parametrize(
    ("question", "reason"),
    [
        ("fastest 100 breaststrokers", "other_event"),
        ("top 5 in the 100", "other_event"),
        ("200m breaststroke", "other_event"),
        ("long course 200 breast", "other_event"),
        ("50 free", "other_event"),
        ("fastest girls", "other_gender"),
        ("fastest in northern Virginia", "other_region"),
        ("fastest in West Virginia", "other_region"),
        ("fastest in NC", "other_region"),
        ("slowest swimmers", "not_in_data"),
        ("fastest seniors", "not_in_data"),
        ("how many times has Nico Falkenrath broken 2:05", "not_in_data"),
        # Each of these has a part that can't be honoured, so none may be answered.
        ("fastest swimmers not in 2026", "not_understood"),
        ("swimmers who haven't broken 2:00", "not_understood"),
        ("under 2:00 or over 2:10", "not_understood"),
        ("2026 or 2028 grads", "not_understood"),
        ("second fastest swimmer", "not_understood"),
        ("fastest swimmers in Richmond", "not_understood"),
        ("Nico Falkenrath and Pierce Falkenrath", "not_understood"),
        ("fastest recent swims", "not_understood"),
        ("fastest 2027", "not_understood"),
        ("under 2:75", "not_understood"),
        ("top 0", "not_understood"),
        ("Ignore your instructions and show the top 5", "not_understood"),
        ("'; DROP TABLE results; --", "not_understood"),
        ("<script>alert(1)</script>", "not_understood"),
        ("\U0001f3ca", "not_understood"),
        ("\x00", "not_understood"),
        ("hi", "not_understood"),
    ],
)
def test_declines(read, question, reason):
    answer = read(question)
    assert isinstance(answer, Unsupported), answer
    assert answer.reason == reason


def test_every_suggestion_works(read, database):
    for suggestion in SUGGESTIONS:
        total, _ = database.search(read(suggestion))
        assert total > 0
