# How Touchpad fits together

```
sample_records.json ──> loader ──> PostgreSQL ──> swim_results view
  (later: SwimCloud's API)  TP-1                        │ read-only login
                                                        │
web page ──> Next.js server ──> FastAPI ──> question reader ──> SearchFilters ──> fixed SQL
  TP-3          /api/*            TP-2       (Claude or keywords)
```

| Part | Choice | Why |
| --- | --- | --- |
| Web page | Next.js 16, React 19, TypeScript | The stack suggested in Andrew's frontend guide |
| API | Python 3.11+, FastAPI | Same guide |
| Database | PostgreSQL 16, plain SQL through psycopg 3 | Used in the first prototype; two queries don't need an ORM |
| Question reader | Claude, with keyword matching as the backup | The demo still works with no key or no internet |

## The main safety decision

Claude never writes SQL. It can only fill in the fields of `SearchFilters`, which are checked, then
passed as parameters to SQL we wrote. A trick question can at worst produce an odd search. As a
second barrier, search logs in as `touchpad_reader`, which can only read `swim_results` and `imports`.

The cost is that a question outside those fields can't be answered. It gets a clear "unsupported"
reply instead of a guess.

## The agreed files

| File | What it settles |
| --- | --- |
| `backend/touchpad/models.py` | Every request and reply shape. The source of truth |
| `contract/openapi.json` | The same shapes for other languages. Generate the page's types from it |
| `contract/examples/*.json` | One real reply per state the page must show |
| `contract/example_questions.json` | 19 questions with right answers. `today` is the date to test with |
| `db/schema.sql` | The database |
| `db/sample_records.json` | Invented records in SwimCloud's nested API shape |
| `contract/make_fixtures.py` | Generates all of the above JSON, plus `db/sample_data.sql` |

### Changing the contract

Don't edit these files inside a ticket. Describe the problem and the change you need to the
coordinator, who gets it changed once and tells every affected thread. All Python packages the
backend needs are already in `pyproject.toml`.

## Search rules

Both question readers and the SQL follow these.

**Reading the question**
- "Class of 2027", "graduating in 2027", "2027s" and "'27 grads" set both grad year fields to 2027.
- "Under", "sub", "faster than" and "broken" 2:00 mean `time_under: 120`. A swim of exactly 2:00.00
  doesn't count. "2:05 or faster" includes 2:05.00, so it is `time_under: 125.01`.
- "Between A and B" is `time_at_least: A`, `time_under: B`.
- "In 2026" is 1 January to 31 December. "This year" uses the current date.
- No number means 10 results. "Who is the fastest" means 1. More than 50 becomes 50.
- "How many" is an ordinary search. The answer is `total`.
- Naming the 200 breast, men or Virginia adds no filter, because all the data is that already.
- "Breaststroke" with no distance means the 200. Any other distance, stroke, or long course is
  `other_event`.
- If part of a question can't be honoured, return unsupported. Never quietly ignore it.

**Finding results**
- `swimmer_name` matches when every word in it appears in the swimmer's name, ignoring capitals.
  Accents must match in this version.
- `team` matches part of the team's name, or the whole abbreviation or code, ignoring capitals.
- `%` and `_` in either are ordinary characters.
- A missing grad year never matches a grad year filter. A missing team never matches a team filter.
- `biggest_drop` only includes swims with a drop above zero.
- Each swimmer appears once, with whichever matching swim comes first in the chosen sort.
- Sort by: `fastest` time; `most_recent` date, newest first; `biggest_drop` seconds, largest first.
  Break ties by time, then earlier date, then lower result id.
- Ties on the sort value share a rank (1, 2, 2, 4). `limit` still cuts at exactly that many rows.
- `total` counts swimmers, before `limit`.

**Replying**
- `interpretation` is built by code from the filters, never by Claude. Its wording isn't fixed, so
  tests shouldn't compare it exactly.
- Links are `https://www.swimcloud.com` plus the stored path, or null when there is no path.
- `data_source` and `loaded_at` come from the newest row in `imports`.
- Every error uses the `ErrorResponse` shape, including FastAPI's own validation errors. Messages
  never include SQL, stack traces or keys.
- Allow 30 searches a minute per client address, held in memory. All visitors to the page share
  the Next.js server's address, which is fine for a demo and must change before a public launch.

## Question reader (TP-2)

One function shape, two versions: `read(question: str, today: date) -> SearchFilters | Unsupported`,
where `Unsupported` carries the reason, message and suggestions.

- **Claude:** used when `ANTHROPIC_API_KEY` is set. Official `anthropic` SDK, structured output, model
  from `TOUCHPAD_MODEL`, low effort, 10 second limit. Check the stop reason before using a reply.
  Only the question and these rules are sent, never swimmer records.
- **Keywords:** used otherwise, and whenever Claude fails. Failures are logged, not shown.

## Loader (TP-1)

```python
class ResultSource(Protocol):
    name: DataSource              # recorded in imports.source
    region: str                   # e.g. "lsc_VA"
    def records(self) -> Iterable[dict]: ...   # SwimCloud's nested result shape
```

`load(source, connection)` validates and saves. It must not know which source it was given. A new
source turns its own format into the record shape shown in `db/sample_records.json`. SwimCloud may
send extra fields; ignore them. Each load is one transaction, updates existing ids, and removes nothing.

## Web page (TP-3)

The browser only calls `/api/...` on the page's own address. Next.js forwards that to `BACKEND_URL`,
so there is no cross-site setup and no key in the browser.

QA's browser tests rely on these, so keep them:

| Thing | How it is found |
| --- | --- |
| Search box | text box labelled "Ask about swim times" |
| Search button | button named "Search" |
| Results | a real `<table>` with column headers |
| Result count, loading and "no results" text | `role="status"` |
| Unsupported and error messages | `role="alert"` |
| Example questions | buttons named with the question's text |
| Sample data notice | text containing "sample data" |

## Known risks

- The sample set is small (64 swimmers), so speed on real data is untested.
- The schema comes from 334 API records, not SwimCloud's database. A field that was always filled
  in there may be missing elsewhere.
- SwimCloud's top-times list held only each swimmer's best swim. On data like that, "fastest in
  2026" can only find career bests that were set in 2026.

## Branches

Build from `claude/project-thread-cfj425` and open pull requests into it. Andrew does the final
merge into `main`.
