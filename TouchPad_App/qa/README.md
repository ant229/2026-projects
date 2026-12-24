# Tests of the whole app

These tests use Touchpad the way a visitor would: they ask questions of the running search API, and
click and type in the running page. They only use the invented sample data.

## Run them

Start the database, the search API and the page first, as the [main README](../README.md) explains.
Then:

```bash
cd qa
uv sync
uv run playwright install chromium   # first time only: downloads a test browser
uv run pytest
```

If a part isn't running, its tests stop with a message that says so. To run one part:

| Command | What it checks | Needs |
| --- | --- | --- |
| `uv run pytest tests/test_questions.py` | All 19 example questions, plus 31 other wordings, return the right swims | API |
| `uv run pytest tests/test_bad_input.py` | Bad or hostile input, the search limit, and a database that is down | API, database |
| `uv run pytest tests/test_database_login.py` | The login search uses can't change data or read swimmers directly | Database |
| `uv run pytest tests/test_page.py` | The page: searches, errors, keyboard, phone width, accessibility | API, page |

The tests expect the addresses and logins in `.env.example`, and read `.env` if you changed them. If the
page isn't at `http://localhost:3000`, set `TOUCHPAD_WEB_URL`.

The API allows 30 searches a minute. On Linux the tests work around that by calling from several
local addresses. On a Mac they wait for it, so a full run takes a few minutes longer. The page has only
one address, so wait a minute before running the page tests a second time.

## Where the right answers come from

`contract/example_questions.json` holds the agreed examples. `extra_questions.json` holds the other
wordings, taken from the rules in [architecture.md](../docs/architecture.md). Its answers are worked out by
`make_extra_questions.py`, not by the search code. To add a question, edit that script and run it.

Problems the tests found are in [defects.md](defects.md).
