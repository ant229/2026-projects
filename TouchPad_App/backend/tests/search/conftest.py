"""Search tests run against a throwaway database, built by db/setup.sh with the sample data."""

import os
import subprocess

import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg_pool import ConnectionPool

from search.examples import APP_FOLDER
from touchpad import api
from touchpad.search.database import SwimDatabase

TEST_DATABASE = "touchpad_search_test"
OWNER = os.environ.get(
    "DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/touchpad"
)
READER = os.environ.get(
    "DATABASE_URL_READER", "postgresql://touchpad_reader:touchpad_local@localhost:5432/touchpad"
)


@pytest.fixture(scope="session")
def reader_url():
    owner, reader = conninfo_to_dict(OWNER), conninfo_to_dict(READER)
    names = {"host": "PGHOST", "port": "PGPORT", "user": "PGUSER", "password": "PGPASSWORD"}
    env = os.environ | {names[k]: str(v) for k, v in owner.items() if k in names}
    env |= {"TOUCHPAD_DB": TEST_DATABASE, "TOUCHPAD_READER_PASSWORD": str(reader["password"])}
    setup = [APP_FOLDER / "db/setup.sh", "--reset"]
    done = subprocess.run(setup, env=env, capture_output=True, text=True)
    if done.returncode:
        pytest.fail(f"Couldn't create the test database. Check DATABASE_URL.\n{done.stderr}")
    yield make_conninfo(READER, dbname=TEST_DATABASE)
    subprocess.run(["dropdb", "--force", TEST_DATABASE], env=env, check=True)


@pytest.fixture(scope="session")
def database(reader_url):
    with ConnectionPool(reader_url, min_size=1, open=True) as pool:
        yield SwimDatabase(pool)


@pytest.fixture
def client(reader_url, monkeypatch):
    """The API as someone without an Anthropic key would run it."""
    monkeypatch.setenv("DATABASE_URL_READER", reader_url)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with TestClient(api.app, raise_server_exceptions=False) as client:
        yield client
