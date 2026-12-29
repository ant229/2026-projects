"""Invent the demo's swimmers, teams, meets, swims, splits and relays.

Every person, team, town, college and time comes from the lists and formulas below. Nothing is
copied from SwimCloud. The same seed always gives the same data. make_college.py adds the college teams.

Run: python3 make_data.py      (writes data/core.json, data/swims.csv and data/relays.csv)
"""

import csv
import json
import random
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

rng = random.Random(2027)
OUT = Path(__file__).parent / "data"
AS_OF = date(2026, 12, 24)
SEASONS = [2023, 2024, 2025, 2026]  # the year each season starts, in September

# Reference times in seconds: about what an outstanding high school senior swims.
REFERENCE = {
    "Y": {
        "50-free": (19.6, 22.2), "100-free": (43.0, 48.3), "200-free": (94.5, 104.5),
        "500-free": (256, 278), "1000-free": (530, 575), "1650-free": (890, 960),
        "100-back": (46.5, 52.0), "200-back": (101.5, 112.5),
        "100-breast": (52.5, 59.5), "200-breast": (113.5, 128.5),
        "100-fly": (46.5, 52.0), "200-fly": (103.5, 115.0),
        "200-im": (104.5, 116.0), "400-im": (223, 247),
        "50-back": (21.6, 24.2), "50-breast": (24.2, 27.4), "50-fly": (21.0, 23.6), "100-im": (48.5, 54.2),
    },
    "L": {
        "50-free": (22.6, 25.3), "100-free": (49.8, 54.8), "200-free": (109, 119),
        "400-free": (232, 250), "800-free": (482, 514), "1500-free": (920, 985),
        "50-back": (25.6, 28.8), "100-back": (55.0, 60.5), "200-back": (120, 131),
        "50-breast": (28.0, 31.4), "100-breast": (61.5, 68.0), "200-breast": (133, 147.5),
        "50-fly": (24.0, 26.7), "100-fly": (53.0, 59.0), "200-fly": (118.5, 130.5),
        "200-im": (121.5, 133.5), "400-im": (260, 283),
    },
}
RELAYS = {
    "200-medley-relay": ["back", "breast", "fly", "free"], "400-medley-relay": ["back", "breast", "fly", "free"],
    "200-free-relay": ["free"] * 4, "400-free-relay": ["free"] * 4, "800-free-relay": ["free"] * 4,
}
# Raced at club meets, but not at a college conference meet.
NOT_AT_CONFERENCE = {"1000-free", "50-back", "50-breast", "50-fly", "100-im"}
HIGH_SCHOOL_EVENTS = ["200-free", "200-im", "50-free", "100-fly", "100-free", "500-free", "100-back", "100-breast"]

STATES = {
    "VA": "Mid-Atlantic", "MD": "Mid-Atlantic", "PA": "Mid-Atlantic", "NJ": "Mid-Atlantic",
    "NC": "South", "GA": "South", "FL": "South", "TX": "South",
    "MA": "North and West", "OH": "North and West", "IL": "North and West", "CA": "North and West",
}
TOWNS = {
    "VA": ["Harrow Creek", "Eastmere", "Tolliver Station"], "MD": ["Pell Harbor", "Larkfield", "Stony Marsh"],
    "PA": ["Quarry Bend", "Millrace", "Upper Fenwick"], "NJ": ["Dunewick", "Farrow Hills", "Port Ansel"],
    "NC": ["Pine Hollow", "Cape Merrin", "Redbank Falls"], "GA": ["Magnolia Fork", "Tarrant Hill", "Okalee"],
    "FL": ["Coral Reach", "Palm Inlet", "Lake Verity"], "TX": ["Mesquite Crossing", "Bluebonnet Park", "Rio Alto"],
    "MA": ["North Tilbury", "Saltmarsh", "Wexcombe"], "OH": ["Buckthorn", "Lake Darrow", "Marlow Heights"],
    "IL": ["Prairie Glen", "Oakhurst Bay", "Carrow Lake"], "CA": ["Mira Costa Vista", "Alder Canyon", "San Lucero"],
}
CLUB_NAMES = ["Aquatics", "Swim Club", "Tidebreakers", "Barracudas", "Racing Club", "Marlins",
              "Riptide", "Otters", "Stingrays", "Wave", "Torpedoes", "Kingfishers"]
MALE = """Aiden Mateo Caleb Jonah Elias Theo Marcus Dev Kenji Liam Owen Rafael Silas Nolan Andre Felix Gavin Hugo Isaac
Jasper Kai Leo Micah Nico Oscar Preston Quinn Rowan Soren Tobias Victor Wesley Xavier Zane Amir Bennett Cole Desmond
Emmett Finn Grant Hayes Ian Jude Kiran Luca Miles Nathan Omar Reid""".split()
FEMALE = """Ava Maya Clara Naomi Elena Tessa Priya Hana Lila Nora Sofia Ivy Juliet Camille Daphne Esme Freya Greta Harper
Imani Jade Keira Lucia Mila Nadia Opal Paige Reese Sasha Talia Uma Vera Willa Yara Zoe Anika Brooke Celia Delia Eden
Fiona Gemma Hazel Iris Joanna Kaia Leona Margot Noelle Phoebe""".split()
# Made-up or altered surnames, so a sample swimmer is unlikely to share a name with a real one.
SURNAMES = """Ashgrove Brackwell Calloran Dunmere Ellerby-Voss Fenholt Garriveau Hollinrake Iverstrand Jessamyn Kestrelman
Larkspire Marchbanke Nettlewood Okonwale Pemberwick Quillfeather Ravensholt Sallowby Thistlewaite Umberton Vasquera
Wrenfield Yarborne Zellwood Adeyomi-Clarke Bellacourt Castellmare Delacroy Eversleigh Fontanero Gallowmere Hartsong
Ishikura Jorvendal Kowalenski Lindqvale Montereal Nakasuji Oyelarune Patelwar Quintanello Rosendahlen Santorelle
Tranholm Ulvestrand Villanuevo Whitlocke-Rey Xiangford Yoshimaru Zambrello Abernast Birchmere Coldwater-Li Drummore
Estradello Farthingale Greystoke-Ng Havilande Inverlane Kapoorish Lockridge-Bae Mbekiwa Northcrest Olandrey Penhallow
Rahmanti Silverthorne Tamsworth Underhay Valdermoor Winterbourne-Cho Ainsleigh Boatwrighte Chenoweth-Diaz Dragomire
Everhartt Fairbairne Gundersohn Hyacinthe Kuznetsaro Lamontagne-Fox Mirandello Nwosuke Ortegana Pritchardson Rutherglen
Stavroule Takahara Vanterpole Weatherby-Singh""".split()
MAJORS = ["Engineering", "Biology", "Business", "Computer science", "Economics", "Nursing", "Psychology",
          "Education", "Political science", "Undecided"]
COLLEGES = ["Brannock College", "Lakeshore State", "Tarleton Ridge University", "University of Eastmarch",
            "Corwin Tech", "St. Aldric's College"]


def cs(seconds):
    return round(seconds * 100)


def parts(event):
    distance, stroke = event.split("-", 1)
    return int(distance), stroke


# ---------- people ----------

def make_teams():
    teams = []
    names = CLUB_NAMES * 3
    rng.shuffle(names)
    for state, towns in STATES_TOWNS:
        for town in towns:
            teams.append(dict(id=len(teams) + 1, name=f"{town} {names.pop()}", type="club", city=town, state=state))
        for town in towns:
            teams.append(dict(id=len(teams) + 1, name=f"{town} High School", type="high school", city=town, state=state))
    return teams


STATES_TOWNS = list(TOWNS.items())


def make_swimmer(number, gender, state, teams, used):
    while True:
        name = (rng.choice(MALE if gender == "M" else FEMALE), rng.choice(SURNAMES))
        if name not in used:
            used.add(name)
            break
    clubs = [t for t in teams if t["state"] == state and t["type"] == "club"]
    schools = [t for t in teams if t["state"] == state and t["type"] == "high school"]
    home = rng.randrange(3)
    grad = rng.choices([2027, 2028, 2029, 2030], [30, 30, 24, 16])[0]
    # Ability: how far behind the reference time the swimmer will be as a high school senior.
    talent = min(0.17, max(0.004, rng.gammavariate(4.2, 0.018)))
    main, second = rng.sample(["free", "back", "breast", "fly", "im"], 2)
    stroke = {s: rng.uniform(0.035, 0.085) for s in ["free", "back", "breast", "fly", "im"]}
    stroke[main], stroke[second] = 0.0, rng.uniform(0.004, 0.025)
    stroke["free"] = min(stroke["free"], rng.uniform(0.01, 0.05))
    committed = grad == 2027 and rng.random() < 0.5 or grad == 2028 and rng.random() < 0.08
    base = 183 if gender == "M" else 170
    public = dict(
        id=number, first=name[0], last=name[1], g=gender, grad=grad, state=state, city=TOWNS[state][home],
        club=(clubs[home] if rng.random() < 0.8 else rng.choice(clubs))["id"], hs=schools[home]["id"],
        gpa=round(min(4.0, max(2.4, rng.gauss(3.5, 0.33))), 2), major=rng.choice(MAJORS),
        cm=round(rng.gauss(base, 6)), commit=rng.choice(COLLEGES) if committed else None,
    )
    private = dict(
        talent=talent, stroke=stroke, range=rng.uniform(-1, 1),  # -1 is a sprinter, 1 a distance swimmer
        growth=rng.uniform(0.5, 1.6), pacing=rng.gauss(0.025, 0.018),
        season={y: rng.gauss(0, 0.006) for y in SEASONS},
        first_season=max(2023, grad - 6), long_course=rng.gauss(0, 0.008),
    )
    if rng.random() < 0.12:
        private["season"][2026] -= rng.uniform(0.015, 0.035)  # a breakthrough this season
    return public, private


AGE_GAP = {"M": [0, 0.013, 0.032, 0.062, 0.105, 0.16, 0.22], "F": [0, 0.008, 0.019, 0.036, 0.062, 0.10, 0.15]}


def distance_position(distance):
    return {50: -1, 100: -0.6, 200: 0, 400: 0.55, 500: 0.55, 800: 0.85, 1000: 0.85, 1500: 1, 1650: 1}[distance]


def expected(swimmer, private, event, course, when):
    """A rested swimmer's expected time on a date, before any luck on the day."""
    distance, stroke = parts(event)
    years_left = max(0, (date(swimmer["grad"], 6, 1) - when).days / 365.25)
    low = min(5, int(years_left))
    curve = AGE_GAP[swimmer["g"]]
    age = curve[low] + (curve[low + 1] - curve[low]) * min(1, years_left - low)
    season = when.year if when.month >= 9 else when.year - 1
    gap = abs(private["range"] - distance_position(distance)) * 0.022
    slower = (private["talent"] + private["stroke"][stroke] + gap + age * private["growth"]
              + private["season"][season] + (private["long_course"] if course == "L" else 0))
    return REFERENCE[course][event][swimmer["g"] == "F"] * (1 + slower)


# ---------- splits ----------

def split_weights(swimmer_private, event):
    distance, stroke = parts(event)
    count = distance // 50
    if stroke == "im":
        legs = [0.214, 0.2545, 0.289, 0.2425]
        s = swimmer_private["stroke"]
        legs = [w * (1 + (s[k] - 0.04) * 0.45) for w, k in zip(legs, ["fly", "back", "breast", "free"])]
        if count == 2:
            return [legs[0] + legs[1], legs[2] + legs[3]]
        if count == 4:
            return legs
        return [w * half for i, w in enumerate(legs) for half in ((0.94, 1.06) if i == 0 else (1.0, 1.0))]
    dive = 0.03 if stroke == "back" else 0.065
    fade = swimmer_private["pacing"] + (0.018 if stroke in ("breast", "fly") else 0)
    weights = [1 + fade * i / max(1, count - 1) for i in range(count)]
    weights[0] -= dive
    if count >= 4:
        weights[-1] -= 0.012 if count == 4 else 0.03
    return weights


def make_splits(private, event, time_cs):
    if parts(event)[0] == 50:
        return []
    weights = [w * (1 + rng.gauss(0, 0.0045)) for w in split_weights(private, event)]
    legs = [round(time_cs * w / sum(weights)) for w in weights]
    legs[-1] += time_cs - sum(legs)
    return legs


# ---------- meets ----------

def make_meets():
    meets = []

    def add(name, start, days, course, kind, scope, taper, state=None):
        if start + timedelta(days=days - 1) > AS_OF:
            return
        host = state or rng.choice(scope)
        meets.append(dict(
            id=len(meets) + 1, name=name, start=start, end=start + timedelta(days=days - 1),
            city=rng.choice(TOWNS[host]), state=host, course=course, kind=kind, scope=scope, taper=taper))

    regions = defaultdict(list)
    for state, region in STATES.items():
        regions[region].append(state)
    for year in SEASONS:
        later = year + 1
        for state in STATES:
            add(f"{year} {state} Fall Open", date(year, 10, 7) + timedelta(days=(5 - date(year, 10, 7).weekday()) % 7), 2, "Y", "open", [state], 0.028, state)
            # High school seasons fall at different times of year in Florida and California.
            champs = {"FL": date(year, 11, 12), "CA": date(later, 5, 7)}.get(state, date(later, 2, 18))
            for name, start, taper in [("High School Invitational", champs - timedelta(days=35), 0.026),
                                       ("High School State Championships", champs, 0.004)]:
                add(f"{start.year} {state} {name}", start, 2, "Y", "high school", [state], taper, state)
            add(f"{later} {state} Club Championships", date(later, 3, 9), 4, "Y", "championship", [state], 0.001, state)
            add(f"{later} {state} Long Course Opener", date(later, 5, 23), 2, "L", "open", [state], 0.024, state)
        for region, states in regions.items():
            add(f"{year} {region} Winter Invitational", date(year, 12, 9), 4, "Y", "championship", states, 0.008)
            add(f"{later} {region} Summer Championships", date(later, 7, 15), 4, "L", "championship", states, 0.002)
        add(f"{later} Junior National Showcase", date(later, 3, 25), 4, "Y", "national", list(STATES), 0.0)
        add(f"{later} Summer Junior Nationals", date(later, 8, 3), 4, "L", "national", list(STATES), 0.0)
    meets.sort(key=lambda m: m["start"])
    for number, meet in enumerate(meets, 1):
        meet["id"] = number
    return meets


def heats(entries):
    """Number the heats slowest to fastest, and give each heat's fastest swimmer the middle lane."""
    lanes = [4, 5, 3, 6, 2, 7, 1, 8]
    ordered = sorted(entries, key=lambda e: e["seed"] or 10**7)
    groups = [ordered[i:i + 8] for i in range(0, len(ordered), 8)]
    for index, group in enumerate(groups):
        for lane, entry in zip(lanes, group):
            entry["heat"], entry["lane"] = len(groups) - index, lane


def rank(entries, first=1):
    legal = sorted((e for e in entries if not e["dq"]), key=lambda e: e["time"])
    place = {}
    for position, entry in enumerate(legal, first):
        tied = place.get(entry["time"])
        entry["place"] = place[entry["time"]] = tied or position
    for entry in entries:
        if entry["dq"]:
            entry["place"] = 0


def swim(person, meet, event, day, extra, seed):
    public, private = person
    time = expected(public, private, event, meet["course"], day) * (1 + meet["taper"] + extra + abs(rng.gauss(0, 0.007)) - 0.003)
    time_cs = cs(time)
    return dict(person=person, event=event, day=day, seed=seed, time=time_cs, dq=rng.random() < 0.004,
                splits=make_splits(private, event, time_cs))


def pick_events(person, meet, day):
    public, private = person
    pool = HIGH_SCHOOL_EVENTS if meet["kind"] == "high school" else list(REFERENCE[meet["course"]])
    index = public["g"] == "F"
    strength = {e: expected(public, private, e, meet["course"], day) / REFERENCE[meet["course"]][e][index] for e in pool}
    ordered = sorted(pool, key=strength.get)
    count = {"high school": 2, "open": 5, "championship": 6, "national": 5}[meet["kind"]]
    count = min(count, len(ordered))
    # Mostly best events, plus the odd one off the usual list.
    chosen = ordered[:count - 1] + [rng.choice(ordered[count - 1:count + 3])]
    if meet["kind"] == "national":
        chosen = [e for e in chosen if strength[e] < 1.095]
    return chosen


def run_meet(meet, people, best, swims, relays):
    entries = defaultdict(list)
    order = list(REFERENCE[meet["course"]])
    length = (meet["end"] - meet["start"]).days + 1
    entrants = []
    for person in people:
        public, private = person
        season = meet["start"].year if meet["start"].month >= 9 else meet["start"].year - 1
        grade = 12 - (public["grad"] - season - 1)
        if public["state"] not in meet["scope"] or season < private["first_season"]:
            continue
        if meet["kind"] == "high school" and grade < 9 or rng.random() < 0.08:
            continue
        entrants.append(person)
        for event in pick_events(person, meet, meet["start"]):
            entries[public["g"], event].append(person)

    prelims = meet["kind"] in ("championship", "national") or "State Championships" in meet["name"]
    for (gender, event), field in sorted(entries.items()):
        day = meet["start"] + timedelta(days=order.index(event) % length)
        first = [swim(p, meet, event, day, 0.004 if prelims else 0, best.get((p[0]["id"], event, meet["course"]))) for p in field]
        heats(first)
        rank(first)
        has_final = prelims and len(first) >= 5 and parts(event)[0] < 800
        rounds = [("P" if has_final else "T", first)]
        if has_final:
            qualified = sorted((e for e in first if not e["dq"]), key=lambda e: e["time"])
            for number, group in enumerate([qualified[:8], qualified[8:16]]):
                if number and len(group) < 4:
                    continue
                final = [swim(e["person"], meet, event, day, 0, e["time"]) for e in group]
                heats(final)
                for entry in final:
                    entry["heat"] = number + 1  # 1 is the A final, 2 the B final
                rank(final, 1 + 8 * number)
                rounds.append(("F", final))
        for name, group in rounds:
            for e in group:
                who = e["person"][0]
                swims.append((who["id"], meet["id"], f"{event}-{meet['course']}", name, (day - meet["start"]).days, e["heat"], e["lane"],
                              e["place"], e["seed"] or "", e["time"], " ".join(map(str, e["splits"]))))
                key = who["id"], event, meet["course"]
                if not e["dq"]:
                    best[key] = min(best.get(key, e["time"]), e["time"])

    if prelims and meet["kind"] != "national":
        run_relays(meet, entrants, relays)


def run_relays(meet, entrants, relays):
    team_key = "hs" if meet["kind"] == "high school" else "club"
    events = ["200-medley-relay", "200-free-relay", "400-free-relay"] if team_key == "hs" else list(RELAYS)
    if meet["course"] == "L":
        events = ["400-medley-relay", "400-free-relay", "800-free-relay"]
    squads = defaultdict(list)
    for person in entrants:
        squads[person[0]["g"], person[0][team_key]].append(person)
    for event in events:
        leg = {"200": 50, "400": 100, "800": 200}[event.split("-")[0]]
        for gender in "MF":
            field = []
            for (g, team), squad in squads.items():
                if g != gender or len(squad) < 4:
                    continue
                members, legs = [], []
                for position, stroke in enumerate(RELAYS[event]):
                    times = {p[0]["id"]: expected(*p, f"{leg}-{stroke}", meet["course"], meet["start"])
                             for p in squad if p[0]["id"] not in members}
                    who = min(times, key=times.get)
                    flying = 0 if position == 0 else -0.45
                    members.append(who)
                    legs.append(cs(times[who] * (1 + meet["taper"] + abs(rng.gauss(0, 0.006))) + flying))
                field.append(dict(team=team, members=members, legs=legs, time=sum(legs), dq=rng.random() < 0.015))
            if len(field) < 2:
                continue
            rank(field)
            for e in field:
                relays.append((meet["id"], f"{event}-{meet['course']}", gender, e["team"], e["place"], e["time"],
                               " ".join(map(str, e["members"])), " ".join(map(str, e["legs"]))))


# ---------- the coach's own program ----------

def make_program():
    """An invented college, its conference's scoring times, and a roster with some clear gaps. make_college.py builds on it."""
    cuts, roster = {"M": {}, "F": {}}, []
    for gender in "MF":
        for event, reference in REFERENCE["Y"].items():
            if event in NOT_AT_CONFERENCE:
                continue
            base = reference[gender == "F"]
            wobble = rng.uniform(-0.004, 0.004)
            cuts[gender][f"{event}-Y"] = [cs(base * (1 + gap + wobble)) for gap in (0.048, 0.072, 0.098)]
        weak = {"M": ["breast", "fly"], "F": ["back", "distance"]}[gender]
        for number in range(22):
            first, last = rng.choice(MALE if gender == "M" else FEMALE), rng.choice(SURNAMES)
            main = rng.choice(["free", "back", "breast", "fly", "im", "distance"])
            if main in weak and number > 3:
                main = "free"
            level = rng.uniform(0.02, 0.10)
            times = {}
            for event, reference in REFERENCE["Y"].items():
                if event in NOT_AT_CONFERENCE - {"1000-free"}:
                    continue
                distance, stroke = parts(event)
                group = "distance" if stroke == "free" and distance >= 500 else stroke
                if group == main or rng.random() < 0.12:
                    behind = level + (0 if group == main else 0.045) + rng.uniform(0, 0.02)
                    times[f"{event}-Y"] = cs(reference[gender == "F"] * (1 + behind))
            roster.append(dict(name=f"{first} {last}", g=gender, year=["FR", "SO", "JR", "SR"][number % 4], times=times))
    return dict(name="Hallam Valley University", conference="Keystone Coast Conference", cuts=cuts, roster=roster)


def lines(records):
    return "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":"), default=str) for r in records) + "\n]"


def main():
    teams = make_teams()
    used, people = set(), []
    for state in STATES:
        for number in range(44):
            people.append(make_swimmer(1001 + len(people), "MF"[number % 2], state, teams, used))
    meets = make_meets()
    best, swims, relays = {}, [], []
    for meet in meets:
        run_meet(meet, people, best, swims, relays)

    OUT.mkdir(exist_ok=True)
    public_meets = [{k: v for k, v in m.items() if k not in ("scope", "taper")} for m in meets]
    from make_college import make_college  # here, because it uses the lists in this file
    college = make_college(make_program(), set(used))
    sizes = {}  # lets the page notice a file that arrived incomplete
    for name, header, rows in [
        ("swims", "swimmer,meet,event,round,day,heat,lane,place,seed,time,splits", swims),
        ("relays", "meet,event,gender,team,place,time,swimmers,legs", relays),
    ]:
        with open(OUT / f"{name}.csv", "w", newline="") as file:
            writer = csv.writer(file, lineterminator="\n")
            writer.writerow(header.split(","))
            writer.writerows(rows)
        sizes[name] = (OUT / f"{name}.csv").stat().st_size
    many = ("swimmers", "meets", "results", "relays")
    college_text = ",\n".join(f'"{key}":{lines(value) if key in many else json.dumps(value)}' for key, value in college.items())
    (OUT / "core.json").write_text(
        f'{{"asOf":"{AS_OF}",\n"bytes":{json.dumps(sizes)},\n"regions":{json.dumps(STATES)},\n"reference":{json.dumps(REFERENCE)},\n'
        f'"teams":{lines(teams)},\n"meets":{lines(public_meets)},\n"swimmers":{lines([p for p, _ in people])},\n'
        f'"college":{{{college_text}}}}}\n')
    print(f"{len(people)} swimmers, {len(teams)} teams, {len(meets)} meets, {len(swims)} swims, {len(relays)} relays")


if __name__ == "__main__":
    main()
