"""The agreed data shapes between the web page, the search API and the question reader.

Frozen for version one. contract/openapi.json is generated from this file, so a change here
is a change to the contract: see docs/architecture.md, "Changing the contract".
"""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

DataSource = Literal["sample", "swimcloud_web", "swimcloud_api"]
Sort = Literal["fastest", "most_recent", "biggest_drop"]
UnsupportedReason = Literal[
    "other_event",  # another stroke, distance or course
    "other_gender",
    "other_region",  # anywhere but Virginia
    "not_in_data",  # about swimming, but we don't hold it: averages, progressions, contact details
    "not_understood",  # not about swim results, or too vague to answer
]
ErrorCode = Literal[
    "invalid_question",  # 422
    "rate_limited",  # 429
    "internal_error",  # 500
    "database_unavailable",  # 503
]

Year = Annotated[int, Field(ge=1950, le=2100)]
Seconds = Annotated[float, Field(gt=0, lt=1000)]
NamePart = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SearchFilters(Contract):
    """Everything a question can turn into. All filters that are set must match."""

    swimmer_name: NamePart | None = None
    team: NamePart | None = None
    grad_year_min: Year | None = None
    grad_year_max: Year | None = None
    time_under: Seconds | None = Field(None, description="Strictly faster than this, in seconds")
    time_at_least: Seconds | None = Field(None, description="This time or slower, in seconds")
    date_from: date | None = Field(None, description="First day included")
    date_to: date | None = Field(None, description="Last day included")
    sort: Sort = "fastest"
    limit: int = Field(10, ge=1, le=50)

    @model_validator(mode="after")
    def ranges_are_in_order(self):
        if self.grad_year_min and self.grad_year_max and self.grad_year_min > self.grad_year_max:
            raise ValueError("grad_year_min is after grad_year_max")
        if self.time_under and self.time_at_least and self.time_at_least >= self.time_under:
            raise ValueError("time_at_least is not faster than time_under")
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("date_from is after date_to")
        return self


class SearchRequest(Contract):
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
    ]


class Swimmer(Contract):
    id: int
    name: str
    grad_year: int | None
    url: str | None = Field(description="SwimCloud profile; null for sample data")


class Team(Contract):
    id: int
    name: str


class Meet(Contract):
    id: int
    name: str
    url: str | None = Field(description="SwimCloud meet page; null for sample data")


class SwimResult(Contract):
    result_id: int
    rank: int = Field(description="Tied swims share a rank: 1, 2, 2, 4")
    swimmer: Swimmer
    team: Team | None
    meet: Meet
    swim_date: date
    time_seconds: float
    time_display: str = Field(description="1:59.99 style, or 59.99 when under a minute")
    drop_seconds: float | None = Field(
        description="Seed time minus swim time. Negative means slower than seed. "
        "Null when there is no seed time in the same course."
    )
    points: float | None


class AnsweredResponse(Contract):
    status: Literal["answered"] = "answered"
    question: str
    interpretation: str = Field(description="Plain words for how the question was understood")
    filters: SearchFilters
    total: int = Field(description="Swimmers who match, before the limit is applied")
    results: list[SwimResult]
    data_source: DataSource


class UnsupportedResponse(Contract):
    status: Literal["unsupported"] = "unsupported"
    question: str
    reason: UnsupportedReason
    message: str = Field(description="Ready to show to the person")
    suggestions: list[str] = Field(description="Questions that do work, one to three")


class InfoResponse(Contract):
    """What the page needs before anyone types."""

    scope: str
    data_source: DataSource
    swimmer_count: int
    first_swim_date: date
    last_swim_date: date
    loaded_at: datetime
    example_questions: list[str]


class ErrorBody(Contract):
    code: ErrorCode
    message: str = Field(description="Ready to show to the person")


class ErrorResponse(Contract):
    error: ErrorBody
