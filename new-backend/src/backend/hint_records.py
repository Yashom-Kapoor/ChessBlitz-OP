"""Build the hint API's record shape for puzzles without stored facts."""

from facts.engine import fill_outcomes
from facts.records import build_base_records

from .records_api import normalize_themes, to_api_record


def records_from_puzzle(puzzle_id: str, puzzle: dict, teaching_themes: list[str]) -> list[dict]:
    records = build_base_records(puzzle_id, puzzle["FEN"], puzzle["Moves"])
    fill_outcomes(records)
    themes = normalize_themes(puzzle.get("Themes"))
    return [to_api_record(record, themes, teaching_themes) for record in records]
