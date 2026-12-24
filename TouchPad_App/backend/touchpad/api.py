"""The search API. The routes and shapes are agreed; the search ticket fills in the bodies."""

from typing import Annotated

from fastapi import FastAPI
from pydantic import Field

from touchpad.models import (
    AnsweredResponse,
    ErrorResponse,
    InfoResponse,
    SearchRequest,
    UnsupportedResponse,
)

SearchResponse = Annotated[
    AnsweredResponse | UnsupportedResponse, Field(discriminator="status")
]


def errors(*status_codes: int) -> dict[int | str, dict]:
    return {code: {"model": ErrorResponse} for code in status_codes}


app = FastAPI(title="Touchpad", version="1.0.0")


@app.post("/api/search", responses=errors(422, 429, 500, 503), operation_id="search")
def search(request: SearchRequest) -> SearchResponse:
    raise NotImplementedError("Ticket TP-2")


@app.get("/api/info", responses=errors(500, 503), operation_id="info")
def info() -> InfoResponse:
    raise NotImplementedError("Ticket TP-2")
