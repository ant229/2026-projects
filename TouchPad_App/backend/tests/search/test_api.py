import json

import psycopg
import pytest
from fastapi.testclient import TestClient

from search.examples import APP_FOLDER, EXAMPLES
from touchpad import api
from touchpad.search.rate_limit import RateLimiter


def example(name):
    return json.loads((APP_FOLDER / f"contract/examples/{name}.json").read_text("utf-8"))


def ask(client, question):
    return client.post("/api/search", json={"question": question})


@pytest.mark.parametrize("wanted", EXAMPLES["questions"], ids=lambda e: e["question"])
def test_example_question(client, wanted):
    response = ask(client, wanted["question"])
    body = response.json()
    assert (response.status_code, body["status"]) == (200, wanted["status"])
    if wanted["status"] == "unsupported":
        assert body["reason"] == wanted["reason"]
        assert body["message"]
        assert 1 <= len(body["suggestions"]) <= 3
    else:
        assert body["filters"] == wanted["filters"]
        assert body["total"] == wanted["total"]
        assert [r["result_id"] for r in body["results"]] == wanted["result_ids"]
        assert [r["rank"] for r in body["results"]] == wanted["ranks"]


@pytest.mark.parametrize("name", ["search_answered", "search_biggest_drop", "search_empty"])
def test_reply_matches_the_contract_exactly(client, name):
    wanted = example(name)
    assert ask(client, wanted["question"]).json() == wanted


def test_info(client):
    body, wanted = client.get("/api/info").json(), example("info")
    assert body.pop("loaded_at") and wanted.pop("loaded_at")
    assert body == wanted


@pytest.mark.parametrize(
    "body", ["", "{", "[]", "{}", '{"question": ""}', '{"question": "  "}', '{"question": 5}',
             '{"question": "\\ud800"}', '{"question": "top 5", "limit": 5}',
             json.dumps({"question": "x" * 301})],
)
def test_invalid_question(client, body):
    response = client.post(
        "/api/search", content=body, headers={"content-type": "application/json"}
    )
    assert (response.status_code, response.json()) == (422, example("error_invalid_question"))


def test_rate_limit(client):
    for _ in range(30):
        assert ask(client, "top 5").status_code == 200
    response = ask(client, "top 5")
    assert (response.status_code, response.json()) == (429, example("error_rate_limited"))


def test_info_has_its_own_rate_limit(client):
    for _ in range(120):
        assert client.get("/api/info").status_code == 200
    response = client.get("/api/info")
    assert (response.status_code, response.json()) == (429, example("error_rate_limited"))
    assert ask(client, "top 5").status_code == 200


def test_rate_limit_lifts_after_a_minute():
    now = [0.0]
    limiter = RateLimiter(2, clock=lambda: now[0])
    assert [limiter.allow("a") for _ in range(3)] == [True, True, False]
    assert limiter.allow("b")
    now[0] = 60
    assert limiter.allow("a")


def test_unexpected_failure_hides_the_details(client, monkeypatch):
    def fail(*_):
        raise psycopg.ProgrammingError("SELECT secret")

    monkeypatch.setattr(client.app.state.database, "search", fail)
    response = ask(client, "top 5")
    assert (response.status_code, response.json()) == (500, example("error_internal"))


def test_database_unavailable(monkeypatch):
    monkeypatch.setenv("DATABASE_URL_READER", "postgresql://nobody@127.0.0.1:1/none")
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with TestClient(api.app, raise_server_exceptions=False) as client:
        for response in (ask(client, "top 5"), client.get("/api/info")):
            assert response.status_code == 503
            assert response.json() == example("error_database_unavailable")
