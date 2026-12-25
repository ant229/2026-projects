"""Where swim records come from.

To add a source, write a class with a name, a region and a records() method that yields records
in the shape shown in db/sample_records.json. The loader needs no change.
"""

import json
from collections.abc import Iterable
from pathlib import Path
from typing import Protocol

from touchpad.models import DataSource

SAMPLE_FILE = Path(__file__).resolve().parents[3] / "db" / "sample_records.json"


class ResultSource(Protocol):
    name: DataSource  # recorded in imports.source
    region: str  # SwimCloud region key, e.g. "lsc_VA"

    def records(self) -> Iterable[dict]: ...


class SampleSource:
    """The invented records that come with the project."""

    name: DataSource = "sample"
    region = "lsc_VA"

    def records(self) -> Iterable[dict]:
        return json.loads(SAMPLE_FILE.read_text(encoding="utf-8"))
