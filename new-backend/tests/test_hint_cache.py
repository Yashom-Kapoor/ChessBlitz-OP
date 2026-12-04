"""On-demand records and hints (backend/hint_cache.py), with a fake Stockfish, LLM and Supabase."""
import json
import os
import threading
import unittest
from unittest.mock import Mock, patch

import chess.engine

from backend import hint_cache as hc
from backend.generate_hints import load_examples
from backend.hint_cache import EnginePool, HintCache, InvalidMove, JobQueue
from facts.records import PuzzleDataError
from generate_hints import offline_records

EXAMPLES = load_examples()

PUZZLE_ID = "00qqD"
PUZZLE = {
    "PuzzleId": PUZZLE_ID,
    "FEN": "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
    "Moves": "g8f6 h5f7",
    "Themes": "mate mateIn1",
}
TIERS = [
    "Where could you make a threat?",
    "Look for checkmate.",
    "Look at your queen.",
    "Play Qxf7#.",
    "Qxf7# is checkmate.",
]
NO_STORE = {"SUPABASE_URL": "", "SUPABASE_SERVICE_KEY": ""}
STORE = {"SUPABASE_URL": "https://example.supabase.co", "SUPABASE_SERVICE_KEY": "test-key"}


class FakeAnalyzer:
    def __init__(self):
        self.closed = False
        self.calls = 0

    def engine_field(self, fen, san):
        self.calls += 1
        return {"solution_is_top": True, "one_clear_solution": True,
                "lines": [{"move": san}], "gap": "+9", "depth": 20}

    def close(self):
        self.closed = True


class FakeTable:
    def __init__(self, db, name):
        self.db, self.name = db, name
        self.filters, self.row = [], None

    def select(self, _columns):
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def upsert(self, row, on_conflict=None):
        self.row = row
        return self

    def execute(self):
        rows = self.db.setdefault(self.name, [])
        if self.row is not None:
            key = (self.row["puzzle_id"], self.row["move_index"])
            rows[:] = [r for r in rows if (r["puzzle_id"], r["move_index"]) != key] + [self.row]
            return Mock(data=[self.row])
        return Mock(data=[r for r in rows if all(r.get(c) == v for c, v in self.filters)])


class FakeClient:
    def __init__(self):
        self.db = {}
        self.rpcs = []

    def table(self, name):
        return FakeTable(self.db, name)

    def rpc(self, name, params):
        self.rpcs.append((name, params))
        return Mock(execute=Mock(return_value=Mock(data=None)))


def make_cache(ask=None, factory=FakeAnalyzer, loader=None, wait=5.0):
    ask = ask if ask is not None else Mock(return_value=json.dumps(TIERS))
    cache = HintCache(loader or (lambda pid: PUZZLE if pid == PUZZLE_ID else None), engines=1,
                      wait_seconds=wait, engine_factory=factory, ask_factory=lambda: ask)
    return cache, ask


class HintCacheMemoryTests(unittest.TestCase):
    """No service key: nothing is stored in Supabase, results live in memory."""

    def setUp(self):
        patcher = patch.dict(os.environ, NO_STORE)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_first_tap_generates_then_serves_from_cache(self):
        cache, ask = make_cache()
        first = cache.get_hint(PUZZLE_ID, 1)
        self.assertEqual(first, {"tiers": TIERS, "source": "llm", "cached": True})
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["tiers"], TIERS)
        ask.assert_called_once()

    def test_prefetch_then_tap_uses_engine_records(self):
        analyzers = []

        def factory():
            analyzers.append(FakeAnalyzer())
            return analyzers[-1]

        cache, ask = make_cache(factory=factory)
        cache.warm(PUZZLE_ID, PUZZLE).result(timeout=5)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["source"], "llm")
        self.assertEqual(analyzers[0].calls, 1)   # one player move analyzed
        record = ask.call_args.args[0]["record"]
        self.assertEqual(record["engine"]["depth"], 20)
        self.assertTrue(record["outcome"]["checkmate"])

    def test_slow_job_returns_templates_and_does_not_cache_them(self):
        release = threading.Event()

        def slow_ask(_payload):
            release.wait(5)
            return json.dumps(TIERS)

        cache, _ = make_cache(ask=slow_ask, wait=0.05)
        result = cache.get_hint(PUZZLE_ID, 1)
        self.assertEqual(result["source"], "template")
        self.assertFalse(result["cached"])
        self.assertEqual(result["tiers"][3], "Play Qxf7#.")
        release.set()
        running = cache.warm(PUZZLE_ID)   # the same job, still finishing
        if running:
            running.result(timeout=5)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["source"], "llm")

    def test_tap_gets_its_move_before_the_rest_of_the_puzzle_is_done(self):
        records = offline_records(["00Kia"])["00Kia"]
        release = threading.Event()
        replies = iter([json.dumps(EXAMPLES["00Kia"][0])])

        def ask(_payload):
            reply = next(replies, None)
            if reply is None:          # moves 2 and 3 are slow
                release.wait(5)
                return json.dumps(EXAMPLES["00Kia"][1])
            return reply

        cache, _ = make_cache(ask=ask, wait=3)
        cache.records["00Kia"] = records
        result = cache.get_hint("00Kia", 1)
        self.assertEqual(result["source"], "llm")
        self.assertEqual(result["tiers"], EXAMPLES["00Kia"][0])
        self.assertFalse(release.is_set())   # the job was still on move 2
        release.set()
        running = cache.warm("00Kia")         # let it finish inside this test
        if running:
            running.result(timeout=5)

    def test_llm_failure_is_retried_not_cached(self):
        ask = Mock(side_effect=[RuntimeError("down"), json.dumps(TIERS)])
        cache, _ = make_cache(ask=ask)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["source"], "template")
        self.assertNotIn(PUZZLE_ID, cache.complete)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["source"], "llm")
        self.assertEqual(ask.call_count, 2)

    def test_no_stockfish_still_gives_hints(self):
        def missing():
            raise FileNotFoundError("stockfish not found")

        cache, ask = make_cache(factory=missing)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["tiers"], TIERS)
        self.assertEqual(ask.call_args.args[0]["record"]["engine"], {})
        self.assertTrue(cache.pool.unavailable)

    def test_bad_move_and_unknown_puzzle(self):
        cache, _ = make_cache()
        with self.assertRaises(InvalidMove):
            cache.get_hint(PUZZLE_ID, 2)
        with self.assertRaises(LookupError):
            cache.get_hint("nope1", 1)


class HintCacheStoreTests(unittest.TestCase):
    """With a service key: engine records and LLM hints are written to Supabase."""

    def setUp(self):
        self.client = FakeClient()
        for target, value in (("service_client", lambda: self.client), ("get_records", Mock(return_value=[]))):
            p = patch.object(hc, target, value)
            p.start()
            self.addCleanup(p.stop)
        p = patch.dict(os.environ, STORE)
        p.start()
        self.addCleanup(p.stop)

    def test_job_stores_records_and_hints(self):
        cache, _ = make_cache()
        cache.warm(PUZZLE_ID, PUZZLE).result(timeout=5)
        name, params = self.client.rpcs[0]
        self.assertEqual(name, "replace_puzzle_records")
        self.assertEqual(params["p_status"], "ok")
        self.assertEqual(params["p_records"][0]["move_san"], "Qxf7#")
        self.assertEqual(self.client.db["hints"], [
            {"puzzle_id": PUZZLE_ID, "move_index": 1, "tiers": TIERS, "source": "llm"}])
        self.assertIn(PUZZLE_ID, cache.complete)
        self.assertIsNone(cache.warm(PUZZLE_ID))   # nothing left to do

    def test_stored_hints_are_served_without_a_job(self):
        self.client.db["hints"] = [{"puzzle_id": PUZZLE_ID, "move_index": 1, "tiers": TIERS, "source": "template"}]
        cache, ask = make_cache()
        with patch.object(cache, "warm") as warm:
            self.assertEqual(cache.get_hint(PUZZLE_ID, 1), {"tiers": TIERS, "source": "template", "cached": True})
            warm.assert_not_called()
        ask.assert_not_called()

    def test_prefetch_skips_puzzles_already_stored(self):
        self.client.db["hints"] = [{"puzzle_id": PUZZLE_ID, "move_index": 1, "tiers": TIERS, "source": "llm"}]
        cache, ask = make_cache()
        with patch.object(cache, "_records") as records:
            cache.warm(PUZZLE_ID, PUZZLE).result(timeout=5)
            records.assert_not_called()
        self.assertIn(PUZZLE_ID, cache.complete)
        ask.assert_not_called()

    def test_engineless_records_are_not_stored(self):
        def missing():
            raise FileNotFoundError

        cache, _ = make_cache(factory=missing)
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["source"], "llm")
        self.assertEqual(self.client.rpcs, [])
        self.assertEqual(self.client.db.get("hints", []), [])

    def test_store_failure_still_serves_hints(self):
        self.client.rpc = Mock(side_effect=RuntimeError("violates foreign key"))
        cache, _ = make_cache()
        self.assertEqual(cache.get_hint(PUZZLE_ID, 1)["tiers"], TIERS)


class EnginePoolTests(unittest.TestCase):
    def test_crashed_engine_is_replaced(self):
        made = []
        pool = EnginePool(1, lambda: made.append(FakeAnalyzer()) or made[-1])
        with self.assertRaises(chess.engine.EngineTerminatedError):
            with pool.analyzer():
                raise chess.engine.EngineTerminatedError("crash")
        self.assertTrue(made[0].closed)
        with pool.analyzer() as a:
            self.assertIs(a, made[1])

    def test_bad_puzzle_keeps_the_engine(self):
        made = []
        pool = EnginePool(1, lambda: made.append(FakeAnalyzer()) or made[-1])
        with self.assertRaises(PuzzleDataError):
            with pool.analyzer():
                raise PuzzleDataError("bad FEN")
        with pool.analyzer() as a:
            self.assertIs(a, made[0])
        self.assertEqual(len(made), 1)


class JobQueueTests(unittest.TestCase):
    def test_same_puzzle_runs_once_and_urgent_jumps_the_queue(self):
        order, started, gate = [], threading.Event(), threading.Event()

        def work(pid, _puzzle):
            if pid == "block":
                started.set()
                gate.wait(5)
            order.append(pid)

        jobs = JobQueue(1, work)
        blocker = jobs.submit("block")
        self.assertTrue(started.wait(5))   # the only worker is busy from here on
        a = jobs.submit("a")
        self.assertIs(jobs.submit("a"), a)
        b = jobs.submit("b", urgent=True)
        gate.set()
        for fut in (blocker, a, b):
            fut.result(timeout=5)
        self.assertEqual(order, ["block", "b", "a"])


if __name__ == "__main__":
    unittest.main()
