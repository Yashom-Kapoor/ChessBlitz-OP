"""Exercise claims, item use and account isolation against real, isolated PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
import json
import unittest
from pathlib import Path

import test_leaderboard_sync as fixtures
from test_leaderboard_sync import ALICE, BOB

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"
REWARDS = MIGRATIONS / "20261202000100_puzzle_reward_inventory.sql"
WHEEL = MIGRATIONS / "20261202000200_instant_board_wheel.sql"
PRIVATE_ODDS = MIGRATIONS / "20261202000300_private_wheel_odds.sql"
SMALLER_GAIN = MIGRATIONS / "20261203000100_smaller_rating_gain.sql"


class RewardTests(unittest.TestCase):
    setUpClass = classmethod(fixtures.LeaderboardSyncTests.setUpClass.__func__)
    stop_server = classmethod(fixtures.LeaderboardSyncTests.stop_server.__func__)
    sql = classmethod(fixtures.LeaderboardSyncTests.sql.__func__)

    def setUp(self):
        self.sql(f"""
            drop schema if exists puzzle_rewards cascade;
            drop schema public cascade;
            create schema public;
            create schema if not exists auth;
            create or replace function auth.uid() returns uuid language sql stable as $$
              select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid; $$;
            grant usage on schema public, auth to authenticated;
            create table public."Users"(user_id uuid primary key, name text, rating int, puzzles_completed int default 0);
            create table public."Ratings"(student_id uuid primary key, name text, overall int, pin int, fork int);
            create table public."Shop"(student_id uuid primary key, currency int);
            create table public."Shop-Items"(item_name text primary key, currency_cost int);
            create table public."Puzzles"("PuzzleId" text primary key, "Rating" int, "Themes" text);
            create table public."Puzzle_Attempts"(studentid uuid, puzzleid text, completed bool, time_elapsed int,
                         rating_gain int, created_at timestamptz default now());
            insert into public."Users"(user_id,name,rating) values ('{ALICE}','Alice',1200),('{BOB}','Bob',1200);
            insert into public."Puzzles" select 'p'||n, 1009,
                case when n <= 30 then 'fork pin deflection' else 'fork intermezzo' end from generate_series(1,60) n;
            insert into public."Shop-Items" values ('space_board',100);
            grant select, update on public."Shop" to authenticated;
            grant select on public."Shop-Items" to authenticated;
        """)
        for name in (
            "20261118000100_sync_leaderboard_profiles.sql",
            "20261127000100_puzzle_set_rating_window.sql",
        ):
            self.sql((MIGRATIONS / name).read_text())
        self.sql(REWARDS.read_text())
        # An account with an old partially solved board and two unused boost items.
        self.previous_board = self.call("public.open_rated_board()", BOB)
        self.call(
            f"""public.save_puzzle_attempt('{self.previous_board["puzzleIds"][0]}',
                     true, 12, '{self.previous_board["id"]}')""",
            BOB,
        )
        self.sql(f"update puzzle_rewards.inventory set boosts=2 where player='{BOB}'")
        self.sql(WHEEL.read_text())
        self.sql(PRIVATE_ODDS.read_text())
        self.sql(SMALLER_GAIN.read_text())

    def call(self, expr, user=ALICE, prefix=""):
        output = self.sql(
            f"set role authenticated; set request.jwt.claim.sub='{user}'; {prefix} select {expr};"
        )
        return json.loads(output)

    def board(self):
        return self.call("public.open_rated_board()")

    def enable(self):
        self.sql("update puzzle_rewards.settings set draws_enabled = true")

    def solve(self, b, number=0, won=True, seed=None):
        prefix = f"select setseed({seed});" if seed is not None else ""
        return self.call(
            f"""public.save_puzzle_attempt('{b["puzzleIds"][number]}',
                             {str(won).lower()}, 12, '{b["id"]}')""",
            prefix=prefix,
        )

    def settle(self, b, seed):
        for index in range(8):
            self.solve(b, index)
        return self.solve(b, 8, seed=seed)["board"]

    def claim(self, b, user=ALICE):
        return self.call(f"""public.claim_rated_board('{b["id"]}')""", user)

    def advance(self, b, theme=None, user=ALICE):
        tactic = f"'{theme}'" if theme else "null"
        return self.call(f"""public.advance_rated_board('{b["id"]}', {tactic})""", user)

    def seeds(self):
        # Search reproducibly on the installed PostgreSQL version. Each subsequent spin
        # still goes through the actual RNG and the ninth solve's transaction.
        values = self.sql("""
            create function pg_temp.first_roll(s float8) returns int language plpgsql volatile as $$
            begin perform setseed(s); return floor(random()*100); end $$;
            with rolls as materialized (select i/1000.0 as seed, pg_temp.first_roll(i/1000.0) as r
                                       from generate_series(-1000,1000) i)
            select json_object_agg(kind,seed) from
              (select p.kind,min(r.seed) seed from puzzle_rewards.prize_pool() p
               join rolls r on r.r <@ p.rolls group by p.kind) found;
        """)
        return json.loads(values)

    def wallet(self):
        return int(
            self.sql(
                f"""select coalesce((select currency from public."Shop" where student_id='{ALICE}'),0)"""
            )
        )

    def test_wheel_rollout_enables_new_boards_and_keeps_an_existing_offer(self):
        rollout = MIGRATIONS / "20261202000400_enable_reward_wheel.sql"
        self.sql(rollout.read_text())
        self.assertTrue(self.board()["useDraw"])
        restored = self.call("public.open_rated_board()", BOB)
        self.assertFalse(restored["useDraw"])
        self.assertEqual(restored["id"], self.previous_board["id"])

    def test_wheel_odds_and_permanent_unlocks(self):
        self.enable()
        seeds = self.seeds()
        board = self.board()
        self.assertNotIn("drawOdds", board)
        with self.assertRaisesRegex(AssertionError, "permission denied"):
            self.call("puzzle_rewards.prize_pool()")
        private_odds = json.loads(
            self.sql(
                "select json_object_agg(kind, upper(rolls) - lower(rolls)) from puzzle_rewards.prize_pool()"
            )
        )
        self.assertEqual(private_odds, {"blitz": 54, "rating_boost": 25, "theme_focus": 20, "board_theme": 1})
        self.assertEqual(set(seeds), set(private_odds))
        splits = self.sql(
            "select count(*),count(distinct r) from generate_series(0,99) r join puzzle_rewards.prize_pool() on r <@ rolls"
        )
        self.assertEqual(splits, "100|100")
        unlocked = set()
        for kind in ["blitz", "board_theme", "board_theme", "board_theme"]:
            before = self.wallet()
            result = self.settle(board, seeds[kind])
            prize = result["prize"]
            self.assertEqual(self.board()["prize"], prize)
            if kind == "blitz" or len(unlocked) == 2:
                self.assertEqual(prize["kind"], "blitz")
                self.assertIn(prize["amount"], (250, 500, 1000) if kind == "blitz" else (500,))
                self.assertEqual(self.wallet(), before + prize["amount"])
            else:
                self.assertEqual(prize["kind"], "board_theme")
                self.assertIn(prize["theme"], {"space_board", "pixel_board"} - unlocked)
                unlocked.add(prize["theme"])
                self.assertEqual(
                    self.sql(f"""select {prize["theme"]} from public."Shop" where student_id='{ALICE}'"""),
                    "t",
                )
            board = self.advance(board)

    def test_only_nine_distinct_solves_settle_and_concurrent_retries_cannot_pay_twice(self):
        self.enable()
        b = self.board()
        outside = next(f"p{n}" for n in range(1, 61) if f"p{n}" not in b["puzzleIds"])
        with self.assertRaisesRegex(AssertionError, "not on this board"):
            self.call(f"""public.save_puzzle_attempt('{outside}',true,0,'{b["id"]}')""")
        for i in range(8):
            self.solve(b, i)
        self.solve(b, 0)
        self.solve(b, 8, won=False)
        self.assertIsNone(self.board()["prize"])
        with self.assertRaisesRegex(AssertionError, "Finish all nine"):
            self.claim(b)
        seed = self.seeds()["blitz"]
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: self.solve(b, 8, seed=seed)["board"], range(4)))
        self.assertTrue(all(result == results[0] for result in results))
        self.assertEqual(self.board(), results[0])
        prize = self.claim(b)
        self.assertEqual(self.wallet(), prize["amount"])
        with self.assertRaisesRegex(AssertionError, "Board not found"):
            self.claim(b, BOB)
        with self.assertRaisesRegex(AssertionError, "Board not found"):
            self.advance(b, user=BOB)
        with self.assertRaisesRegex(AssertionError, "did not award Theme Focus"):
            self.advance(b, "fork")
        self.assertEqual(len(self.advance(b)["completedIds"]), 0)
        self.assertEqual(self.claim(b), prize)
        self.assertEqual(self.wallet(), prize["amount"])

    def test_legacy_offers_keep_their_original_amount(self):
        b = self.board()
        self.enable()
        for i in range(9):
            self.solve(b, i)
        self.assertIsNone(self.board()["prize"])
        self.assertEqual(self.claim(b), {"kind": "blitz", "amount": 1000})
        self.assertEqual(self.wallet(), 1000)
        self.assertTrue(self.board()["useDraw"])
        self.call("public.buy_shop_item('space_board')")
        self.assertEqual(self.wallet(), 900)
        with self.assertRaisesRegex(AssertionError, "already unlocked"):
            self.call("public.buy_shop_item('space_board')")

    def test_boost_is_already_active_after_relaunch_and_only_spent_once(self):
        self.enable()
        b = self.board()
        finish = self.settle(b, self.seeds()["rating_boost"])
        self.assertEqual(finish["prize"], {"kind": "rating_boost"})
        self.assertEqual(finish["boostsRemaining"], 1)
        self.assertEqual(self.board(), finish)
        next_board = self.advance(b)
        self.assertEqual(self.advance(b), next_board)
        self.assertEqual(self.board()["boostsRemaining"], 1)
        self.call("public.save_puzzle_attempt('p1',true,1,null)")
        self.solve(next_board, won=False)
        self.sql(
            f"""update public."Puzzles" set "Rating"=null where "PuzzleId"='{next_board["puzzleIds"][1]}'"""
        )
        self.assertEqual(self.solve(next_board, 1)["board"]["boostsRemaining"], 1)
        self.sql(f"""update public."Users" set rating=1200 where user_id='{ALICE}'""")
        win = self.solve(next_board)
        self.assertEqual((win["multiplier"], win["data"]["rating_gain"]), (2, 8))
        self.assertEqual(self.solve(next_board)["data"], win["data"])
        self.assertEqual(self.board()["boostsRemaining"], 0)
        self.assertEqual(self.solve(next_board, 2)["multiplier"], 1)

    def test_focus_prompt_and_exact_nine_puzzles_survive_restarts(self):
        self.enable()
        b = self.board()
        pending = self.settle(b, self.seeds()["theme_focus"])
        self.assertTrue(pending["focusRequired"])
        self.assertEqual(self.board(), pending)
        with self.assertRaisesRegex(AssertionError, "Choose a tactic"):
            self.advance(b)
        for theme, error in [("skewer", "Too few matching"), ("deflection", "available tactic")]:
            with self.assertRaisesRegex(AssertionError, error):
                self.advance(b, theme)
            self.assertEqual(self.board(), pending)
        with ThreadPoolExecutor(max_workers=3) as pool:
            drawn = list(pool.map(lambda _: self.advance(b, "pin"), range(3)))
        focused = drawn[0]
        self.assertTrue(all(other == focused for other in drawn))
        self.assertEqual(focused["themes"], ["pin"])
        self.assertEqual(focused["pieceThemes"], ["pin"] * 9)
        self.assertFalse(set(b["puzzleIds"]) & set(focused["puzzleIds"]))
        self.assertFalse(focused["focusRequired"])
        self.solve(focused, 2)
        resumed = self.board()
        self.assertEqual(resumed["puzzleIds"], focused["puzzleIds"])
        self.assertEqual(resumed["completedIds"], focused["puzzleIds"][2:3])
        self.assertEqual(self.advance(b, "fork"), resumed)
        finish = self.settle(focused, self.seeds()["blitz"])
        self.assertIsNotNone(finish["prize"])
        self.assertEqual(len(self.advance(focused)["themes"]), 10)

    def test_upgrade_preserves_board_and_automatically_arms_older_spare_boosts(self):
        restored = self.call("public.open_rated_board()", BOB)
        self.assertEqual(restored["id"], self.previous_board["id"])
        self.assertEqual(restored["puzzleIds"], self.previous_board["puzzleIds"])
        self.assertEqual(restored["completedIds"], restored["puzzleIds"][:1])
        self.assertEqual(restored["boostsRemaining"], 2)
        for index, remaining in [(1, 1), (2, 0)]:
            win = self.call(
                f"""public.save_puzzle_attempt('{restored["puzzleIds"][index]}',
                                true, 12, '{restored["id"]}')""",
                BOB,
            )
            self.assertEqual(win["multiplier"], 2)
            self.assertEqual(win["board"]["boostsRemaining"], remaining)

    def test_legacy_import_uses_real_attempts_and_is_one_time(self):
        ids = "array['p1','p2','p3','p4','p5','p6','p7','p8','p9']"
        self.call("public.save_puzzle_attempt('p1',true,1,null)")
        b = self.call(f"public.open_rated_board({ids}, {ids}, now()-interval '1 hour')")
        self.assertEqual(b["puzzleIds"], [f"p{i}" for i in range(1, 10)])
        self.assertEqual(b["completedIds"], ["p1"])
        self.assertEqual(self.board(), b)
        self.sql(WHEEL.read_text())
        self.sql(PRIVATE_ODDS.read_text())
        self.assertEqual(self.board(), b)
        with self.assertRaisesRegex(AssertionError, "permission denied"):
            self.sql("set role authenticated; select * from puzzle_rewards.inventory")
        self.assertEqual(
            self.sql("select has_function_privilege('anon','public.claim_rated_board(uuid)','execute')"), "f"
        )
