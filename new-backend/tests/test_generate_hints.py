import json
import unittest
from unittest.mock import Mock, patch

from backend import hint_cache as hint_cache_module
from backend.generate_hints import (generate_move, load_examples, reflection_template, select_examples,
                                    template_hints)
from backend.hint_cache import HintCache
from backend.hint_validation import HintValidator
from generate_hints import main, offline_records, puzzles_table_records
from test_classroom_membership import backend as api

def missing_stockfish():
    raise FileNotFoundError("no Stockfish in tests")


EXAMPLES = load_examples()
DEMO_RECORDS = offline_records(list(EXAMPLES))

# Original excerpts quoted in the spec, including text absent from the UI placeholder files.
ORIGINAL_SPOILERS = (
    ("00AhO", 2, 2, "Look for a queen move."),
    ("04E5q", 2, 2, "Look for a rook move."),
    ("00Kia", 3, 3, "Take the enemy queen."),
    ("0cUVg", 3, 3, "Move your pawn one more square."),
)


class HintGeneratorTests(unittest.TestCase):
    def test_cleaned_examples_pass(self):
        for puzzle_id, moves in EXAMPLES.items():
            for record, tiers in zip(DEMO_RECORDS[puzzle_id], moves, strict=True):
                validator = HintValidator(record)
                for tier, hint in enumerate(tiers, 1):
                    with self.subTest(puzzle_id=puzzle_id, move=record["move_index"], tier=tier):
                        self.assertEqual([], validator.check(tier, hint))

    def test_original_spoilers_fail(self):
        for puzzle_id, index, tier, hint in ORIGINAL_SPOILERS:
            with self.subTest(puzzle_id=puzzle_id):
                validator = HintValidator(DEMO_RECORDS[puzzle_id][index - 1])
                self.assertTrue(validator.check(tier, hint))

    def test_blind_examples_exclude_entire_puzzle(self):
        for puzzle_id, moves in EXAMPLES.items():
            selected = select_examples(puzzle_id, 1, EXAMPLES)
            self.assertEqual(len(selected), 3)
            self.assertFalse(any(example in moves for example in selected))

    def test_checks_facts_and_move(self):
        validator = HintValidator(DEMO_RECORDS["00AhO"][1])
        self.assertEqual([], validator.check(2, "Can the enemy queen escape?"))
        self.assertTrue(validator.check(2, "Can your rook attack?"))
        self.assertTrue(validator.check(4, "Play Ra7."))
        self.assertTrue(validator.check(4, "Play Ra8#."))
        self.assertTrue(validator.check(5, "Your knight is on h5."))
        self.assertTrue(validator.check(3, "Take your rook to A-eight."))
        self.assertEqual([], validator.check(4, "Play f8a8."))

    def test_retry_only_replaces_invalid_tiers(self):
        record = DEMO_RECORDS["00AhO"][0]
        valid = EXAMPLES["00AhO"][0]
        bad = ["Play Bb7.", valid[1], valid[2], "Play Qa7.", valid[4]]
        ask = Mock(side_effect=[json.dumps(bad), json.dumps([*valid[:3], "No.", valid[4]])])
        result = generate_move(record, EXAMPLES, ask)
        self.assertEqual(result["tiers"], valid)
        self.assertEqual(result["source"], "llm")
        self.assertEqual(set(result["first_failures"]), {1, 4})
        self.assertEqual(set(result["fallback"]), {4})
        self.assertEqual(ask.call_count, 2)

    def test_retry_call_failure_uses_all_templates(self):
        record = DEMO_RECORDS["00AhO"][0]
        valid = EXAMPLES["00AhO"][0]
        ask = Mock(side_effect=[json.dumps(["", *valid[1:]]), RuntimeError()])
        result = generate_move(record, EXAMPLES, ask)
        self.assertEqual(result["source"], "template")
        self.assertEqual(len(result["fallback"]), 5)

    def test_vague_reflections_fail(self):
        validator = HintValidator(DEMO_RECORDS["00Kia"][0])
        for hint in ("What changes if you look for a new plan?", "Look again at your position.",
                     "Look again at your last move.", "Look again at your pieces and the enemy's."):
            with self.subTest(hint=hint):
                self.assertIn("vague reflection", validator.check(1, hint))
        self.assertEqual([], validator.check(2, "Look again for a check."))   # tier 1 only

    def test_template_reflection_points_at_something(self):
        expected = {
            ("00AhO", 1): "Is the enemy queen safe where it stands?",
            ("00Kia", 1): "Is the enemy queen safe where it stands?",
            ("04E5q", 2): "How safe is the enemy king right now?",
        }
        for puzzle_id, records in DEMO_RECORDS.items():
            for record in records:
                validator = HintValidator(record)
                text = reflection_template(record, validator)
                with self.subTest(puzzle_id=puzzle_id, move=record["move_index"], text=text):
                    self.assertEqual([], validator.check(1, text))
                    self.assertEqual(text, template_hints(record, validator)[0])
                    if (puzzle_id, record["move_index"]) in expected:
                        self.assertEqual(text, expected[puzzle_id, record["move_index"]])

    def test_puzzles_table_fallback_builds_records(self):
        rows = [{"PuzzleId": "00qqD", "Themes": "mate mateIn1", "Moves": "g8f6 h5f7",
                 "FEN": "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3"}]
        query = Mock()
        query.select.return_value.in_.return_value.execute.return_value = Mock(data=rows)
        client = Mock(table=Mock(return_value=query))
        found = puzzles_table_records(["00qqD"], client, analyzer_factory=missing_stockfish)
        record = found["00qqD"][0]
        self.assertEqual((record["move_san"], record["from"], record["to"]), ("Qxf7#", "h5", "f7"))
        self.assertEqual(record["themes"], ["mate", "mateIn1"])
        client.table.assert_called_once_with("Puzzles")

    def test_dry_run_does_not_save(self):
        with patch("generate_hints.save_hints") as save, patch("builtins.print"):
            self.assertEqual(main(["--puzzle-ids", "00AhO", "--dry-run", "--offline"]), 0)
            save.assert_not_called()

    def test_get_hint_uses_generator_and_preserves_legacy_hint(self):
        puzzle = {
            "FEN": "r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3",
            "Moves": "g8f6 h5f7",
            "Themes": "mate mateIn1",
        }
        tiers = [
            "Where could you make a threat?",
            "Look for checkmate.",
            "Look at your queen.",
            "Play Qxf7#.",
            "Qxf7# is checkmate.",
        ]
        ask = Mock(return_value=json.dumps(tiers))
        cache = HintCache(lambda pid: puzzle, engines=1, engine_factory=missing_stockfish,
                          ask_factory=lambda: ask)
        client = api.app.test_client()
        with (
            patch.object(api, "hint_cache", cache),
            patch.dict("os.environ", {"SUPABASE_URL": "", "SUPABASE_SERVICE_KEY": ""}),
            patch("generate_hints.save_hints") as save,
        ):
            response = client.get("/puzzles/00qqD/hints/2")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json(),
                             {"hint": tiers[1], "tiers": tiers, "source": "llm", "cached": True})
            self.assertEqual(ask.call_args.args[0]["record"]["move_index"], 1)
            self.assertEqual(ask.call_args.args[0]["record"]["outcome"]["checkmate"], True)
            self.assertEqual(client.get("/puzzles/00qqD/hints/1").status_code, 400)
            self.assertEqual(client.get("/puzzles/00qqD/hints/4").status_code, 400)
            self.assertEqual(client.get("/puzzles/00qqD/hints/2").get_json()["tiers"], tiers)
            ask.assert_called_once()   # the repeat came from the cache
            save.assert_not_called()

    def test_get_hint_prefers_stored_records(self):
        lookup = Mock()
        cache = HintCache(lookup, engines=1, engine_factory=missing_stockfish, ask_factory=lambda: None)
        with (
            patch.object(api, "hint_cache", cache),
            patch.dict("os.environ", {"SUPABASE_URL": "https://example.supabase.co",
                                      "SUPABASE_SERVICE_KEY": "test-key"}),
            patch.object(hint_cache_module, "get_records", return_value=DEMO_RECORDS["00AhO"]),
            patch.object(cache, "_read_stored", return_value={}),
        ):
            response = api.app.test_client().get("/puzzles/00AhO/hints/4")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.get_json()["tiers"][3], "Play Ra8.")
            lookup.assert_not_called()


if __name__ == "__main__":
    unittest.main()
