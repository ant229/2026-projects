"""Gives each test its own empty database, deleted afterwards. Your real one is never touched."""

import os
import uuid
from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

DB_FOLDER = Path(__file__).resolve().parents[3] / "db"
SERVER = os.environ.get("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/postgres")


@pytest.fixture
def new_database():
    """Returns a function that creates a database with our tables and returns its address."""
    try:
        admin = psycopg.connect(make_conninfo(SERVER, dbname="postgres"), autocommit=True)
    except psycopg.OperationalError as error:
        pytest.fail(f"The loader tests need PostgreSQL. Set DATABASE_URL to reach it.\n{error}")
    names = []

    def create() -> str:
        name = f"touchpad_test_{uuid.uuid4().hex}"
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
        names.append(name)
        address = make_conninfo(SERVER, dbname=name)
        with psycopg.connect(address) as connection:
            connection.execute((DB_FOLDER / "schema.sql").read_text(encoding="utf-8"))
        return address

    with admin:
        yield create
        for name in names:
            admin.execute(sql.SQL("DROP DATABASE {} WITH (FORCE)").format(sql.Identifier(name)))


@pytest.fixture
def database_url(new_database):
    return new_database()


@pytest.fixture
def connection(database_url):
    with psycopg.connect(database_url, autocommit=True) as connection:
        yield connection
