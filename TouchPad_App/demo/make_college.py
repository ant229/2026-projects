"""Invent two college conferences and their 2025-26 season, for the What if page.

make_data.py calls make_college(). It has its own random numbers, so changing it leaves the
recruits and their swims as they are. ../docs/what-if.md describes the result.
"""

import random
from collections import Counter, defaultdict
from datetime import date, timedelta

from make_data import COLLEGES, FEMALE, MALE, NOT_AT_CONFERENCE, REFERENCE, RELAYS, SURNAMES, cs, parts

rng = random.Random(2526)

# Name, coach, and how much slower than an average team it is. The first six are in the first conference.
TEAMS = [
    ("Hallam Valley University", "Maren Thistlewaite", None),  # its roster comes from make_program()
    (COLLEGES[0], "Dalton Iverstrand", -0.014),
    (COLLEGES[1], "Rosalind Garriveau", 0.004),
    (COLLEGES[2], "Everett Kestrelman", -0.006),
    (COLLEGES[3], "Judith Montereal", 0.012),
    (COLLEGES[4], "Calvin Penhallow", 0.0),
    (COLLEGES[5], "Simone Estradello", 0.006),
    ("Wexmoor University", "Warren Olandrey", -0.007),
    ("Cindervale State", "Patrice Wrenfield", 0.0),
    ("Thornquist College", "Leland Zambrello", 0.013),
    ("University of Southmarch", "Anita Hollinrake", -0.005),
    ("Aldervane Tech", "Russell Drummore", 0.003),
]
CONFERENCES = [(1, "Keystone Coast"), (2, "Lantern Valley")]

YARDS = REFERENCE["Y"]
CHAMPIONSHIP_EVENTS = [e for e in YARDS if e not in NOT_AT_CONFERENCE]
DUAL_EVENTS = [e for e in YARDS if e == "1000-free" or e in CHAMPIONSHIP_EVENTS and e not in ("1650-free", "400-im")]
GROUPS = ["free", "distance", "back", "breast", "fly", "im"]
CHAMPIONSHIP_RULES = dict(
    individual=3, total=7, perEvent=None, points=[32, 28, 27, 26, 25, 24, 23, 22, 20, 17, 16, 15, 14, 13, 12, 11, 9, 7, 6, 5, 4, 3, 2, 1])
CHAMPIONSHIP_RULES["relayPoints"] = [2 * p for p in CHAMPIONSHIP_RULES["points"]]
DUAL_RULES = dict(individual=3, total=4, perEvent=4, points=[9, 4, 3, 2, 1], relayPoints=[11, 4, 2])
# Which teams meet on each of three dual weekends, home team first.
DUALS = [(date(2025, 10, 17), "200-free-relay", [(0, 1), (2, 3), (4, 5)]),
         (date(2025, 11, 7), "400-free-relay", [(2, 0), (1, 5), (3, 4)]),
         (date(2026, 1, 16), "200-free-relay", [(0, 3), (4, 1), (5, 2)])]


def reference(swimmer, event):
    return YARDS[event][swimmer["g"] == "F"]


def group_of(event):
    distance, stroke = parts(event)
    return "distance" if stroke == "free" and distance >= 500 else stroke


# ---------- swimmers ----------
# `best` holds the season's best time in every event, though only the events they swim reach the page.
# `owed` holds the events whose best time still has to be swum at some meet.

def hallam_swimmers(program):
    """The roster the rest of the app already uses. Added events stay slower than the conference's last scoring time."""
    for person in program["roster"]:
        first, last = person["name"].split(" ", 1)
        swimmer = dict(first=first, last=last, g=person["g"], year=person["year"])
        best = {event[:-2]: time for event, time in person["times"].items()}
        shown = {e: t / 100 / reference(swimmer, e) - 1 for e, t in best.items()}
        swimmer["owed"] = set(best)
        for event in CHAMPIONSHIP_EVENTS + ["1000-free"]:
            if event not in best:
                near = [b for e, b in shown.items() if group_of(e) == group_of(event)]
                slower = min(near, default=min(shown.values()) + 0.03) + rng.uniform(0.02, 0.06)
                if event in CHAMPIONSHIP_EVENTS:
                    last_scorer = program["cuts"][person["g"]][f"{event}-Y"][2] / 100 / reference(swimmer, event) - 1
                    slower = max(slower, last_scorer + rng.uniform(0.003, 0.04))
                best[event] = cs(reference(swimmer, event) * (1 + slower))
        yield {**swimmer, "best": best}


def rival_swimmers(team_slower, used):
    for gender in "MF":
        level = team_slower + rng.uniform(-0.004, 0.004)
        weak = rng.sample(GROUPS, 2)
        mains = GROUPS * 4
        rng.shuffle(mains)
        for number in range(22):
            while True:
                name = rng.choice(MALE if gender == "M" else FEMALE), rng.choice(SURNAMES)
                if name not in used:
                    used.add(name)
                    break
            main = mains[number]
            talent = level + rng.uniform(0.02, 0.10)
            slower = {group: talent + (0.018 if group in weak else 0) + (0 if group == main else rng.uniform(0.01, 0.07))
                      for group in GROUPS}
            swimmer = dict(first=name[0], last=name[1], g=gender, year=["FR", "SO", "JR", "SR"][number % 4], owed=set())
            swimmer["best"] = {e: cs(reference(swimmer, e) * (1 + slower[group_of(e)] + rng.uniform(0, 0.015)))
                               for e in CHAMPIONSHIP_EVENTS + ["1000-free"]}
            yield swimmer


def add_fifties(swimmer):
    best = swimmer["best"]
    swimmer["fifties"] = {"free": round(best["50-free"] * rng.uniform(1.003, 1.012))}
    for stroke in ("back", "breast", "fly"):
        behind = best[f"100-{stroke}"] / reference(swimmer, f"100-{stroke}") + rng.uniform(-1, 1)
        swimmer["fifties"][stroke] = round(reference(swimmer, f"50-{stroke}") * behind)


# ---------- meets ----------

def enter(squad, events, depths, limit, wanted):
    """Each swimmer's events. Every event is filled to the first depth before any goes to the next."""
    entries, load = defaultdict(list), Counter()
    choices = sorted(((wanted(s, e), s["id"], e, s) for s in squad for e in events), key=lambda c: c[:3])
    for depth in depths:
        for _, number, event, swimmer in choices:
            if load[number] < limit and len(entries[event]) < depth and swimmer not in entries[event]:
                entries[event].append(swimmer)
                load[number] += 1
    return entries


def behind(swimmer, event):
    return swimmer["best"][event] / reference(swimmer, event)


def set_rival_times(everyone, event, targets):
    """Move the rivals' times in one event so the 8th, 16th and 24th places at the championship are the targets."""
    entered = [s for s in everyone if event in s["championship"]]
    hallam = [s["championship"][event] for s in entered if s["team"] == 1]
    rivals = sorted(s["best"][event] for s in entered if s["team"] != 1)
    now = [rivals[place - 1 - sum(t <= target for t in hallam)] for place, target in zip((8, 16, 24), targets)]
    for swimmer in everyone:
        if swimmer["team"] == 1:
            continue
        time = swimmer["best"][event]
        if time <= now[0]:
            time += targets[0] - now[0]
        elif time >= now[2]:
            time += targets[2] - now[2]
        else:
            i = 0 if time <= now[1] else 1
            time = targets[i] + round((time - now[i]) * (targets[i + 1] - targets[i]) / (now[i + 1] - now[i]))
        swimmer["best"][event] = time
        if event in swimmer["championship"]:
            swimmer["championship"][event] = time
            if rng.random() < 0.15:  # had already gone faster in December
                swimmer["best"][event] = round(time * (1 - rng.uniform(0.001, 0.006)))
                swimmer["owed"].add(event)


def enter_championship(squads, cuts):
    """Decide who swims what, and the times. Everything else in the season is measured from these."""
    for squad in squads:
        for event, entered in enter(squad, CHAMPIONSHIP_EVENTS, (4, 5, 22), 3, behind).items():
            for s in entered:
                s["championship"][event] = s["best"][event]
                if s["team"] == 1:
                    if rng.random() < 0.15:
                        s["championship"][event] = round(s["best"][event] * rng.uniform(1.001, 1.006))
                    else:
                        s["owed"].discard(event)
    everyone = [s for squad in squads for s in squad]
    for event in CHAMPIONSHIP_EVENTS:
        set_rival_times(everyone, event, cuts[f"{event}-Y"])
    # Next year's relays need four people with a time for each kind of leg, once the seniors have left.
    for squad in squads:
        for event in ("100-back", "100-breast", "100-fly", "100-free", "200-free"):
            staying = sorted((s for s in squad if s["year"] != "SR"), key=lambda s: (event not in s["championship"], s["best"][event]))
            for s in staying[:4]:
                if event not in s["championship"]:
                    s["owed"].add(event)


def relay_rows(meet, squad, events, slower):
    """The fastest swimmers left for each relay. Nobody swims so many relays that they lose an individual event."""
    most, used = meet["rules"]["total"] - meet["rules"]["individual"], Counter()
    for event in events:
        leg = int(event.split("-")[0]) // 4
        members, times = [], []
        for stroke in RELAYS[event]:
            def time(s):
                return s["fifties"][stroke] if leg == 50 else s["best"][f"{leg}-{stroke}"]
            free = [s for s in squad if s["id"] not in members and used[s["id"]] < most]
            who = min(free, key=time)
            used[who["id"]] += 1
            # Legs after the first have a rolling start.
            times.append(round(time(who) * (1 + rng.uniform(*slower))) - (45 if members else 0))
            members.append(who["id"])
        yield [meet["id"], squad[0]["team"], squad[0]["g"], f"{event}-Y", members, times]


def run_meet(meet, squads, results, relays, relay_events):
    events = DUAL_EVENTS if meet["kind"] == "dual" else CHAMPIONSHIP_EVENTS
    # How far off their best the swimmers are.
    slower = {"championship": (-0.002, 0.006), "invitational": (0.005, 0.022), "dual": (0.02, 0.04)}[meet["kind"]]

    def wanted(s, event):
        # Last chances first: the 1650 and 400 IM are not swum at duals.
        return event not in s["owed"], event in DUAL_EVENTS, behind(s, event) + rng.gauss(0, 0.012)

    for squad in squads:
        if meet["kind"] == "championship":
            results += [[meet["id"], s["id"], f"{e}-Y", s["championship"][e]]
                        for e in CHAMPIONSHIP_EVENTS for s in squad if e in s["championship"]]
        else:
            entries = enter(squad, events, (4,) if meet["kind"] == "dual" else (2, 22), 3, wanted)
            for event in events:
                for s in entries[event]:
                    if event in s["owed"]:
                        share = 0
                    elif event == "1000-free" or meet["kind"] == "invitational" and event not in s["championship"]:
                        share = rng.uniform(0, 0.012)  # nobody swims a faster one at the championship
                    else:
                        share = rng.uniform(*slower)
                    s["owed"].discard(event)
                    results.append([meet["id"], s["id"], f"{event}-Y", round(s["best"][event] * (1 + share))])
        relays += relay_rows(meet, squad, relay_events, slower)


def make_college(program, recruit_names):
    used = recruit_names | {tuple(r["name"].split(" ", 1)) for r in program["roster"]}
    teams, swimmers = [], []
    for number, (name, coach, slower) in enumerate(TEAMS, 1):
        teams.append(dict(id=number, name=name, conference=1 if number <= 6 else 2, coach=coach))
        for swimmer in hallam_swimmers(program) if number == 1 else rival_swimmers(slower, used):
            swimmers.append(dict(id=5001 + len(swimmers), team=number, championship={}, **swimmer))

    meets, results, relays = [], [], []
    for conference, name in CONFERENCES:
        ids = [t["id"] for t in teams if t["conference"] == conference]
        squads = {(team, g): [s for s in swimmers if s["team"] == team and s["g"] == g] for team in ids for g in "MF"}
        for gender in "MF":
            cuts = program["cuts"][gender]
            if conference == 2:  # a little slower than Keystone Coast
                shift = {event: rng.uniform(1.0, 1.012) for event in cuts}
                cuts = {event: [round(cut * shift[event]) for cut in times] for event, times in cuts.items()}
            enter_championship([squads[team, gender] for team in ids], cuts)
        for s in swimmers:
            if s["team"] in ids:
                add_fifties(s)

        def add(title, kind, who, start, days, relay_events):
            rules = DUAL_RULES if kind == "dual" else CHAMPIONSHIP_RULES
            meet = dict(id=len(meets) + 1, name=title, kind=kind, conference=conference, teams=who,
                        start=start, end=start + timedelta(days=days - 1), rules=rules)
            meets.append(meet)
            run_meet(meet, [squads[team, g] for team in who for g in "MF"], results, relays, relay_events)

        add(f"2026 {name} Championships", "championship", ids, date(2026, 2, 18), 4, list(RELAYS))
        add(f"2025 {name} Winter Invitational", "invitational", ids, date(2025, 12, 5), 3, list(RELAYS))
        for start, free_relay, pairs in DUALS:
            for number, (home, away) in enumerate(pairs):
                add(f"{TEAMS[ids[away] - 1][0]} at {TEAMS[ids[home] - 1][0]}", "dual", [ids[home], ids[away]],
                    start + timedelta(days=number % 2), 1, ["200-medley-relay", free_relay])

    kept = ("id", "first", "last", "g", "year", "team", "fifties")
    return dict(
        season=2025, conferences=[dict(id=i, name=f"{name} Conference") for i, name in CONFERENCES], teams=teams,
        swimmers=[{k: s[k] for k in kept} for s in swimmers], meets=meets, results=results, relays=relays)
