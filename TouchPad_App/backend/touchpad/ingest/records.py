"""The fields we keep from a SwimCloud-shaped record, and the checks each one must pass.

Field names match both SwimCloud's records and our column names. Fields not listed here are
ignored, so SwimCloud can send extras.
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    ValidationError,
    model_validator,
)


def _storable(text: str) -> str:
    try:
        text.encode("utf-8")  # fails on half an emoji, which JSON allows
        storable = "\x00" not in text
    except UnicodeEncodeError:
        storable = False
    if not storable:
        raise ValueError("contains a character the database can't store")
    return text


def _to_hundredths(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), ROUND_HALF_UP)


# The limits are those of the database columns, so a bad value is caught here, where only that
# record is skipped, and not by the database, which would stop the whole load.
Text = Annotated[str, AfterValidator(_storable)]
Id = Annotated[int, Field(ge=1, le=2_147_483_647)]
WholeNumber = Annotated[int, Field(ge=0, le=2_147_483_647)]
Hundredths = Annotated[
    Decimal, Field(ge=0, lt=99_999), AfterValidator(_to_hundredths)
]


def _above_zero(value: Decimal) -> Decimal:
    if value <= 0:
        raise ValueError("must be more than zero")
    return value


def _no_time_means_missing(value: Any) -> Any:
    # "NT" is swimming's own way of writing "no time". A seed of zero can only mean the same.
    if str(value).strip().upper() == "NT":
        return None
    try:
        return None if float(value) == 0 else value
    except (TypeError, ValueError):
        return value


SeedTime = Annotated[Hundredths | None, BeforeValidator(_no_time_means_missing)]
# Search puts "https://www.swimcloud.com" in front of this. Without the leading slash, text such
# as "@other.example" would turn that into a link to another site.
SitePath = Annotated[Text, Field(pattern=r"^/[^/]")]


class _Part(BaseModel):
    model_config = ConfigDict(extra="ignore")

    @model_validator(mode="before")
    @classmethod
    def blank_means_missing(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        return {
            key: value
            for key, value in data.items()
            if value is not None and not (isinstance(value, str) and not value.strip())
        }


class Swimmer(_Part):
    id: Id
    display_name: Text
    first_name: Text
    last_name: Text
    gender: Literal["M", "F"]
    gradhs: WholeNumber | None = None
    state: Text | None = None
    country: Text | None = None
    absolute_url: SitePath | None = None


class Meet(_Part):
    id: Id
    name: Text
    startdate: date
    enddate: date
    city: Text | None = None
    state: Text | None = None
    lsc: Text | None = None
    absolute_url: SitePath | None = None


class Team(_Part):
    id: Id
    name: Text
    abbr: Text
    teamcode: Text
    lsc: Text
    state: Text | None = None
    absolute_url: SitePath | None = None


class Split(_Part):
    splitdistance: WholeNumber | None = None
    splittimes: Text | None = None


class Record(_Part):
    """One swim, with its swimmer, meet, team and splits nested inside."""

    id: Id
    eventgender: Text
    eventdistance: WholeNumber
    eventstroke: Text
    eventcourse: Text
    eventround: Text | None = None
    eventtime: Annotated[Hundredths, AfterValidator(_above_zero)]
    seedtime: SeedTime = None
    seedcourse: Text | None = None
    dateofswim: date
    place: Text | None = None
    fina_points: Hundredths | None = None
    legal: bool
    is_valid: bool = Field(alias="isValid")
    swimmer: Swimmer
    meet: Meet
    team: Team | None = None
    split: Split | None = None


def explain(error: ValidationError) -> str:
    """Say what is wrong with a record, naming the fields but never repeating their contents."""
    reasons = []
    for problem in error.errors(include_input=False, include_url=False):
        field = ".".join(str(part) for part in problem["loc"]) or "record"
        if problem["type"] == "missing":
            reasons.append(f"{field} is missing")
        else:
            reasons.append(f"{field}: {problem['msg']}")
    return "; ".join(reasons)
