"""Guards the agreed files: they must match the models and the generator that made them."""

import sys
from pathlib import Path

import pytest

APP_FOLDER = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(APP_FOLDER / "contract"))

import make_fixtures  # noqa: E402

GENERATED = make_fixtures.build()


@pytest.mark.parametrize("path", GENERATED)
def test_committed_file_matches_generator(path):
    committed = (APP_FOLDER / path).read_text(encoding="utf-8")
    assert committed == GENERATED[path], "Run contract/make_fixtures.py and commit the result"


def test_no_answer_contains_an_out_of_scope_swim():
    records = make_fixtures.make_records()
    hidden = {r["id"] for r in records if not make_fixtures.in_scope(r)}
    assert len(hidden) == 3
    for question in make_fixtures.make_questions(records)["questions"]:
        assert not hidden & set(question.get("result_ids", []))
