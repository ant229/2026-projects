# Touchpad

Type a question about swim times and get the matching swimmers, fastest first.

Version one covers one event: the men's 200 breaststroke, short course yards, in Virginia. It runs
on invented sample data. It is a prototype, and is not connected to or endorsed by SwimCloud.

## Where things are

| Folder or file | What it is |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Project facts and rules for coding agents |
| [docs/tickets.md](docs/tickets.md) | The to-do list for version one, and how we know each part is finished |
| [docs/architecture.md](docs/architecture.md) | How the parts fit together, and the rules they share |
| `db/` | The database layout, the sample data, and a script that sets both up |
| `contract/` | Example questions with their right answers, and example replies for the web page |
| `backend/` | The search and data-loading code (Python) |
| [web/](web/README.md) | The web page |
| [demo/](demo/README.md) | The recruiting site for college coaches: every event, splits, progressions and time drops, on invented data. Runs on Vercel and Supabase |
| [qa/](qa/README.md) | Tests of the whole app |

## Set up

You need PostgreSQL 16, [uv](https://docs.astral.sh/uv/) and [Node 22](https://nodejs.org/) or newer.
Do this once, from this folder:

```bash
cp .env.example .env
# Create the database with sample data:
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres db/setup.sh
(cd backend && uv sync)
(cd web && npm ci)
```

`.env` holds your logins and is never committed. Both it and the `db/setup.sh` line expect a PostgreSQL
user `postgres` with the password `postgres`. `db/setup.sh` doesn't read `.env`, so if your login is
different, change both:

- **Another password:** put it in `DATABASE_URL` in `.env`, and in `PGPASSWORD` in the command.
- **PostgreSQL from Homebrew on a Mac:** there is no `postgres` user. Set
  `DATABASE_URL=postgresql://localhost:5432/touchpad` in `.env`, and run plain `db/setup.sh`.

## Run it

Use two terminals, both starting in this folder.

```bash
# Terminal 1: the search API
cd backend
uv run --env-file ../.env uvicorn touchpad.api:app --port 8000 --no-proxy-headers
```

```bash
# Terminal 2: the page
cd web
npm run dev
```

Then open <http://localhost:3000>. Press Ctrl+C in each terminal to stop.

When showing it to someone, use `npm run build && npm start` in terminal 2 instead. It's faster and
hides the developer badge in the corner.

Keep `--no-proxy-headers`. Without it, a caller can fake their address and get around the limit of
30 searches a minute.

Without an Anthropic API key, search matches keywords. To have Claude read the questions, put a key
in `.env` as `ANTHROPIC_API_KEY` and restart the search API. Each question then costs a little money.

## Other commands

| To do this | Run this |
| --- | --- |
| Load the sample data again | `cd backend && uv run --env-file ../.env python -m touchpad.ingest` |
| Start over with a new database | stop the search API, then run your `db/setup.sh` line again with `--reset` on the end (deletes everything in the database) |
| Test the search and loader | `cd backend && uv run --env-file ../.env pytest` |
| Test the page | `cd web && npm test` |
| Test the whole app while it runs | see [qa/README.md](qa/README.md) |
