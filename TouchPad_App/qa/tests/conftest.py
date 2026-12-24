"""Where the app is, and a clear message when it isn't running."""

import itertools
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import psycopg
import pytest
from jsonschema import Draft202012Validator, FormatChecker

APP_FOLDER = Path(__file__).resolve().parents[2]


def setting(name: str, default: str) -> str:
    """Use the environment first, then .env, then the default in .env.example."""
    if name in os.environ:
        return os.environ[name]
    env_file = APP_FOLDER / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == name and value.strip():
                return value.strip().strip("'\"")
    return default


API_URL = setting("BACKEND_URL", "http://127.0.0.1:8000")
WEB_URL = setting("TOUCHPAD_WEB_URL", "http://localhost:3000")
OWNER_DATABASE = setting("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/touchpad")
READER_DATABASE = setting(
    "DATABASE_URL_READER", "postgresql://touchpad_reader:touchpad_local@localhost:5432/touchpad"
)


def read_json(path: str):
    return json.loads((APP_FOLDER / path).read_text(encoding="utf-8"))


OPENAPI = read_json("contract/openapi.json")


def check_shape(data, name: str) -> None:
    """Fail unless data matches the named shape in contract/openapi.json."""
    schema = {"$ref": f"#/components/schemas/{name}", "components": OPENAPI["components"]}
    checker = Draft202012Validator(schema, format_checker=FormatChecker())
    problems = [f"{error.json_path}: {error.message}" for error in checker.iter_errors(data)]
    assert not problems, f"Reply doesn't match {name} in contract/openapi.json: {problems}"


def check_error(reply: httpx.Response, status: int, code: str) -> None:
    assert reply.status_code == status, f"Expected {status}, got {reply.status_code}: {reply.text[:300]}"
    body = reply.json()
    check_shape(body, "ErrorResponse")
    assert body["error"]["code"] == code
    for leak in ("Traceback", "psycopg", "SELECT ", "postgresql://", 'File "'):
        assert leak not in reply.text, f"The error shows internal detail: {leak}"


class Api:
    """Talks to a running search API, staying inside its limit of 30 searches a minute."""

    _addresses = itertools.count(2)

    def __init__(self, url: str):
        # On Linux each test can call from its own local address, so each gets its own allowance.
        local = sys.platform == "linux" and httpx.URL(url).host in ("127.0.0.1", "localhost")
        address = f"127.0.1.{next(self._addresses)}" if local else None
        self.http = httpx.Client(
            base_url=url.replace("localhost", "127.0.0.1") if local else url, timeout=20,
            transport=httpx.HTTPTransport(local_address=address),
        )

    def post(self, **request) -> httpx.Response:
        for _ in range(8):
            reply = self.http.post("/api/search", **request)
            if reply.status_code != 429:
                break
            time.sleep(10)  # elsewhere, wait for the allowance to refill
        return reply

    def ask(self, question: str) -> dict:
        reply = self.post(json={"question": question})
        assert reply.status_code == 200, f"{question!r} got {reply.status_code}: {reply.text[:300]}"
        body = reply.json()
        kind = "AnsweredResponse" if body.get("status") == "answered" else "UnsupportedResponse"
        check_shape(body, kind)
        assert body["question"] == question.strip()
        return body


@pytest.fixture(scope="session")
def api_is_running():
    try:
        reply = httpx.get(f"{API_URL}/api/info", timeout=20)
    except httpx.TransportError:
        pytest.fail(f"The search API is not running at {API_URL}. See qa/README.md.", pytrace=False)
    if reply.status_code != 200:
        pytest.fail(f"The search API is running at {API_URL}, but /api/info answered "
                    f"{reply.status_code}: {reply.text[:200]}", pytrace=False)


@pytest.fixture
def api(api_is_running):
    api = Api(API_URL)
    yield api
    api.http.close()


@pytest.fixture
def start_api(tmp_path):
    """Start a private copy of the API, for tests that would disturb the shared one."""
    started = []

    def start(database: str) -> Api:
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        log = (tmp_path / "api.log").open("w+")
        # No key, so these tests never call Claude.
        settings = {**os.environ, "DATABASE_URL_READER": database, "ANTHROPIC_API_KEY": ""}
        settings.pop("VIRTUAL_ENV", None)
        process = subprocess.Popen(
            ["uv", "run", "python", "-m", "uvicorn", "touchpad.api:app", "--port", str(port),
             "--no-proxy-headers"],
            cwd=APP_FOLDER / "backend", env=settings, stdout=log, stderr=log,
        )
        api = Api(f"http://127.0.0.1:{port}")
        started.append((process, api, log))
        for _ in range(120):
            try:
                api.http.get("/openapi.json")
                return api
            except httpx.TransportError:
                if process.poll() is not None:
                    break
                time.sleep(0.5)
        log.seek(0)
        pytest.fail(f"The search API didn't start:\n{log.read()[-1500:]}", pytrace=False)

    yield start
    for process, api, log in started:
        api.http.close()
        process.terminate()
        process.wait(timeout=20)
        log.close()


def connect(url: str) -> psycopg.Connection:
    try:
        return psycopg.connect(url, autocommit=True, connect_timeout=5)
    except psycopg.OperationalError as problem:
        pytest.fail(f"Can't reach the database. Run db/setup.sh first. ({problem})", pytrace=False)


@pytest.fixture
def owner():
    with connect(OWNER_DATABASE) as connection:
        yield connection


@pytest.fixture
def reader():
    with connect(READER_DATABASE) as connection:
        yield connection
