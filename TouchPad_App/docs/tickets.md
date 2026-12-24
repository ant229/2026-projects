# Version one tickets

A ticket describes one piece of work: what to build, why, and a "done when" list to check it against.

**Goal:** a working demo. Someone types a question in plain English and gets correct swim results.

**In this version:** the men's 200 breaststroke, short course yards, in Virginia. "Virginia" means
Virginia Swimming, the USA Swimming region, which leaves out Northern Virginia clubs in the Potomac
Valley region.

**Not in this version:** other events, women's results, other states, averages, how one swimmer's
times changed over the years, "juniors" or "seniors" as search words (type the graduation year
instead), swim seasons, saved searches, logins, and putting the site online.

**Data:** invented sample records only. Nothing in these tickets contacts swimcloud.com, and the
original scraper (on the `add-swimcloud-scraper` branch) isn't part of version one.

TP-1 to TP-4 can all be built at the same time. TP-5 and TP-6 come after.

| Ticket | Owner | Files this owner may change |
| --- | --- | --- |
| TP-1 Load data from any source | Backend (loader) | `backend/touchpad/ingest/`, `backend/tests/ingest/` |
| TP-2 Answer a typed question | Backend (search) | `backend/touchpad/api.py`, `backend/touchpad/search/`, `backend/tests/search/` |
| TP-3 Search page | Frontend | `web/` |
| TP-4 Tests of the whole app | QA | `qa/` |
| TP-5 Code review | Code Reviewer | none; findings go back to the owner |
| TP-6 Put it together | Coordinator | `README.md` |

Everything else (`db/`, `contract/`, `docs/`, `backend/touchpad/models.py`, `backend/pyproject.toml`)
is shared and frozen. [architecture.md](architecture.md) says how to ask for a change.

## TP-1: Load data from any source

**Why:** today's data is invented. Tomorrow's might be a coach's own export or SwimCloud's official
API. Swapping should mean writing one small class, with no change to the database or search.

**Build:** a loader that takes SwimCloud-shaped records from a "source" and saves them. Version one
has one source, which reads `db/sample_records.json`.

**Done when:**
- Loading `db/sample_records.json` into an empty database gives the same rows in every table as
  `db/sample_data.sql`, apart from the load time.
- Loading the same file twice changes nothing except adding a row to `imports`.
- A bad record (missing swimmer, no time, a time that isn't a number) is skipped and reported by id
  and reason, and the good records still load.
- If the database fails partway, nothing from that load is kept.
- Loading refuses to mix sample data with real data in one database, and says how to start fresh.
- A test proves a second, made-up source class works with no change to the loader.
- The database login comes from `DATABASE_URL`, not from the code.

## TP-2: Answer a typed question

**Why:** this is the product. A coach shouldn't need filters or menus.

**Build:** the two routes in `backend/touchpad/api.py`. A question becomes a `SearchFilters` object,
and fixed SQL turns that into results.

**Done when:**
- All 12 answered questions in `contract/example_questions.json` return the listed swims, ranks and
  totals, in order, without an Anthropic key.
- All 7 unsupported questions return the listed reason, a helpful message, and one to three
  suggestions that do work.
- With an Anthropic key, Claude reads the question, and the same 19 examples pass. This test is
  skipped when there is no key, and says so.
- If Claude is slow, down or declines, the keyword reader answers instead.
- Close variations work too: "sub 2:00", "faster than 2 minutes", "'27 grads", "top ten".
- Each error in the contract is returned in the agreed shape, including for an empty question.
- No text from the question, or from Claude, is ever placed inside an SQL string.

## TP-3: Search page

**Why:** someone seeing it for the first time should get it in seconds.

**Build:** one page with a search box and a results table, following Andrew's frontend guide.

**Done when:**
- Pressing Enter or the Search button shows results with rank, swimmer, graduation year, team,
  time, time drop, meet and date.
- The page shows how the question was understood, and how many swimmers matched in total.
- Loading, no results, unsupported question, and each error all look different and say what to do
  next. The question stays in the box after an error.
- Example questions from `/api/info` can be clicked to run them.
- When the data is a sample, the page plainly says the swimmers are invented.
- Missing teams, graduation years and time drops read as missing, not as zero or "null".
- It works on a phone-width screen, by keyboard alone, and with a screen reader.
- It can be built and tested from `contract/examples/` with no backend running.
- It has no SwimCloud logo, invented statistics or invented reviews.

## TP-4: Tests of the whole app

**Why:** one wrong answer in a demo and nobody trusts the rest.

**Build:** tests that treat the app as a user would, run against a live API and page.

**Done when:**
- One command runs every example question through the API and compares it with
  `contract/example_questions.json`.
- Every reply is checked against `contract/openapi.json`.
- Bad input is covered: empty, 301 characters, emoji, `'; DROP TABLE results; --`, a `<script>` tag,
  and instructions aimed at the AI. Row counts are the same before and after.
- The read-only login is shown to be unable to change data or read the swimmers table.
- Browser tests cover a good search, no results, unsupported, each error, and keyboard-only use.
- Until TP-2 and TP-3 land, the tests fail with a clear "not running" message, not a crash.
- Problems are written up with steps to repeat them, what should happen and what did. QA doesn't
  fix other owners' code.

## TP-5: Code review

**Done when:** each piece has been checked for bugs, security, and fit with
[architecture.md](architecture.md), and every must-fix finding is resolved.

## TP-6: Put it together

**Done when:** a person can follow the README from a fresh copy to a working search page, all tests
pass on the combined code, and Andrew has approved the merge.
