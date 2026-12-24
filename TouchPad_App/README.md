# Touchpad

Type a question about swim times and get the matching swimmers, fastest first.

Version one covers one event: the men's 200 breaststroke, short course yards, in Virginia. It runs
on invented sample data. It is a prototype, and is not connected to or endorsed by SwimCloud.

## Where things are

| Folder or file | What it is |
| --- | --- |
| [docs/tickets.md](docs/tickets.md) | The to-do list for version one, and how we know each part is finished |
| [docs/architecture.md](docs/architecture.md) | How the parts fit together, and the rules they share |
| `db/` | The database layout, the sample data, and a script that sets both up |
| `contract/` | Example questions with their right answers, and example replies for the web page |
| `backend/` | The search and data-loading code (Python) |
| `web/` | The web page (not built yet) |
| `qa/` | Tests of the whole app (not built yet) |

## Set up

You need PostgreSQL 16, [uv](https://docs.astral.sh/uv/) and Node 22.

```bash
cp .env.example .env     # then edit it if your database password is different
db/setup.sh              # creates the database with sample data
cd backend
uv sync
uv run pytest
```

If `db/setup.sh` can't log in, tell it how: `PGHOST=localhost PGUSER=postgres PGPASSWORD=... db/setup.sh`.
