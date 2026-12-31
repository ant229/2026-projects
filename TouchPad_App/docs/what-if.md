# Roster builder: how it is built

It was called What if until 30 December 2026, so files and code still use that name.

A college coach picks their team, chooses a meet from last season, adds recruits, and sees where each
recruit would place, how the team's points and standing change, and who moves in the lineup.
Everything runs in `demo/`, on invented data.

## Andrew's decisions (29 Dec 2026)

- Invented data, two conferences, with college rosters. Reuse the existing program, colleges and recruits.
- No real login. A menu of coaches stands in for it. The page says that in the real product a coach's
  own account opens What if, and swimmers never see it.
- Score against a chosen meet from last season, with that season's times. The default is the last
  conference championship with seniors removed, and the page says so. No predicted time drops.
- Automatic and manual lineups. Coaches can put a recruit in the events they want.

Claude's choices, which Andrew can change: men and women; seniors leave every team, not only the coach's;
recruits use their best yards time to date; relays count; "before" is the automatic lineup without the recruits,
so the difference is what the recruits add.

## Andrew's decisions (30 Dec 2026)

- The section is called Roster builder. Each coach has a saved list of their own.
- High school seniors and juniors are split, with a bar at the top to switch between them.

How Claude read that, not confirmed: each class has its own plan and is scored without the college swimmers who will
have graduated before it arrives. The sample season is 2025-26 and today is December 2026 in the data, so for the
class of 2027 (seniors) that season's juniors and seniors are gone, and for the class of 2028 (juniors) its sophomores
are gone too. This replaces "seniors removed" above. Incoming classes in between are unknown, so every team is smaller.
Younger recruits can be saved, but by the time they arrive nobody on the sample rosters is left, so they have no plan.

## Data: `core.json` key `college`

It replaces the old `program` key. Times are whole hundredths of a second, in yards.

```
college: {
  season: 2025,                       // the 2025-26 season
  conferences: [{ id, name }],        // 1 is Keystone Coast Conference
  teams:    [{ id, name, conference, coach }],   // 1 is Hallam Valley University; coach is a full name
  swimmers: [{ id, first, last, g, year, team, fifties: { free, back, breast, fly } }],
                                      // id from 5001, never a recruit's id; year FR SO JR SR in that season
                                      // fifties: flat-start 50s from team time trials, for 50-yard relay legs
  meets:    [{ id, name, kind, conference, teams: [id], start, end, rules }],
                                      // kind: championship, invitational or dual
  results:  [[meet, swimmer, event, time]],       // event such as "200-free-Y"; one row for each swim
  relays:   [[meet, team, g, event, [4 swimmer ids], [4 leg times]]]  // such as "400-medley-relay-Y"
}
rules: { individual, total, perEvent, points: [...], relayPoints: [...] }
```

`individual` and `total` cap one swimmer's individual events and events including relays. `perEvent` caps
one team's swimmers in one event, or is null. All events are timed finals. Each team has at most one relay per event.
Championship and invitational: 3, 7, null, 24 places
(32 28 27 26 25 24 23 22 20 17 16 15 14 13 12 11 9 7 6 5 4 3 2 1), relays double.
Dual: 3, 4, 4, points 9 4 3 2 1, relays 11 4 2.

`store.college` adds maps to that: `teamById`, `swimmerById`, `meetById`, and `bests` (swimmer id -> { event: time },
the season's best). `useTeam(store, teamId)` in `app/data.js` points `store.program` (same shape as before:
name, conference, cuts, roster) and `store.gaps` at that team. A new store starts on team 1.
`cuts` are the 8th, 16th and 24th places at that conference's last championship.

## Scoring: `app/whatif.js`, plain functions, no page code

```
meetsFor(store, teamId)                       -> meets, championship first, then newest first
goneBy(store, grad)                           -> college years that graduate before that high school class arrives
makeScenario(store, { team, gender, meet, gone })      // gone: college years left out; ids for team and meet
                                              -> scenario { team, gender, meet, rules, events, relays, squad, ... }
withRecruits(scenario, store, recruitIds)     -> scenario whose squad also has those recruits
   squad: [{ id, name, recruit, year, times: { event: cs }, legs: { "50-back": cs, ... } }]
automaticLineup(scenario, pins = {})          -> lineup; pins: { recruitId: [events] } means exactly those individual events
cleanLineup(scenario, lineup)                 -> the lineup without anything unknown or over a limit
refusal(scenario, lineup, id, event, leg)     -> null, or a short reason this swimmer cannot be added (leg only for relays)
scoreMeet(scenario, lineup)                   -> { standings: [{ team, name, points, place }], points, place,
                                                 events: { event: [{ id, name, team, time, place, points }] },
                                                 relays: { event: [{ team, name, members, time, place, points }] } }
placings(scenario, lineup, recruit)           -> [{ event, time, place, points }] for every event the recruit has a time in,
                                                 each as if they alone were added to that lineup; best points first
whatChanged(before, after, scenario)          -> [{ id, name, recruit, before: { events, points }, after: { events, points } }]
                                                 own swimmers whose individual events or points differ
suggestions(scenario, lineup, recruits, n)    -> [{ recruit, points, best }] most points from their three best placings
```

`lineup` is `{ events: { event: [id] }, relays: { event: [id, id, id, id] } }`; an unfilled relay leg is null and
an unfinished relay scores nothing. It is plain JSON, so it can be saved.

- Own swimmers use the time they swam at the chosen meet, or their season best if they did not swim that event there.
  Recruits use their best time to date. Without a time, a swimmer cannot be entered.
- A relay leg is the swimmer's own 50 (`fifties`), 100 or 200 time, less 45 hundredths for legs 2 to 4.
- Rivals keep the swims they made at that meet. Swims by graduates go and everyone below moves up. A
  rival relay that loses one takes the team's fastest remaining swimmer for that leg, from those still under the limit on
  events if there are any.
- Ties share the place and split the points. Points can be fractions.
- The automatic lineup always obeys the rules, and gives the same answer every time. It searches from several starting orders
  and keeps the best. It can still miss the true best by a few points. With 8 recruits it takes under 100 ms.

## Page

| Address | What it shows |
| --- | --- |
| `#coach` | The menu of coaches, by conference, and the note about real accounts |
| `#roster` | Roster builder. With no coach picked, it shows the menu instead. `#whatif` still works |

The page calls them potential recruits. Everyone picked is listed in a side menu with their events, which stays
in view on a computer and sits under the standings on a phone. The potential roster lists the swimmers still in
college when the class arrives, in the year they will be in, with the potential recruits first. The standings before and after are side by side.

The star, on every list and swimmer page, saves a swimmer to the current coach's potential recruits, in this browser. Swimmers starred
before a coach is picked go with the first coach picked. Roster builder
shows that list with a switch for each swimmer: only those switched on (up to 8) count in the lineup and points, and
the ticked events are kept while a swimmer is off. Taking a star away also takes the swimmer out of that coach's plans.
Swimmers committed elsewhere can be starred to compare, but their switch is disabled. The add box takes a
name or the same questions as the main search, read by the built-in rules only; adding there stars and switches on.

On a phone (760px and narrower) the standings are one table with both scores on each team's row, each lineup event is
one line that opens one at a time, and the roster and "Who moves" start with their top five rows. Computers show it all.

The menu choice and each plan (meet, graduates, recruits, pins, lineup) stay in this browser. For a coach signed in to an
account, their team, list and plans come from the account instead (see `../demo/README.md`). The Roster builder link
shows only once a coach is picked.
