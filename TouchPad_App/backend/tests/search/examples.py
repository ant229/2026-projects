import json
from pathlib import Path

APP_FOLDER = Path(__file__).resolve().parents[3]
EXAMPLES = json.loads((APP_FOLDER / "contract/example_questions.json").read_text("utf-8"))
