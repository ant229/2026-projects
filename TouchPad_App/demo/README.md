# Recruiting demo

A college coach types what they need, such as "uncommitted women under 1:55 in the 200 free who
dropped time this season", and gets the high school swimmers who fit.

Every swimmer, team, college, meet and time is invented by `make_data.py`. Nothing comes from
SwimCloud, and the demo is not connected to it.

## Run it

You need Python 3.11 or newer and Node 22. From this folder:

```bash
npm ci
npm run build    # writes data/, the same every time, and dist/
npm start        # then open http://localhost:8123
```

`npm test` needs the build first. To include the database tests, set `TEST_DATABASE_URL` to an empty
PostgreSQL database. They replace its `touchpad` and `accounts` schemas.

`npm run test:browser` opens the built site in a real browser. The first time, run
`npx playwright install chromium`. No test ever asks the real Claude, so none of them cost money.
GitHub runs every test on each pull request that changes `TouchPad_App/`.

## Put it online

The site runs on Vercel, with Supabase holding the data. It works with neither a database nor a
Claude key, so each can be added later.

1. In Vercel, add a new project from this repository. Set **Root Directory** to `TouchPad_App/demo`.
   Leave the build settings alone, because `vercel.json` has them.
2. Before the first deployment, or later under **Settings > Environment Variables**, add
   `ANTHROPIC_API_KEY`. Never put it in a file or a chat.
3. In the project's **Storage** tab, create a Supabase database and connect it, with no prefix on
   its variables. This sets `POSTGRES_URL` and `POSTGRES_URL_NON_POOLING`.
4. Redeploy. The build fills the database. A change to any setting also needs a redeploy.
5. Open `/api/status` on the site. It says whether the database, the key and the alert emails are set up.

### Get an email when something breaks

1. Make a free account at [resend.com](https://resend.com) with the address that should get the alerts.
   Until you add your own domain there, Resend sends only to that address.
2. Create an API key in Resend. In Vercel, under **Settings > Environment Variables**, add it as
   `RESEND_API_KEY` and the address as `ALERT_EMAIL`, for Production only. Then redeploy.
3. Send a test, which should arrive within a minute:

   ```bash
   curl -X POST https://touchpad-six.vercel.app/api/problem -H 'content-type: application/json' -d '{"message":"Test alert"}'
   ```

You get an email when a page breaks in someone's browser, Claude can't read a question or reaches its
daily limit, or the database or swim data can't be read. Each kind is emailed at most once an hour, so
one email can stand for many failures. If Vercel itself is down, nothing is sent.

Things to know:

- **Anyone with the address can use the site.** Signing in only adds a saved list and plans (see Coach accounts). Claude reads at most 10
  questions a minute for one visitor and 200 a day in total (`server/limits.js`). Without the
  database those limits are rough, so also set a monthly spend limit in the Claude Console.
- **A question Claude has read before costs nothing.** Its answer is kept for up to 30 days in Vercel's
  Runtime Cache, which is free and needs no setup (`server/answers.js`). The question itself is not kept,
  but the answer can hold a name from it and any words Claude could not use. Saved answers do not count
  toward the limits. A change to the model or the instructions starts fresh.
- **Free Supabase projects pause when idle.** The site then uses its bundled copy of the same sample data.
- **Edits made in Supabase show on the site within about two minutes.** They last until the sample
  data or `db/schema.sql` changes, when the next deployment replaces the sample data. Accounts stay. The loader refuses
  to replace data whose `source` in `touchpad.dataset` is not `sample`.
- **`privacy.html` describes what the site does with data.** Update it in the same change as anything that
  stores or sends something new, such as accounts.

## How a question is answered

1. `app/reader.js` reads the question with fixed rules. It corrects clear misspellings first, such as
   "breastroke". It also lists any words it did not understand.
   Nothing can be excluded yet, so a phrase with "not", "except" or a highest GPA is listed, never guessed at.
2. If words were left over, `app/claude.js` asks Claude to fill in the same filters. Claude gets the
   question, the current search and the filter list, never any swimmer records. The website asks through
   `api/read.js`, which holds the key. A Claude artifact asks on the viewer's own account. With no
   Claude, the rules' answer is used.
3. `clean()` in `app/filters.js` drops anything that is not a real filter, and `search()` finds the swimmers.
4. The page shows the filters it used, who read the question, and anything it could not use.

### Which Claude model reads questions

The site uses Claude Haiku 5.5, the cheapest. How well it reads hard questions has not been measured yet.

`npm run compare` asks four Claude setups the same 37 hard questions twice each, and prints how many each
one read correctly, what it cost and how long it took. It needs a Claude key and spends about $2 of it.
To switch, change `MODEL` in `server/reader.js`. The number of swimmers makes no difference to the choice,
because Claude never sees them. The questions are in `scripts/compare_questions.js`.

## Roster builder

A coach picks themselves from a menu, saves recruits, switches between high school seniors and juniors, and sees the change in points, places and lineup
at a meet from last season. The menu is for the demo and protects nothing. A coach with an account
skips it, because signing in opens their own team.
`../docs/what-if.md` has the rules, the data and the choices behind it.

## Coach accounts

They need the database, and appear by themselves once it is connected. There is no public sign-up. The owner invites
each coach in Supabase's SQL editor, with the team's name exactly as the site shows it:

```sql
select accounts.invite('coach@school.edu', 'Dana Reyes', 'Hallam Valley University');
```

It answers with the end of a link, `/#join-...`. Put the site's address in front and email it to that coach only, because
whoever opens it first sets the password. It works once, for 7 days. Run the same line again when a coach forgets their
password. To delete a coach and everything they saved: `delete from accounts.coaches where email = 'coach@school.edu';`

- **The server decides who is asking.** The cookie holds a random code, and the team and list come from the account it
  belongs to. An id sent by the page can only make a request fail.
- **Each change is sent by itself,** such as "add swimmer 12". It waits in the browser until the server confirms it, so
  a lost connection or an ended session loses nothing, and sending it twice does no harm. When two devices change
  the same plan, the later one wins.
- **Accounts live in their own `accounts` schema** (`db/accounts.sql`), which no deployment ever replaces. The code
  behind them is `server/accounts.js`. Its `checkPassword()` is the part a SwimCloud sign-in would replace.
- **The sample swimmers stay public.** Sign-in protects what a coach saves, not the data, which every visitor downloads.

## Where things are

| File | What it does |
| --- | --- |
| `make_data.py` | Invents four seasons: 528 swimmers, 72 teams, 221 meets, about 68,000 swims with splits, and relays |
| `make_college.py` | Invents two college conferences: 12 teams, 528 swimmers, 22 meets and their coaches |
| `app/data.js` | Loads the data and works out best times, drops, pacing and points |
| `app/filters.js` | The search |
| `app/reader.js`, `app/claude.js` | The two question readers. `app/reader/` holds the steps of the first |
| `app/whatif.js` | Roster builder: scores a meet, places recruits and builds the best lineup |
| `app/planner.js`, `app/whatif-events.js` | Roster builder: the coach's saved plan, and what each click changes |
| `app/charts.js` | The charts |
| `app/pages/` | The pages |
| `privacy.html` | The privacy policy and contact address |
| `app/report.js`, `server/alerts.js` | Error reports from browsers, and the alert emails |
| `app/account.js`, `app/account-events.js` | Signing in, and sending a coach's changes to their account |
| `api/` | The site's addresses: data files, Claude reading, accounts, error reports and status |
| `server/` | Database connection, accounts, limits and the Claude request behind them |
| `db/` | The Supabase tables, for the sample data and for accounts, and Supabase's public certificate, used to check the connection |
| `scripts/` | Build, database loading, a local server, and the Claude model comparison |
| `tests/` | `questions.test.js` makes up thousands of questions with known answers, and `answers.test.js` checks the search against a separate calculation |

## What differs from the main app

The demo's database covers every event, while `../db/schema.sql` and `../backend` cover only the men's
200 breaststroke. The demo still searches in the browser: the server sends it all the data. That is
fine for invented swimmers. Before any real data goes in, the search has to move to the server, behind sign-in.

Splits are recorded every 50, so "first 25" cannot be searched. A question about a relay looks at each
swimmer's own leg, and most legs have a rolling start.

Points are 1000 × (reference time ÷ swim time)³, with reference times made up for the demo. They are
not SwimCloud's Power Index or World Aquatics points. "Strong finish" means the second half slows less
than it does for three quarters of the swimmers in that event, averaged over the last three swims.
