"""The sentences and time formats people see. All of it is built by code, never by Claude."""

from calendar import month_name, monthrange
from dataclasses import dataclass
from datetime import date

from touchpad.models import DataSource, SearchFilters, UnsupportedReason

SCOPE = "Men's 200 breaststroke, short course yards, Virginia"

FASTEST_2027 = "Fastest 200 breaststrokers in Virginia graduating in 2027"
UNDER_TWO = "How many swimmers have gone under 2:00?"
BIGGEST_DROPS = "Biggest time drops for the class of 2028"
SAMPLE_TEAM = "Fastest Old Dominion Otters"  # an invented team, so only offered on sample data

SUGGESTIONS = [FASTEST_2027, UNDER_TWO, BIGGEST_DROPS]

MESSAGES: dict[UnsupportedReason, str] = {
    "other_event": "Touchpad only has the men's 200 breaststroke so far.",
    "other_gender": "Touchpad only has men's results so far.",
    "other_region": "Touchpad only covers Virginia Swimming so far.",
    "not_in_data": "Touchpad doesn't have that. It can list swims by time, date, team, "
    "swimmer or graduation year.",
    "not_understood": "Touchpad couldn't work that question out. Try asking about times, dates, "
    "teams, swimmers or graduation years.",
}


@dataclass(frozen=True)
class Unsupported:
    reason: UnsupportedReason
    message: str
    suggestions: list[str]


def unsupported(reason: UnsupportedReason, message: str | None = None) -> Unsupported:
    return Unsupported(reason, message or MESSAGES[reason], list(SUGGESTIONS))


def example_questions(source: DataSource) -> list[str]:
    if source == "sample":
        return [FASTEST_2027, UNDER_TWO, SAMPLE_TEAM, BIGGEST_DROPS]
    return list(SUGGESTIONS)


def display_time(seconds: float) -> str:
    minutes, hundredths = divmod(round(seconds * 100), 6000)
    if not minutes:
        return f"{hundredths / 100:.2f}"
    return f"{minutes}:{hundredths // 100:02d}.{hundredths % 100:02d}"


def _day(day: date) -> str:
    return f"{month_name[day.month]} {day.day}, {day.year}"


def _dates(first: date | None, last: date | None) -> str | None:
    if first and last:
        if first == last:
            return f"on {_day(first)}"
        if (first.month, first.day, last.month, last.day) == (1, 1, 12, 31):
            if first.year == last.year:
                return f"in {first.year}"
            return f"from {first.year} to {last.year}"
        whole_month = first.day == 1 and last.day == monthrange(last.year, last.month)[1]
        if whole_month and (first.year, first.month) == (last.year, last.month):
            return f"in {month_name[first.month]} {first.year}"
        return f"from {_day(first)} to {_day(last)}"
    if first:
        return f"on or after {_day(first)}"
    if last:
        return f"on or before {_day(last)}"
    return None


def interpretation(filters: SearchFilters) -> str:
    """Say in plain words what is being searched for, e.g. "Class of 2027, fastest first"."""
    f = filters
    parts = []
    if f.swimmer_name:
        parts.append(f'swimmer named "{f.swimmer_name}"')
    if f.team:
        parts.append(f'team matching "{f.team}"')
    if f.grad_year_min and f.grad_year_max:
        same = f.grad_year_min == f.grad_year_max
        parts.append(f"class of {f.grad_year_min}" + ("" if same else f" to {f.grad_year_max}"))
    elif f.grad_year_min:
        parts.append(f"class of {f.grad_year_min} or later")
    elif f.grad_year_max:
        parts.append(f"class of {f.grad_year_max} or earlier")
    if f.time_at_least:
        parts.append(f"{display_time(f.time_at_least)} or slower")
    if f.time_under:
        parts.append(f"faster than {display_time(f.time_under)}")
    if dates := _dates(f.date_from, f.date_to):
        parts.append(f"swum {dates}")
    parts.append(
        {
            "fastest": "fastest first",
            "most_recent": "most recent first",
            "biggest_drop": "biggest time drop first",
        }[f.sort]
    )
    if f.limit != SearchFilters.model_fields["limit"].default:
        parts.append(f"top {f.limit}")
    text = ", ".join(parts)
    return text[0].upper() + text[1:]
