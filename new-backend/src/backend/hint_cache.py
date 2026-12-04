"""On-demand facts records and hints.

The first time a puzzle is played, a background job fills in whatever is missing:

  1. facts records (Stockfish)       -> Puzzles_Mini_Records, if the puzzle has none yet
  2. five hint tiers per player move -> hints (LLM, checked, templates as fallback)

The puzzle routes call `warm()` when they hand a puzzle to the app, so the job usually finishes
before the kid taps Hint. `get_hint()` answers from the cache; if the job isn't done yet it waits
briefly, then returns template hints, which are correct but plain and are not stored, so the real
hints replace them on a later tap.

It writes the same tables, in the same format, as the batch scripts (facts/build_all_records.py,
generate_hints.py), and skips anything they already filled in.

What gets stored, and where:
  - Supabase (needs SUPABASE_SERVICE_KEY): records built WITH Stockfish, and hints built from those
    records when the LLM call went through. Anything less is not stored, so it's redone properly
    once Stockfish / the LLM / the key is available.
  - Process memory: every result except hints that fell back because the LLM call failed (those
    are retried on the next job).

Settings (environment):
  HINT_ENGINES       Stockfish processes and background jobs at once (default 2)
  HINT_WAIT_SECONDS  how long a hint tap waits for a running job (default 3)
  HINT_PREFETCH      0 turns off warming from the puzzle routes (default on)
"""

from __future__ import annotations

import itertools
import logging
import os
import queue
import threading
import time
from concurrent.futures import Future, TimeoutError as FutureTimeout
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Callable, Iterator

import chess.engine

from facts import engine as facts_engine
from facts.pipeline import SupabaseStore, status_for
from facts.records import PuzzleDataError, build_base_records, validate_records

from .generate_hints import generate_move, load_examples, openrouter_client, template_hints
from .hint_validation import HintValidator
from .records_api import (get_records, normalize_themes, service_client, teaching_themes_from_rows,
                          to_api_record)

LOG = logging.getLogger(__name__)

POLL_SECONDS = 0.1
HINTS_TABLE = "hints"
PUZZLES_MINI_TABLE = "Puzzles_Mini"
LLM_FAILED = "LLM call failed"

PuzzleLoader = Callable[[str], "dict | None"]


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.getenv(name, default)))
    except ValueError:
        return default


def _env_float(name: str, default: float) -> float:
    try:
        return max(0.0, float(os.getenv(name, default)))
    except ValueError:
        return default


class InvalidMove(ValueError):
    """The puzzle has no player move with this index."""


def can_store() -> bool:
    return bool(os.getenv("SUPABASE_URL") and os.getenv("SUPABASE_SERVICE_KEY"))


def prefetch_enabled() -> bool:
    return os.getenv("HINT_PREFETCH", "1") != "0"


# ---------------------------------------------------------------------------------------------
# Stockfish pool
# ---------------------------------------------------------------------------------------------

class EnginePool:
    """Up to `size` Stockfish processes, started on first use. One job uses one at a time."""

    def __init__(self, size: int, factory: Callable[[], object] | None = None):
        self.size = size
        self.factory = factory or facts_engine.Analyzer
        self.idle: queue.Queue = queue.Queue()
        self.started = 0
        self.lock = threading.Lock()
        self.unavailable = False

    @contextmanager
    def analyzer(self):
        """Yields an Analyzer, or None if Stockfish can't be started (records are then built
        without engine analysis and not stored)."""
        a = self._take()
        if a is None:
            yield None
            return
        try:
            yield a
        except (chess.engine.EngineError, chess.engine.EngineTerminatedError, OSError):
            # Stockfish crashed or hung: replace it rather than reuse it.
            self._discard(a)
            raise
        except BaseException:
            self.idle.put(a)   # e.g. bad puzzle data: the engine itself is fine
            raise
        else:
            self.idle.put(a)

    def _take(self):
        try:
            return self.idle.get_nowait()
        except queue.Empty:
            pass
        with self.lock:
            if self.unavailable:
                return None
            if self.started < self.size:
                try:
                    a = self.factory()
                except (FileNotFoundError, OSError) as e:
                    self.unavailable = True
                    LOG.warning("Stockfish unavailable, building records without engine analysis: %s", e)
                    return None
                self.started += 1
                return a
        return self.idle.get()

    def _discard(self, a):
        try:
            a.close()
        except Exception:  # noqa: BLE001
            pass
        with self.lock:
            self.started -= 1

    def close(self):
        while True:
            try:
                a = self.idle.get_nowait()
            except queue.Empty:
                return
            self._discard(a)


# ---------------------------------------------------------------------------------------------
# Background jobs, one per puzzle, hint taps first
# ---------------------------------------------------------------------------------------------

URGENT, PREFETCH = 0, 1


class JobQueue:
    """Worker threads that run `work(puzzle_id, puzzle)` at most once at a time per puzzle.

    Submitting a puzzle that's already queued returns the same Future. An urgent submit (a hint
    tap) puts it at the front of the queue even if it was queued earlier by a prefetch.
    """

    def __init__(self, workers: int, work: Callable[[str, dict | None], None]):
        self.workers, self.work = workers, work
        self.q: queue.PriorityQueue = queue.PriorityQueue()
        self.seq = itertools.count()
        self.lock = threading.Lock()
        self.futures: dict[str, Future] = {}
        self.running: set[str] = set()
        self.threads: list[threading.Thread] = []

    def submit(self, puzzle_id: str, puzzle: dict | None = None, urgent: bool = False) -> Future:
        with self.lock:
            self._start_threads()
            fut = self.futures.get(puzzle_id)
            if fut is not None and (not urgent or puzzle_id in self.running):
                return fut
            if fut is None:
                fut = self.futures[puzzle_id] = Future()
            self.q.put((URGENT if urgent else PREFETCH, next(self.seq), puzzle_id, puzzle))
            return fut

    def _start_threads(self):
        while len(self.threads) < self.workers:
            t = threading.Thread(target=self._loop, name=f"hint-job-{len(self.threads)}", daemon=True)
            self.threads.append(t)
            t.start()

    def _loop(self):
        while True:
            _, _, puzzle_id, puzzle = self.q.get()
            with self.lock:
                fut = self.futures.get(puzzle_id)
                if fut is None or puzzle_id in self.running:
                    continue   # a duplicate entry for a job that already ran or is running
                self.running.add(puzzle_id)
            try:
                self.work(puzzle_id, puzzle)
                fut.set_result(None)
            except Exception as e:  # noqa: BLE001 - one bad puzzle must not stop the worker
                LOG.exception("Hint job for puzzle %s failed", puzzle_id)
                fut.set_exception(e)
            finally:
                with self.lock:
                    self.running.discard(puzzle_id)
                    self.futures.pop(puzzle_id, None)


# ---------------------------------------------------------------------------------------------
# The cache
# ---------------------------------------------------------------------------------------------

class HintCache:
    def __init__(self, load_puzzle: PuzzleLoader, *, engines: int | None = None,
                 wait_seconds: float | None = None, engine_factory=None, ask_factory=None):
        self.load_puzzle = load_puzzle
        self.wait_seconds = _env_float("HINT_WAIT_SECONDS", 3.0) if wait_seconds is None else wait_seconds
        size = engines or _env_int("HINT_ENGINES", 2)
        self.pool = EnginePool(size, engine_factory)
        self.jobs = JobQueue(size, self._job)
        self.ask_factory = ask_factory or openrouter_client
        self.lock = threading.Lock()
        self.hints: dict[tuple[str, int], tuple[list[str], str]] = {}   # (puzzle, move) -> (tiers, source)
        self.records: dict[str, list[dict]] = {}                        # puzzle -> API-shape records
        self.complete: set[str] = set()                                 # every move has stored hints

    # --- public -------------------------------------------------------------------------------

    def warm(self, puzzle_id: str, puzzle: dict | None = None, urgent: bool = False) -> Future | None:
        """Start filling in this puzzle's records and hints in the background, if needed."""
        if puzzle_id in self.complete:
            return None
        return self.jobs.submit(puzzle_id, puzzle, urgent=urgent)

    def get_hint(self, puzzle_id: str, move_index: int) -> dict:
        """{"tiers": [5 strings], "source": "llm" | "template", "cached": bool}.

        Raises InvalidMove if the puzzle has no such player move, LookupError if there's no
        such puzzle."""
        hit = self._cached(puzzle_id, move_index)
        if hit:
            return hit

        fut = self.warm(puzzle_id, urgent=True)
        if fut is not None:
            # Wait for THIS move's hint, not the whole puzzle: the job stores each move's hints as
            # soon as they're made, so move 1 is usually ready well before the last move.
            deadline = time.monotonic() + self.wait_seconds
            while not fut.done() and (puzzle_id, move_index) not in self.hints:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                try:
                    fut.result(timeout=min(POLL_SECONDS, remaining))
                except FutureTimeout:
                    pass
                except Exception:  # noqa: BLE001 - logged by the job; fall back to templates below
                    break
            hit = self._cached(puzzle_id, move_index)
            if hit:
                return hit

        records = self._records_for_templates(puzzle_id)
        if not 1 <= move_index <= len(records):
            raise InvalidMove(move_index)
        record = records[move_index - 1]
        return {"tiers": template_hints(record, HintValidator(record)), "source": "template",
                "cached": False}

    def close(self):
        self.pool.close()

    # --- reading --------------------------------------------------------------------------------

    def _cached(self, puzzle_id: str, move_index: int) -> dict | None:
        with self.lock:
            hit = self.hints.get((puzzle_id, move_index))
        if hit is None and can_store():
            stored = self._read_stored(puzzle_id)
            with self.lock:
                for idx, hit in stored.items():
                    self.hints.setdefault((puzzle_id, idx), hit)
                hit = self.hints.get((puzzle_id, move_index))
        if hit is None:
            return None
        tiers, source = hit
        return {"tiers": list(tiers), "source": source, "cached": True}

    def _read_stored(self, puzzle_id: str) -> dict[int, tuple[list[str], str]]:
        try:
            rows = (service_client().table(HINTS_TABLE).select("move_index,tiers,source")
                    .eq("puzzle_id", puzzle_id).execute().data) or []
        except Exception:  # noqa: BLE001 - e.g. hints.sql not run yet; behave as "not cached"
            LOG.exception("Could not read stored hints for %s", puzzle_id)
            return {}
        return {r["move_index"]: (r["tiers"], r.get("source") or "llm") for r in rows
                if isinstance(r.get("tiers"), list) and len(r["tiers"]) == 5}

    def _records_for_templates(self, puzzle_id: str) -> list[dict]:
        """Records good enough for template hints: cached, stored, or built without Stockfish."""
        with self.lock:
            if puzzle_id in self.records:
                return self.records[puzzle_id]
        records = self._stored_records(puzzle_id)
        if records:
            return records
        puzzle = self.load_puzzle(puzzle_id)
        if not puzzle:
            raise LookupError(puzzle_id)
        base = build_base_records(puzzle_id, puzzle.get("FEN"), puzzle.get("Moves"))
        facts_engine.fill_outcomes(base)
        themes = normalize_themes(puzzle.get("Themes"))
        return [to_api_record(r, themes, []) for r in base]

    def _stored_records(self, puzzle_id: str) -> list[dict]:
        if not can_store():
            return []
        try:
            return get_records(puzzle_id)
        except Exception:  # noqa: BLE001 - e.g. puzzles_mini_records.sql not run yet
            LOG.exception("Could not read stored records for %s", puzzle_id)
            return []

    # --- the background job ---------------------------------------------------------------------

    def _job(self, puzzle_id: str, puzzle: dict | None) -> None:
        stored_hints = self._read_stored(puzzle_id) if can_store() else {}
        with self.lock:
            for idx, hit in stored_hints.items():
                self.hints.setdefault((puzzle_id, idx), hit)
        moves = (puzzle or {}).get("Moves")
        if stored_hints and isinstance(moves, str) and len(stored_hints) >= len(moves.split()) // 2:
            self.complete.add(puzzle_id)   # e.g. after a restart: everything is already stored
            return

        ask = None
        all_stored, any_record = True, False
        for record, analyzed in self._records(puzzle_id, puzzle):
            any_record = True
            if (puzzle_id, record["move_index"]) in self.hints:
                continue
            ask = ask or self.ask_factory()
            result = generate_move(record, load_examples(), ask)
            llm_failed = any(str(reason).startswith(LLM_FAILED) for reason in result["fallback"].values())
            if llm_failed:
                # Try again on the next job; the hint route shows templates meanwhile.
                LOG.warning("Hints for %s move %d not cached: the LLM call failed",
                            puzzle_id, record["move_index"])
                all_stored = False
                continue
            with self.lock:
                self.hints[(puzzle_id, record["move_index"])] = (result["tiers"], result["source"])
            if analyzed and can_store():
                self._save_hints(puzzle_id, record["move_index"], result["tiers"], result["source"])
            else:
                all_stored = False

        if all_stored and any_record:
            self.complete.add(puzzle_id)

    def _records(self, puzzle_id: str, puzzle: dict | None) -> Iterator[tuple[dict, bool]]:
        """Yields (API-shape record, whether it has Stockfish analysis), one player move at a time.

        When the records have to be built, each move is analyzed right before it's yielded, so its
        hints get made before Stockfish starts on the next move: move 1's hints are ready after
        one analysis instead of all of them. The records are stored once every move is done."""
        with self.lock:
            cached = self.records.get(puzzle_id)
        cached = cached or self._stored_records(puzzle_id)
        if cached:
            with self.lock:
                self.records[puzzle_id] = cached
            for record in cached:
                yield record, True
            return

        puzzle = puzzle or self.load_puzzle(puzzle_id)
        if not puzzle:
            LOG.warning("Hint job: puzzle %s not found", puzzle_id)
            return
        try:
            rows = build_base_records(puzzle_id, puzzle.get("FEN"), puzzle.get("Moves"))
        except PuzzleDataError:
            LOG.warning("Hint job: puzzle %s has bad data", puzzle_id, exc_info=True)
            return
        facts_engine.fill_outcomes(rows)
        themes, teaching = normalize_themes(puzzle.get("Themes")), self._teaching_themes(puzzle_id)

        records = []
        with self.pool.analyzer() as analyzer:
            for row in rows:
                if analyzer is not None:
                    row["engine"] = analyzer.engine_field(row["fen"], row["move_san"])
                records.append(to_api_record(row, themes, teaching))
                yield records[-1], analyzer is not None
        if analyzer is None:
            return   # no engine analysis: neither kept nor stored, so it's redone with Stockfish

        with self.lock:
            self.records[puzzle_id] = records
        if can_store():
            now = datetime.now(timezone.utc).isoformat(timespec="seconds")
            for row in rows:
                row["generated_at"] = now
            validate_records(rows)
            status, message = status_for([f for row in rows for f in facts_engine.flags_for(row)])
            try:
                SupabaseStore(service_client()).save_records(puzzle_id, rows, status, message)
            except Exception:  # noqa: BLE001 - e.g. the puzzle isn't in Puzzles_Mini (foreign key)
                LOG.exception("Could not store records for %s; using them unstored", puzzle_id)

    def _teaching_themes(self, puzzle_id: str) -> list[str]:
        if not can_store():
            return []
        try:
            rows = (service_client().table(PUZZLES_MINI_TABLE).select("*")
                    .eq("PuzzleId", puzzle_id).execute().data) or []
        except Exception:  # noqa: BLE001
            LOG.exception("Could not read teaching themes for %s", puzzle_id)
            return []
        return teaching_themes_from_rows(rows)

    def _save_hints(self, puzzle_id: str, move_index: int, tiers: list[str], source: str) -> None:
        try:
            service_client().table(HINTS_TABLE).upsert(
                {"puzzle_id": puzzle_id, "move_index": move_index, "tiers": tiers, "source": source},
                on_conflict="puzzle_id,move_index",
            ).execute()
        except Exception:  # noqa: BLE001 - kept in memory either way
            LOG.exception("Could not store hints for %s move %d", puzzle_id, move_index)
