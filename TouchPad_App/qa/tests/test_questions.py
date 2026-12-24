"""Every example question gets exactly the right swims."""

from datetime import date

import pytest
from conftest import check_shape, read_json

EXAMPLES = read_json("contract/example_questions.json")["questions"]
EXTRA = read_json("qa/extra_questions.json")["questions"]
RECORDS = {record["id"]: record for record in read_json("db/sample_records.json")}


def pick(questions, status):
    return [pytest.param(q, id=q["question"]) for q in questions if q["status"] == status]


def lower_text(filters: dict) -> dict:
    return {k: v.lower() if isinstance(v, str) else v for k, v in filters.items()}


def expected_row(rank: int, record: dict) -> dict:
    swimmer, team, meet = record["swimmer"], record["team"], record["meet"]
    seconds = float(record["eventtime"])
    same_course = record["seedtime"] and record["seedcourse"] == record["eventcourse"]
    return {
        "result_id": record["id"],
        "rank": rank,
        "swimmer": {"id": swimmer["id"], "name": swimmer["display_name"],
                    "grad_year": swimmer["gradhs"], "url": None},
        "team": {"id": team["id"], "name": team["name"]} if team else None,
        "meet": {"id": meet["id"], "name": meet["name"], "url": None},
        "swim_date": record["dateofswim"],
        "time_seconds": seconds,
        "time_display": f"{int(seconds // 60)}:{seconds % 60:05.2f}",
        "drop_seconds": round(float(record["seedtime"]) - seconds, 2) if same_course else None,
        "points": float(record["fina_points"]),
    }


@pytest.mark.parametrize("expected", pick(EXAMPLES + EXTRA, "answered"))
def test_answered(api, expected):
    reply = api.ask(expected["question"])
    assert reply["status"] == "answered", f"Got: {reply}"
    assert lower_text(reply["filters"]) == lower_text(expected["filters"])
    assert reply["total"] == expected["total"]
    assert reply["results"] == [
        expected_row(rank, RECORDS[id])
        for rank, id in zip(expected["ranks"], expected["result_ids"], strict=True)
    ]
    assert reply["interpretation"].strip()
    assert reply["data_source"] == "sample"


@pytest.mark.parametrize("expected", pick(EXAMPLES + EXTRA, "unsupported"))
def test_unsupported(api, expected):
    reply = api.ask(expected["question"])
    assert reply["status"] == "unsupported", f"Read as: {reply.get('interpretation')}"
    if expected["reason"]:
        assert reply["reason"] == expected["reason"]
    assert reply["message"].strip()
    assert 1 <= len(reply["suggestions"]) <= 3
    for suggestion in reply["suggestions"]:
        assert api.ask(suggestion)["status"] == "answered", f"Suggestion fails: {suggestion}"


def test_this_year_uses_the_current_date(api):
    year = date.today().year
    filters = api.ask("Fastest swims this year")["filters"]
    assert (filters["date_from"], filters["date_to"]) in [
        (f"{year}-01-01", f"{year}-12-31"), (f"{year}-01-01", date.today().isoformat())]


@pytest.mark.parametrize("question", [
    "What is Zebulon Nightingale's best time?",
    "Fastest swimmers on the Richmond Rockets",
])
def test_unknown_name_never_returns_other_swimmers(api, question):
    reply = api.ask(question)
    assert reply["status"] == "unsupported" or reply["total"] == 0, reply["interpretation"]


def test_info(api):
    reply = api.http.get("/api/info").json()
    check_shape(reply, "InfoResponse")
    expected = read_json("contract/examples/info.json")
    for name in ("scope", "data_source", "swimmer_count", "first_swim_date", "last_swim_date"):
        assert reply[name] == expected[name]
    assert reply["example_questions"]
    for question in reply["example_questions"]:
        assert api.ask(question)["status"] == "answered"

