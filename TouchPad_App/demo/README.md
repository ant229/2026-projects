# Recruiting demo

A college coach types what they need, such as "uncommitted women under 1:55 in the 200 free who
dropped time this season", and gets the high school swimmers who fit.

Every swimmer, team, college, meet and time is invented by `make_data.py`. Nothing comes from
SwimCloud, and the demo is not connected to it.

## Run it

You need Python 3.11 or newer. From this folder:

```bash
python3 make_data.py           # writes data/, the same every time
python3 -m http.server 8123    # then open http://localhost:8123
```

Tests need Node 22 or newer, and the data: `npm test`.

## How a question is answered

1. `app/reader.js` reads the question with fixed rules. It corrects clear misspellings first, such as
   "breastroke". It also lists any words it did not understand.
   Nothing can be excluded yet, so a phrase with "not", "except" or a highest GPA is listed, never guessed at.
2. If words were left over, and the page is open as a Claude artifact, `app/claude.js` asks Claude to
   fill in the same filters. Claude gets the question and the filter list, never any swimmer records.
   When run from this folder there is no Claude, so the rules' answer is used.
3. `clean()` in `app/filters.js` drops anything that is not a real filter, and `search()` finds the swimmers.
4. The page shows the filters it used, who read the question, and anything it could not use.

## Where things are

| File | What it does |
| --- | --- |
| `make_data.py` | Invents four seasons: 528 swimmers, 72 teams, 221 meets, about 68,000 swims with splits, and relays |
| `app/data.js` | Loads the data and works out best times, drops, pacing and points |
| `app/filters.js` | The search |
| `app/reader.js`, `app/claude.js` | The two question readers |
| `app/race.js`, `app/charts.js` | The pool picture and the charts |
| `app/pages/` | The pages |

## What differs from the main app

The demo searches in the browser, not in PostgreSQL. `../db/schema.sql` and the API still cover only
the men's 200 breaststroke. Moving these filters and events there is the next step for a real product.

Splits are recorded every 50, so "first 25" cannot be searched. A question about a relay looks at each
swimmer's own leg, and most legs have a rolling start.

Points are 1000 × (reference time ÷ swim time)³, with reference times made up for the demo. They are
not SwimCloud's Power Index or World Aquatics points. "Strong finish" means the second half slows less
than it does for three quarters of the swimmers in that event, averaged over the last three swims.
