"""Claude's side is a stand-in here, except in the last test, which needs a real key."""

import json
import os
import time
from datetime import date

import anthropic
import httpx2
import pytest

from search.examples import EXAMPLES
from touchpad.models import SearchFilters
from touchpad.search.claude import ClaudeReader, ClaudeUnavailable
from touchpad.search.wording import Unsupported

TODAY = date.fromisoformat(EXAMPLES["today"])
FORM = {
    "outcome": "answer", "swimmer_name": None, "team": None, "grad_year_min": None,
    "grad_year_max": None, "time_under": None, "time_at_least": None, "date_from": None,
    "date_to": None, "sort": "fastest", "limit": 10,
}


def reader_getting(respond) -> ClaudeReader:
    """A reader whose requests go to a function instead of the internet."""
    http = httpx2.Client(transport=httpx2.MockTransport(respond))
    return ClaudeReader(anthropic.Anthropic(api_key="test", http_client=http, max_retries=0))


def reply(form, stop_reason="end_turn"):
    text = form if isinstance(form, str) else json.dumps(form)
    return httpx2.Response(200, json={
        "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
        "content": [{"type": "text", "text": text}] if text else [],
        "stop_reason": stop_reason, "stop_sequence": None,
        "usage": {"input_tokens": 1, "output_tokens": 1},
    })


def timed_out(request):
    raise httpx2.ReadTimeout("slow", request=request)


def test_a_filled_in_form_becomes_filters():
    sent = []

    def respond(request):
        sent.append(json.loads(request.content))
        return reply(FORM | {"time_under": 120, "date_from": "2026-01-01", "limit": 99})

    filters = reader_getting(respond).read("under 2:00 this year", TODAY)
    assert filters == SearchFilters(time_under=120, date_from=date(2026, 1, 1), limit=50)
    [body] = sent
    assert body["output_config"]["effort"] == "low"
    assert body["output_config"]["format"]["type"] == "json_schema"
    assert json.loads(body["messages"][0]["content"]) == {
        "today": "2026-12-24", "question": "under 2:00 this year",
    }


def test_a_declined_question_uses_our_wording():
    answer = reader_getting(lambda _: reply(FORM | {"outcome": "other_event"})).read("x", TODAY)
    assert isinstance(answer, Unsupported)
    assert answer.reason == "other_event"
    assert "breaststroke" in answer.message


FAILURES = {
    "slow": timed_out,
    "down": lambda _: httpx2.Response(529, json={"type": "error", "error": {"type": "overloaded_error", "message": "busy"}}),
    "bad key": lambda _: httpx2.Response(401, json={"type": "error", "error": {"type": "authentication_error", "message": "no"}}),
    "declines": lambda _: reply("", "refusal"),
    "cut off": lambda _: reply('{"outcome": "ans', "max_tokens"),
    "schema failed": lambda _: reply("", "schema_enforcement_failed"),
    "control character": lambda _: reply(FORM | {"swimmer_name": "Nico\x00"}),
    "impossible filters": lambda _: reply(FORM | {"grad_year_min": 2029, "grad_year_max": 2027}),
}


@pytest.mark.parametrize("respond", FAILURES.values(), ids=FAILURES.keys())
def test_keywords_answer_when_claude_fails(client, respond):
    reader = reader_getting(respond)
    with pytest.raises(ClaudeUnavailable):
        reader.read("top 5", TODAY)
    client.app.state.claude = reader
    body = client.post("/api/search", json={"question": "top 5"}).json()
    assert (body["status"], len(body["results"])) == ("answered", 5)


def test_the_time_limit_covers_the_whole_call():
    def respond(request):
        time.sleep(0.5)
        return reply(FORM)

    http = httpx2.Client(transport=httpx2.MockTransport(respond))
    client = anthropic.Anthropic(api_key="test", http_client=http, max_retries=0)
    with pytest.raises(ClaudeUnavailable, match="too slow"):
        ClaudeReader(client, time_limit=0.05).read("top 5", TODAY)


def test_claude_reads_first_when_it_works(client):
    client.app.state.claude = reader_getting(lambda _: reply(FORM | {"limit": 2}))
    body = client.post("/api/search", json={"question": "words only Claude would get"}).json()
    assert len(body["results"]) == 2


@pytest.mark.skipif(
    not os.environ.get("ANTHROPIC_API_KEY"),
    reason="ANTHROPIC_API_KEY is not set, so Claude's own reading was NOT tested",
)
@pytest.mark.parametrize("example", EXAMPLES["questions"], ids=lambda e: e["question"])
def test_real_claude_passes_the_examples(database, example):
    reader = ClaudeReader.from_key(os.environ["ANTHROPIC_API_KEY"], os.environ.get("TOUCHPAD_MODEL"))
    answer = reader.read(example["question"], TODAY)
    if example["status"] == "unsupported":
        assert isinstance(answer, Unsupported) and answer.reason == example["reason"]
        return
    assert isinstance(answer, SearchFilters), answer
    total, results = database.search(answer)
    assert total == example["total"]
    assert [r.result_id for r in results] == example["result_ids"]
