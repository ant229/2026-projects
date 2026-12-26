"""The search API. The routes and shapes are agreed: see docs/architecture.md.

FastAPI copies route docstrings into the contract, so notes on the routes are comments instead.
"""

import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from psycopg_pool import ConnectionPool
from pydantic import Field

from touchpad.models import (
    AnsweredResponse,
    ErrorBody,
    ErrorCode,
    ErrorResponse,
    InfoResponse,
    SearchFilters,
    SearchRequest,
    UnsupportedResponse,
)
from touchpad.search.claude import ClaudeReader, ClaudeUnavailable
from touchpad.search.database import NoData, SwimDatabase
from touchpad.search.keywords import KeywordReader
from touchpad.search.rate_limit import RateLimiter
from touchpad.search.wording import SCOPE, Unsupported, example_questions, interpretation

log = logging.getLogger("touchpad")

SearchResponse = Annotated[
    AnsweredResponse | UnsupportedResponse, Field(discriminator="status")
]

SEARCHES_PER_MINUTE = 30
PAGE_LOADS_PER_MINUTE = 120  # counted apart, so opening the page never uses up a search
ERRORS: dict[ErrorCode, tuple[int, str]] = {
    "invalid_question": (422, "Type a question of up to 300 characters."),
    "rate_limited": (429, "Too many searches at once. Wait a minute, then try again."),
    "internal_error": (500, "That search failed on our side. Try it again."),
    "database_unavailable": (503, "Swim results can't be reached right now. Try again shortly."),
}


class RateLimited(Exception):
    pass


def errors(*status_codes: int) -> dict[int | str, dict]:
    return {code: {"model": ErrorResponse} for code in status_codes}


def error_reply(code: ErrorCode) -> JSONResponse:
    status, message = ERRORS[code]
    body = ErrorResponse(error=ErrorBody(code=code, message=message))
    return JSONResponse(body.model_dump(), status_code=status)


def _read_only(connection: psycopg.Connection) -> None:
    connection.read_only = True  # on top of the login itself being read-only


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    database_url = os.environ.get("DATABASE_URL_READER")
    if not database_url:
        raise RuntimeError("Set DATABASE_URL_READER to the read-only login. See .env.example.")
    pool = ConnectionPool(
        database_url,
        min_size=1,
        max_size=5,
        timeout=3,
        configure=_read_only,
        check=ConnectionPool.check_connection,
        open=False,
    )
    pool.open()  # doesn't wait, so the API can start before the database does
    app.state.database = SwimDatabase(pool)
    app.state.keywords = KeywordReader(app.state.database)
    key = os.environ.get("ANTHROPIC_API_KEY")
    app.state.claude = ClaudeReader.from_key(key, os.environ.get("TOUCHPAD_MODEL")) if key else None
    app.state.limiter = RateLimiter(SEARCHES_PER_MINUTE)
    app.state.info_limiter = RateLimiter(PAGE_LOADS_PER_MINUTE)
    log.info("Questions are read by %s", "Claude" if key else "keyword matching")
    try:
        yield
    finally:
        pool.close()


app = FastAPI(title="Touchpad", version="1.0.0", lifespan=lifespan)


@app.exception_handler(RequestValidationError)
def invalid_question(request: Request, error: RequestValidationError) -> JSONResponse:
    return error_reply("invalid_question")


@app.exception_handler(RateLimited)
def rate_limited(request: Request, error: RateLimited) -> JSONResponse:
    return error_reply("rate_limited")


@app.exception_handler(psycopg.OperationalError)
@app.exception_handler(NoData)
def database_unavailable(request: Request, error: Exception) -> JSONResponse:
    log.error("Database unavailable: %s", type(error).__name__)
    return error_reply("database_unavailable")


@app.exception_handler(Exception)
def internal_error(request: Request, error: Exception) -> JSONResponse:
    return error_reply("internal_error")  # the server logs the details itself


def check_limit(limiter: RateLimiter, http: Request) -> None:
    if not limiter.allow(http.client.host if http.client else "unknown"):
        raise RateLimited


def read_question(question: str, today: date) -> SearchFilters | Unsupported:
    """Read a question with Claude if there is a key, and with keywords if not or if it fails."""
    if app.state.claude:
        try:
            return app.state.claude.read(question, today)
        except ClaudeUnavailable as error:
            log.warning("Claude couldn't read a question (%s), so keywords did", error)
    return app.state.keywords.read(question, today)


@app.post("/api/search", responses=errors(422, 429, 500, 503), operation_id="search")
def search(request: SearchRequest, http: Request) -> SearchResponse:
    check_limit(app.state.limiter, http)
    reading = read_question(request.question, date.today())
    if isinstance(reading, Unsupported):
        return UnsupportedResponse(
            question=request.question,
            reason=reading.reason,
            message=reading.message,
            suggestions=reading.suggestions,
        )
    database: SwimDatabase = app.state.database
    source = database.data_source()
    total, results = database.search(reading)
    return AnsweredResponse(
        question=request.question,
        interpretation=interpretation(reading),
        filters=reading,
        total=total,
        results=results,
        data_source=source,
    )


@app.get("/api/info", responses=errors(429, 500, 503), operation_id="info")
def info(http: Request) -> InfoResponse:
    check_limit(app.state.info_limiter, http)
    summary = app.state.database.summary()
    return InfoResponse(
        scope=SCOPE,
        example_questions=example_questions(summary.data_source),
        **summary._asdict(),
    )
