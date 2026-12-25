"""Reads a question by matching known phrases, with no AI and no internet.

It works by crossing out. Each phrase it understands is removed from the question and, where it
matters, recorded as a filter. If a word is left that it can't explain, it says so instead of
answering a different question from the one that was asked.
"""

import re
import unicodedata
from calendar import month_name, monthrange
from datetime import date
from typing import Protocol

from pydantic import ValidationError

from touchpad.models import SearchFilters, UnsupportedReason
from touchpad.search.database import KnownNames
from touchpad.search.wording import Unsupported, unsupported


class NameSource(Protocol):
    def names_sharing(self, words: list[str]) -> KnownNames: ...


class CannotAnswer(Exception):
    def __init__(self, reason: UnsupportedReason, message: str | None = None):
        self.answer = unsupported(reason, message)


# ── What marks a question as outside version one ──────────────────────────────

DISTANCES = r"(?:25|50|75|100|150|400|500|800|1000|1500|1650)"
RANKING_WORDS = r"(?:fastest|quickest|best|most|top|biggest|largest|newest|latest)"
STATES = """
    Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia
    Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts
    Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada New_Hampshire New_Jersey
    New_Mexico New_York North_Carolina North_Dakota Ohio Oklahoma Oregon Pennsylvania
    Rhode_Island South_Carolina South_Dakota Tennessee Texas Utah Vermont Washington
    West_Virginia Wisconsin Wyoming Canada Mexico England Australia
""".lower().replace("_", r"\s+").split()

UNSUPPORTED_PATTERNS: list[tuple[UnsupportedReason, str]] = [
    ("other_gender", r"\b(?:wom[ae]n|girl|female|lady|ladie)(?:'?s'?)?\b"),
    ("other_event", r"\b(?:freestyle\w*|butterfly\w*|backstroke\w*|fly|medley|relays?|im)\b"),
    ("other_event", r"\b\d+\s*(?:yards?|yds?|y|m|meters?|metres?)?\s*(?:free|back)\b"),
    ("other_event", r"\b(?:long\s+course|lcm|scm|lc|meters?|metres?)\b|\b\d+\s?m\b"),
    ("other_event", rf"(?<!top\s)(?<!first\s)\b{DISTANCES}\s*(?:yards?|yds?|y)?\s*breast"),
    ("other_event", rf"\b(?:in|the)\s+{DISTANCES}\b(?![:.]\d)(?!\s+{RANKING_WORDS})"),
    ("other_event", r"\b(?:other|all|every|each|any|which|what)\s+(?:events?|strokes?)\b"),
    ("other_region", rf"\b(?:{'|'.join(STATES)})\b"),
    ("other_region", r"\b(?:northern\s+virginia|nova|potomac\s+valley|pvs)\b"),
    ("other_region", r"\b(?:national(?:ly|s)?|nation(?:wide)?|country|usa|america|world(?:wide)?)\b"),
    ("not_in_data", r"\b(?:average|avg|mean|median|typical|percent\w*|slowest|splits?|seasons?)\b"),
    ("not_in_data", r"\b(?:progress\w*|improv\w*|history|trends?|over\s+(?:time|the\s+years))\b"),
    ("not_in_data", r"\b(?:phone|e-?mail|address|contact|instagram|birthdays?|age|height|weight)\b"),
    # But not "class of 2027 or older".
    ("not_in_data", r"(?<!or\s)(?<!and\s)\b(?:olds?|older|oldest|young|younger|youngest)\b"),
    ("not_in_data", r"\b(?:photos?|pictures?|coach\w*|commit\w*|records?|predict\w*|disqualified)\b"),
    ("not_in_data", r"\bhow\s+many\s+(?:times|meets)\b|\b(?:teams|clubs)\b"),
]
CLASS_NAMES = re.compile(r"\b(?:freshm[ae]n|sophomores?|juniors?|seniors?)\b", re.I)
# Upper case only, and leaving out the ones that are also words: IN, OR, ME, OK, HI, OH, PA, LA...
STATE_CODES = re.compile(
    r"\b(?:AZ|CA|CO|CT|FL|GA|IL|KY|MD|MI|MN|MO|NC|NJ|NV|NY|SC|TN|TX|UT|WA|WI|WV)\b"
)

# ── Words that carry no filter ────────────────────────────────────────────────

SWIM_WORDS = set(
    "fastest quickest fast swimmer swimmers swims swim swam swum swimming time times rank ranked "
    "ranking rankings breast breaststroke breaststroker breaststrokers".split()
)
FILLER = SWIM_WORDS | set(
    "a an the of in for by from at on with and who who's whom is are was were be been has have had "
    "do does did what what's which when where that show me give list find tell see get can could "
    "you please i i'm want to know looking search look display all any anyone anybody everyone there "
    "his him he they their stroke men men's mens male males boys boy's guys guy virginia "
    "virginia's va yard yards scy short course best top went gone go going goes how many results "
    "result leaderboard event team club people athletes personal pb pr ever so far now currently "
    "200".split()
)

# ── Pieces of patterns ────────────────────────────────────────────────────────

CLOCK = r"\d{1,2}:\d{2}(?:\.\d{1,2})?(?![\d:]|\.\d)"
MINUTES = (
    r"\d+[\s-]*min(?:ute)?s?\b(?:\s*(?:and\s+)?\d+(?:\.\d{1,2})?\s*sec(?:ond)?s?\b)?"
)
SECONDS = r"\d{2,3}(?:\.\d{1,2})?\s*sec(?:ond)?s?\b"
TIME = rf"(?:{CLOCK}|{MINUTES}|{SECONDS})"
BARE_MINUTES = r"[1-3](?![\d:.])(?!\s*\w)"  # "sub 2", but not "under 2 swimmers"
A_TIME = r"(?:the\s+|a\s+)?"
FASTER = r"(?:faster|quicker|better|under|below|lower|less)"

YEAR = r"(?:(?:19|20)\d{2}(?!\d)|(?<![\w:.])'\d{2}(?![\d:.]))"
YEAR_JOIN = r"\s*(?:,\s*(?:and|or)\b|,|/|-|–|\b(?:and|or|to|through|thru)\b)\s*"
YEARS = rf"{YEAR}(?:{YEAR_JOIN}{YEAR})*"
OPEN_END = r"(?:\s+(?P<after>(?:or|and)\s+(?:later|after|younger|earlier|before|older)))?"
MONTH = "(?P<month>" + "|".join(month_name[1:]) + ")"
WORD = re.compile(r"\w+(?:['-]\w+)*'?")
NUMBER_WORDS = {
    word: str(number)
    for number, word in enumerate(
        "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
        "sixteen seventeen eighteen nineteen twenty".split(),
        start=2,
    )
} | {"thirty": "30", "forty": "40", "fifty": "50"}
PLACE_LEADS = {"in", "at", "near", "around", "from"}
NAME_LEADS = {"by", "is", "was", "has", "did", "does", "named"}
NOT_NAMES = set(
    "championship championships champs invitational invite classic open meet cup trials finals "
    "relays week weekend month year today yesterday tomorrow last next this past "
    "january february march april may june july august september october november december "
    "monday tuesday wednesday thursday friday saturday sunday".split()
)
GONE = " | "  # left where a phrase was removed, so its neighbours don't join up


def _seconds(text: str) -> float:
    if re.fullmatch(CLOCK, text):
        minutes, rest = text.split(":")
    elif "min" in text.lower():
        numbers = re.findall(r"\d+(?:\.\d+)?", text)
        minutes, rest = numbers[0], numbers[1] if len(numbers) > 1 else "0"
    elif "sec" in text.lower():
        return float(re.match(r"[\d.]+", text)[0])
    else:
        minutes, rest = text, "0"
    if float(rest) >= 60:
        raise CannotAnswer("not_understood", f"{text} isn't a time Touchpad can read.")
    return round(int(minutes) * 60 + float(rest), 2)


def _year(text: str) -> int:
    digits = text.strip("'")
    if len(digits) == 4:
        return int(digits)
    return int(digits) + (1900 if int(digits) >= 50 else 2000)


def _year_range(text: str, is_range: bool = False) -> tuple[int, int]:
    years = sorted({_year(y) for y in re.findall(YEAR, text)})
    is_range = len(years) == 2 and (is_range or re.search(r"to|thr|-|–", text))
    if not is_range and years != list(range(years[0], years[-1] + 1)):
        raise CannotAnswer(
            "not_understood",
            "Touchpad can only search graduation years that are next to each other. "
            "Try one year at a time.",
        )
    return years[0], years[-1]


def _plain(word: str) -> str:
    """Lower-case a word and drop a possessive ending."""
    return re.sub(r"'s$|'$", "", word.lower())


def _name_words(name: str) -> list[str]:
    return re.split(r"[\s-]+", name.lower())


class _Reading:
    """One question, part-way through being crossed out."""

    def __init__(self, question: str, today: date, names: NameSource):
        text = unicodedata.normalize("NFC", question)
        text = re.sub(r"[‘’ʼ`]", "'", text)
        self.text = re.sub(r"[\x00-\x1f\x7f]", " ", text)
        self.today = today
        self.fields: dict = {}
        self.has_signal = False  # something that shows the question is about swim results
        words = {part for w in WORD.findall(self.text) for part in _name_words(_plain(w)) if part}
        lookup = sorted(words - FILLER)
        self.known = names.names_sharing(lookup) if lookup else KnownNames([], [])

    def put(self, **values) -> None:
        self.has_signal = True
        for field, value in values.items():
            if self.fields.get(field, value) != value:
                raise CannotAnswer(
                    "not_understood",
                    "Touchpad can only do one search at a time. Try splitting that question up.",
                )
            self.fields[field] = value

    def take(self, pattern: str) -> re.Match | None:
        """Cross out the first match of a pattern and return it."""
        found = re.search(pattern, self.text, re.IGNORECASE)
        if found:
            self.text = self.text[: found.start()] + GONE + self.text[found.end() :]
        return found

    def take_all(self, pattern: str):
        while found := self.take(pattern):
            yield found

    # ── Names ─────────────────────────────────────────────────────────────────

    def name_field(self, phrase: str, possessive: bool) -> str | None:
        """Say whether a phrase is a known swimmer or team, matching whole words only."""
        wanted, lowered = _name_words(phrase), phrase.lower()
        teams = [
            t
            for t in self.known.teams
            if lowered in (t.abbr.lower(), t.code.lower())
            or f" {' '.join(wanted)} " in f" {' '.join(_name_words(t.name))} "
        ]
        swimmers = [n for n in self.known.swimmers if set(wanted) <= set(_name_words(n))]
        if teams and swimmers:
            if possessive or lowered in (n.lower() for n in swimmers):
                return "swimmer_name"
            if any(lowered in (t.name.lower(), t.abbr.lower(), t.code.lower()) for t in teams):
                return "team"
            raise CannotAnswer(
                "not_understood",
                f'"{phrase}" matches both a swimmer and a team. Try the full name.',
            )
        return "team" if teams else "swimmer_name" if swimmers else None

    def full_names(self) -> None:
        """Take out known names of two or more words, before their words mean anything else."""
        for size in range(6, 1, -1):
            start = 0
            while True:
                words = list(WORD.finditer(self.text, start))
                for i in range(len(words) - size + 1):
                    group = words[i : i + size]
                    gaps = [self.text[a.end() : b.start()] for a, b in zip(group, group[1:])]
                    if any(gap.strip() for gap in gaps):
                        continue
                    if all(_plain(w[0]) in FILLER or w[0].isdigit() for w in group):
                        continue
                    typed = self.text[group[0].start() : group[-1].end()]
                    phrase = " ".join(re.sub(r"'s$|'$", "", typed, flags=re.I).split())
                    if field := self.name_field(phrase, phrase != typed):
                        self.put(**{field: phrase})
                        before, after = self.text[: group[0].start()], self.text[group[-1].end() :]
                        self.text, start = before + GONE + after, len(before)
                        break
                else:
                    break

    def leftovers(self) -> None:
        """Cross out filler, then explain what remains as a name, or give up."""

        def cross_out(word: re.Match) -> str:
            if word[0].lower() in FILLER:
                self.has_signal |= word[0].lower() in SWIM_WORDS
                return "|" * len(word[0])
            return word[0]

        # Same length as the original, so each leftover's place in the question is known.
        rest = WORD.sub(cross_out, self.text)
        rest = re.sub(r"[?!.,;]+(?=\s|\||$)", lambda marks: "|" * len(marks[0]), rest)
        for part in re.finditer(r"[^|]+", rest):
            run = part[0].strip()
            if not run:
                continue
            if not all(WORD.fullmatch(word) for word in run.split()):
                raise CannotAnswer("not_understood")
            lead = self.word_before(part.start())
            phrase = re.sub(r"'s$|'$", "", run, flags=re.I)
            field = self.name_field(phrase, phrase != run)
            if field == "swimmer_name" and lead in PLACE_LEADS:
                field = None  # "in Richmond" is a place, even if a swimmer is called Richmond
            if field is None and self.looks_like_a_name(phrase, phrase != run, lead):
                field = "swimmer_name"
            if field is None:
                raise self.unknown(phrase)
            self.put(**{field: phrase})

    def word_before(self, position: int) -> str | None:
        words = re.findall(r"[\w']+|\|", self.text[:position].lower())
        while words and words[-1] in ("the", "a", "an"):
            words.pop()
        return words[-1] if words else None

    def looks_like_a_name(self, phrase: str, possessive: bool, lead: str | None) -> bool:
        """True for an unknown "Jane Doe's" or "by Jane Doe": worth a search that finds nobody.

        Capitals alone aren't enough, because places and meets have them too.
        """
        words = phrase.split()
        return (
            self.has_signal
            and all(w[0].isupper() and not w.isupper() for w in words)
            and not NOT_NAMES & {w.lower() for w in words}
            and lead not in PLACE_LEADS
            and (possessive or (lead in NAME_LEADS and 2 <= len(words) <= 4))
        )

    def unknown(self, phrase: str) -> CannotAnswer:
        if self.has_signal and len(phrase) <= 40 and len(phrase.split()) <= 3:
            return CannotAnswer(
                "not_understood",
                f'Touchpad didn\'t understand "{phrase}". Try different words, or check the '
                "spelling if it's a name.",
            )
        return CannotAnswer("not_understood")

    # ── Filters ───────────────────────────────────────────────────────────────

    def refuse_out_of_scope(self) -> None:
        if CLASS_NAMES.search(self.text):
            raise CannotAnswer(
                "not_in_data",
                "Touchpad doesn't know who is a junior or senior. "
                "Try the graduation year instead, like class of 2027.",
            )
        for reason, pattern in UNSUPPORTED_PATTERNS:
            if re.search(pattern, self.text, re.IGNORECASE):
                raise CannotAnswer(reason)
        if STATE_CODES.search(self.text):
            raise CannotAnswer("other_region")

    def event(self) -> None:
        for _ in self.take_all(r"\b200\s*-?\s*(?:yards?|yds?|y)?\s*(?:breast\w*|br)\b"):
            self.has_signal = True

    def times(self) -> None:
        for found in self.take_all(
            rf"\b(?:between|from)\s+(?P<a>{TIME})\s*(?:and|to|-)\s*(?P<b>{TIME})"
        ):
            low, high = sorted((_seconds(found["a"]), _seconds(found["b"])))
            self.put(time_at_least=low, time_under=high)
        for found in self.take_all(rf"\b(?P<t>{TIME})\s+or\s+{FASTER}\b"):
            self.put(time_under=round(_seconds(found["t"]) + 0.01, 2))
        for found in self.take_all(rf"\b(?P<t>{TIME})\s+or\s+(?:slower|over|above|more)\b"):
            self.put(time_at_least=_seconds(found["t"]))
        for found in self.take_all(
            rf"\b(?:{FASTER}\s+than|under|below|sub|br(?:eak|eaking|oke|oken)|beat(?:en)?)[\s-]*"
            rf"{A_TIME}(?P<t>{TIME}|{BARE_MINUTES})(?:\s+(?:barrier|mark))?"
        ):
            self.put(time_under=_seconds(found["t"]))
        for found in self.take_all(rf"\b(?:over|above|slower\s+than)\s+{A_TIME}(?P<t>{TIME})"):
            self.put(time_at_least=round(_seconds(found["t"]) + 0.01, 2))

    def grad_years(self) -> None:
        # "class of 27" is the one place a bare two-digit year is clear.
        self.text = re.sub(r"(\bclass\s+of\s+|\bc/o\s+)(?=\d{2}(?![\d:.]))", r"\1'", self.text, flags=re.I)
        lead = (
            r"(?:class(?:es)?(?:\s+of)?|c/o|graduat\w+(?:\s+year)?(?:\s+(?:in|of|from|between))?|"
            r"grad(?:s|uates?)?(?:\s+years?)?(?:\s+(?:in|of|from|between))?)"
        )
        people = r"(?:grads?|graduates?|class|recruits?)"
        swimmers = r"(?:swimmers|breaststrokers|boys|men|guys)"
        for pattern in (
            rf"\b{lead}\s+(?:(?P<before>before|after|since)\s+)?(?P<years>{YEARS})(?:'?s\b)?{OPEN_END}",
            rf"(?P<years>{YEARS})(?:'?s)?\s+{people}\b{OPEN_END}",
            rf"(?<!in )(?<!during )(?<!since )(?P<years>{YEARS})\s+(?={swimmers}\b)",
            rf"(?P<years>{YEAR}'?s(?:{YEAR_JOIN}{YEAR}'?s)*)\b",
        ):
            for found in self.take_all(pattern):
                first, last = _year_range(found["years"], "between" in found[0].lower())
                groups = found.groupdict()
                before = (groups.get("before") or "").lower()
                after = (groups.get("after") or "").lower().split()[-1:]
                if (before or after) and first != last:
                    raise CannotAnswer("not_understood")
                if before == "before":
                    self.put(grad_year_max=first - 1)
                elif before == "after":
                    self.put(grad_year_min=first + 1)
                elif before == "since" or after and after[0] in ("later", "after", "younger"):
                    self.put(grad_year_min=first)
                elif after:
                    self.put(grad_year_max=first)
                else:
                    self.put(grad_year_min=first, grad_year_max=last)

    def dates(self) -> None:
        def month(year: int, number: int) -> dict:
            last_day = monthrange(year, number)[1]
            return {
                "date_from": date(year, number, 1),
                "date_to": date(year, number, last_day),
            }

        year = self.today.year
        if self.take(r"\bthis\s+year\b"):
            self.put(date_from=date(year, 1, 1), date_to=date(year, 12, 31))
        # "The last month" means the past 30 days or so, not the calendar month, so it's declined.
        if self.take(r"(?<!\bthe\s)\blast\s+year\b"):
            self.put(date_from=date(year - 1, 1, 1), date_to=date(year - 1, 12, 31))
        if self.take(r"\bthis\s+month\b"):
            self.put(**month(year, self.today.month))
        if self.take(r"(?<!\bthe\s)\blast\s+month\b"):
            before = self.today.month - 1
            self.put(**(month(year, before) if before else month(year - 1, 12)))
        full_year = r"(?P<year>20\d{2})(?![\d:.-])"
        for found in self.take_all(rf"\b(?:(?:in|during)\s+)?{MONTH},?\s+{full_year}"):
            number = [m.lower() for m in month_name].index(found["month"].lower())
            self.put(**month(int(found["year"]), number))
        for found in self.take_all(
            r"\b(?:between|from)\s+(?P<a>20\d{2})\s*(?:and|to|through|-)\s*(?P<b>20\d{2})\b"
        ):
            first, last = sorted((int(found["a"]), int(found["b"])))
            self.put(date_from=date(first, 1, 1), date_to=date(last, 12, 31))
        for found in self.take_all(rf"\b(?P<when>in|during|from|since|after|before)\s+{full_year}"):
            wanted, when = int(found["year"]), found["when"].lower()
            if when == "since":
                self.put(date_from=date(wanted, 1, 1))
            elif when == "after":
                self.put(date_from=date(wanted + 1, 1, 1))
            elif when == "before":
                self.put(date_to=date(wanted - 1, 12, 31))
            else:
                self.put(date_from=date(wanted, 1, 1), date_to=date(wanted, 12, 31))

    def limit(self) -> None:
        # A bare 200 is always the event, never a count.
        number = r"(?!200\b)\d{1,3}\b(?![:./-]\d)"
        things = r"(?:recent|swimmers?|swims?|results?|times?|breaststrokers?|people|guys|boys|men)"

        def count(found: re.Match) -> str:
            self.put(limit=min(int(found["n"]), 50))
            return found["lead"] or " "  # keep "biggest" in "biggest 5 drops" for the sort

        self.text = re.sub(
            rf"(?:(?P<lead>\b(?:{RANKING_WORDS}|show(?:\s+me)?|list|give\s+me|recent)[\s-]+)|\bfirst\s+)"
            rf"(?P<n>{number})",
            count,
            self.text,
            flags=re.IGNORECASE,
        )
        self.text = re.sub(
            rf"(?P<lead>)(?<![\w:.'/-])(?P<n>{number})(?=\s+(?:{RANKING_WORDS}|{things}|drops?)\b)",
            count,
            self.text,
            flags=re.IGNORECASE,
        )
        if "limit" not in self.fields and re.search(
            rf"\bwho(?:'s|\s+(?:is|was|has|had|swam|holds))\s+the\s+{RANKING_WORDS}\b"
            r"(?!(?:\W+\w+){0,2}\W+(?:swimmers|swims|times|drops|breaststrokers)\b)",
            self.text,
            re.IGNORECASE,
        ):
            self.put(limit=1)

    def sort(self) -> None:
        for _ in self.take_all(
            r"\b(?:(?:biggest|largest|greatest|best|top|most)\s+)?(?:time\s+)?drops\b"
            r"|\b(?:biggest|largest|greatest|best|most)\s+(?:time\s+)?drop\b"
            r"|\bdropped\s+the\s+most(?:\s+time)?\b"
        ):
            self.put(sort="biggest_drop")
        for _ in self.take_all(r"\b(?:(?:most\s+)?recent(?:ly)?|latest|newest)\b"):
            self.put(sort="most_recent")
        if re.search(r"\b(?:fastest|quickest)\b", self.text, re.IGNORECASE):
            self.put(sort="fastest")

    def read(self) -> SearchFilters:
        self.full_names()
        mentions_team = re.search(r"\b(?:team|club)\b", self.text, re.IGNORECASE)
        numbers = "|".join(NUMBER_WORDS)
        self.text = re.sub(
            rf"\b(?:{numbers})\b", lambda m: NUMBER_WORDS[m[0].lower()], self.text, flags=re.I
        )
        self.refuse_out_of_scope()
        self.times()
        self.grad_years()
        self.dates()
        self.event()
        self.limit()
        self.sort()
        self.leftovers()
        if not self.has_signal:
            raise CannotAnswer("not_understood")
        if mentions_team and "team" not in self.fields:
            raise CannotAnswer("not_in_data")  # "fastest team": only swimmers can be ranked
        try:
            return SearchFilters(**self.fields)
        except ValidationError as error:
            raise CannotAnswer("not_understood") from error


class KeywordReader:
    def __init__(self, names: NameSource):
        self._names = names

    def read(self, question: str, today: date) -> SearchFilters | Unsupported:
        try:
            return _Reading(question, today, self._names).read()
        except CannotAnswer as refusal:
            return refusal.answer
