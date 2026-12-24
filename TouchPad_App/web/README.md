# Touchpad web page

One page: a search box and a results table. The browser only calls `/api/...` on this server, which
passes the request to the search API at `BACKEND_URL` (default `http://127.0.0.1:8000`).
To change it, set it in the shell or in `web/.env.local`. The shared `../.env` is not read here,
because it holds the database logins.

```bash
npm ci
npm run dev      # http://localhost:3000
```

To work on the page without the database or Python, run `npm run mock` in a second terminal. It
answers with the files in `../contract/examples`. Type an error code such as `rate_limited` to see
that error, or `slow` to see the longer wait.

| Command | What it does |
| --- | --- |
| `npm test` | Page tests, using the contract examples |
| `npm run typecheck` | Checks types |
| `npm run build && npm start` | Production version |
| `npm run types` | Regenerates `lib/contract.ts` after the contract changes |

Next.js adds its own empty `role="alert"` element to every page. Browser tests looking for an error
should use `main [role=alert], form [role=alert]`.
