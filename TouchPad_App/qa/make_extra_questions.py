"""Builds extra_questions.json: other ways to ask, with the right answers.

The answers come from the plain Python in contract/make_fixtures.py, not from the search code.
Run from backend/:  uv run python ../qa/make_extra_questions.py
"""

import json
import sys
from pathlib import Path

QA = Path(__file__).resolve().parent
sys.path.insert(0, str(QA.parent / "contract"))

import make_fixtures  # noqa: E402

ANSWERED = [
    # Times
    ("Who has gone sub 2:00?", dict(time_under=120)),
    ("Swimmers faster than 2 minutes", dict(time_under=120)),
    ("Who has broken 2:00?", dict(time_under=120)),
    ("Swimmers at 2:05 or faster", dict(time_under=125.01)),
    # Graduation years
    ("Top ten '27 grads", dict(grad_year_min=2027, grad_year_max=2027)),
    ("Fastest 2027s", dict(grad_year_min=2027, grad_year_max=2027)),
    ("class of 2028", dict(grad_year_min=2028, grad_year_max=2028)),
    # How many to show
    ("Top 100 in the 200 breast", dict(limit=50)),
    ("top three men in the 200 breaststroke in Virginia", dict(limit=3)),
    # Names and teams
    ("fastest old dominion otters", dict(team="Old Dominion Otters")),
    ("What is Seán O'Dunleavy's best time?", dict(swimmer_name="Seán O'Dunleavy")),
    ("What is Gideon Wrenfield's best time?", dict(swimmer_name="Gideon Wrenfield")),
    ("What is Lucian Harrowgate's best time?", dict(swimmer_name="Lucian Harrowgate")),
    ("What is Jasper Coldwater's best time?", dict(swimmer_name="Jasper Coldwater")),
    # Sorting
    ("Biggest time drops", dict(sort="biggest_drop")),
    ("Most recent swims", dict(sort="most_recent")),
    # Several filters at once
    ("Old Dominion Otters class of 2028 under 2:10",
     dict(team="Old Dominion Otters", grad_year_min=2028, grad_year_max=2028, time_under=130)),
    ("Top 3 Shenandoah Stingrays graduating in 2027",
     dict(team="Shenandoah Stingrays", grad_year_min=2027, grad_year_max=2027, limit=3)),
]
# A reason of None means the documents don't settle which reason is right.
UNSUPPORTED = [
    ("Fastest 100 breaststrokers", "other_event"),
    ("Fastest 200 butterfly", "other_event"),
    ("Fastest 200 breast long course", "other_event"),
    ("Fastest girls in the 200 breast", "other_gender"),
    ("Fastest 200 breaststrokers in Maryland", "other_region"),
    ("How has Leif Sandoval-Reyes improved over the years?", "not_in_data"),
    ("What is Nico Falkenrath's home address?", "not_in_data"),
    ("How old is Nico Falkenrath?", "not_in_data"),
    ("asdfgh", "not_understood"),
    # Each has a part that can't be honoured, which must never be quietly dropped.
    ("Fastest swimmers under 15 years old", None),
    ("Fastest juniors in the 200 breast", None),
    ("Fastest 200 breaststrokers not on Shenandoah Stingrays", None),
    ("Fastest swims in the 2024-2025 season", None),
    ("Swims in the last month", None),
]

if __name__ == "__main__":
    make_fixtures.ANSWERED, make_fixtures.UNSUPPORTED = ANSWERED, UNSUPPORTED
    extra = make_fixtures.make_questions(make_fixtures.make_records())["questions"]
    text = json.dumps({"questions": extra}, indent=2, ensure_ascii=False) + "\n"
    (QA / "extra_questions.json").write_text(text, encoding="utf-8")
    print(f"wrote {len(extra)} questions")
