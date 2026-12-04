"""Generate, validate, and optionally save five chess hints per player move."""

from __future__ import annotations

import argparse
from collections import Counter
import csv
import json
import logging
import os
from pathlib import Path
import re
from time import perf_counter

from dotenv import load_dotenv
from postgrest.exceptions import APIError

from backend.generate_hints import MODEL, generate_move, load_examples, openrouter_client
from backend.hint_records import records_from_puzzle
from backend.records_api import (get_records, normalize_themes, service_client, teaching_themes_from_rows,
                                 to_api_record)
from facts.engine import Analyzer
from facts.pipeline import build_records
from facts.records import PuzzleDataError

HERE = Path(__file__).resolve().parent
MINI_CSV = HERE.parent / "data" / "content" / "mini-puzzles.csv"
LOG = logging.getLogger(__name__)


def offline_records(puzzle_ids: list[str]) -> dict[str, list[dict]]:
    directory = Path(os.environ.get("RECORDS_DIR", HERE / "facts" / "data" / "records"))
    found = {}
    missing = set()
    for puzzle_id in puzzle_ids:
        path = directory / f"{puzzle_id}.json"
        if path.is_file():
            found[puzzle_id] = json.loads(path.read_text())["records"]
        else:
            missing.add(puzzle_id)

    if missing:
        mini_rows = {}
        with MINI_CSV.open(newline="") as stream:
            for row in csv.DictReader(stream):
                if row["PuzzleId"] in missing:
                    mini_rows.setdefault(row["PuzzleId"], []).append(row)
        for puzzle_id, rows in mini_rows.items():
            found[puzzle_id] = records_from_puzzle(puzzle_id, rows[0], teaching_themes_from_rows(rows))
    return found


def puzzles_table_records(puzzle_ids: list[str], client=None, analyzer_factory=None) -> dict[str, list[dict]]:
    """Records for puzzles that only exist in the Puzzles table (the app plays from it, so many
    puzzles have no Puzzles_Mini row and no stored records). Uses Stockfish when it's installed."""
    if not puzzle_ids:
        return {}
    client = client or service_client()
    rows = (client.table("Puzzles").select("PuzzleId,FEN,Moves,Themes")
            .in_("PuzzleId", puzzle_ids).execute().data) or []
    try:
        analyzer = (analyzer_factory or Analyzer)()
    except (FileNotFoundError, OSError) as error:
        LOG.warning("Stockfish unavailable, building records without engine analysis: %s", error)
        analyzer = None
    found = {}
    try:
        for row in rows:
            puzzle_id = row["PuzzleId"]
            source = {"puzzle_id": puzzle_id, "fen": row.get("FEN"), "moves": row.get("Moves")}
            try:
                built, _flags = build_records(source, analyzer)
            except PuzzleDataError as error:
                LOG.warning("%s has bad puzzle data: %s", puzzle_id, error)
                continue
            themes = normalize_themes(row.get("Themes"))
            found[puzzle_id] = [to_api_record(record, themes, []) for record in built]
    finally:
        if analyzer is not None:
            analyzer.close()
    return found


def save_hints(puzzle_id: str, move_index: int, tiers: list[str], source: str) -> None:
    service_client().table("hints").upsert(
        {"puzzle_id": puzzle_id, "move_index": move_index, "tiers": tiers, "source": source},
        on_conflict="puzzle_id,move_index",
    ).execute()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--puzzle-ids", nargs="+", help="defaults to the five demo puzzles")
    parser.add_argument("--limit", type=int, help="maximum number of puzzles")
    parser.add_argument("--dry-run", action="store_true", help="print JSON Lines without saving")
    parser.add_argument("--offline", action="store_true", help="read local records and use templates only")
    parser.add_argument("--templates-only", action="store_true", help="skip OpenRouter")
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive")
    if args.offline and not args.dry_run:
        parser.error("--offline requires --dry-run")

    load_dotenv(HERE / ".env")
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    examples = load_examples()
    ids = list(dict.fromkeys(args.puzzle_ids or examples))[:args.limit]
    if any(not re.fullmatch(r"[A-Za-z0-9]{1,16}", pid) for pid in ids):
        parser.error("puzzle IDs must contain only letters and digits")
    has_service_key = all(os.getenv(key) for key in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY"))
    if not args.dry_run and not has_service_key:
        parser.error("set SUPABASE_URL and SUPABASE_SERVICE_KEY to save hints")

    try:
        if args.offline or not has_service_key:
            by_puzzle = offline_records(ids)
        else:
            by_puzzle = {}
            for pid in ids:
                by_puzzle[pid] = get_records(pid)
            by_puzzle.update(offline_records([pid for pid in ids if not by_puzzle[pid]]))
            by_puzzle.update(puzzles_table_records([pid for pid in ids if not by_puzzle.get(pid)]))
    except (APIError, ValueError, OSError) as error:
        parser.error(str(error))
    if missing := [pid for pid in ids if not by_puzzle.get(pid)]:
        parser.error(f"no records for {', '.join(missing)}")

    records = [record for pid in ids for record in by_puzzle[pid]]
    ask = None if args.templates_only or args.offline else openrouter_client()
    started = perf_counter()
    failures, fallbacks = Counter(), Counter()
    for record in records:
        result = generate_move(record, examples, ask)
        failures.update(result["first_failures"].keys())
        fallbacks.update(result["fallback"].keys())
        if args.dry_run:
            reference = examples.get(result["puzzle_id"], [])
            if result["move_index"] <= len(reference):
                result["cleaned_example"] = reference[result["move_index"] - 1]
            print(json.dumps(result))
        else:
            save_hints(result["puzzle_id"], result["move_index"], result["tiers"], result["source"])

    seconds_per_move = (perf_counter() - started) / len(records)
    cost = sum(ask.costs) if ask and ask.calls == len(ask.costs) else None
    LOG.info("Run summary %s", json.dumps({
        "model": MODEL if ask else None,
        "puzzles": len(ids),
        "moves": len(records),
        "first_failures_by_tier": dict(failures),
        "fallbacks_by_tier": dict(fallbacks),
        "calls": ask.calls if ask else 0,
        "seconds_per_move": seconds_per_move,
        "cost_usd": cost,
        "cost_per_move_usd": cost / len(records) if cost is not None else None,
        "estimated_20000_moves_hours": seconds_per_move * 20_000 / 3600 if cost is not None else None,
        "estimated_20000_moves_usd": cost * 20_000 / len(records) if cost is not None else None,
    }))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
