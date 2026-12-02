"""Exercise claims, item use and account isolation against real, isolated PostgreSQL."""

from concurrent.futures import ThreadPoolExecutor
import json
import unittest
from pathlib import Path

import test_leaderboard_sync as fixtures
from test_leaderboard_sync import ALICE, BOB

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"
REWARDS = MIGRATIONS / "20261202000100_puzzle_reward_inventory.sql"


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

    def call(self, expr, user=ALICE, prefix=""):
        output = self.sql(
            f"set role authenticated; set request.jwt.claim.sub='{user}'; {prefix} select {expr};"
        )
        return json.loads(output)

    def board(self):
        return self.call("public.open_rated_board()")

    def inventory(self):
        return self.call("public.get_puzzle_inventory()")

    def enable(self):
        self.sql("update puzzle_rewards.settings set draws_enabled = true")

    def solve(self, b, number=0, won=True):
        return self.call(f"""public.save_puzzle_attempt('{b["puzzleIds"][number]}',
                             {str(won).lower()}, 12, '{b["id"]}')""")

    def claim(self, b, seed=None):
        prefix = f"select setseed({seed});" if seed is not None else ""
        return self.call(f"""public.claim_rated_board('{b["id"]}')""", prefix=prefix)

    def test_only_nine_assigned_recorded_solves_claim_once_even_in_parallel(self):
        self.enable()
        b = self.board()
        self.assertEqual(self.board(), b)
        with self.assertRaisesRegex(AssertionError, "Finish all nine"):
            self.claim(b)
        outside = next(f"p{n}" for n in range(1, 61) if f"p{n}" not in b["puzzleIds"])
        with self.assertRaisesRegex(AssertionError, "not on this board"):
            self.call(f"""public.save_puzzle_attempt('{outside}',true,0,'{b["id"]}')""")
        for i in range(9):
            self.solve(b, i)
        old_inventory = self.inventory()
        with ThreadPoolExecutor(max_workers=5) as pool:
            prizes = list(pool.map(lambda _: self.claim(b), range(5)))
        self.assertTrue(all(p == prizes[0] for p in prizes))
        self.assertEqual(self.inventory()["version"], old_inventory["version"] + 1)
        self.assertEqual(self.inventory()["last_reward"], prizes[0])
        with self.assertRaisesRegex(AssertionError, "Board not found"):
            self.call(f"""public.claim_rated_board('{b["id"]}')""", BOB)
        next_board = self.board()
        self.assertFalse(set(b["puzzleIds"]) & set(next_board["puzzleIds"]))
        self.assertEqual(self.claim(b), prizes[0])

    def test_existing_button_terms_preserved_until_approved_release(self):
        b = self.board()
        self.assertFalse(b["useDraw"])
        self.enable()
        for i in range(9):
            self.solve(b, i)
        self.assertEqual(self.claim(b), {"kind": "blitz", "amount": 1000})
        self.assertEqual(self.inventory()["currency"], 1000)
        self.assertTrue(self.board()["useDraw"])
        self.call("public.buy_shop_item('space_board')")
        self.assertEqual(self.inventory()["currency"], 900)
        self.assertIn("space_board", self.inventory()["owned_boards"])
        with self.assertRaisesRegex(AssertionError, "already unlocked"):
            self.call("public.buy_shop_item('space_board')")

    def test_armed_boost_only_doubles_positive_board_elo_once(self):
        b = self.board()
        self.sql(f"update puzzle_rewards.inventory set boosts=2 where player='{ALICE}'")
        active = self.call("public.activate_puzzle_item('rating_boost',null,0)")
        self.assertEqual((active["boosts"], active["boost_active"]), (1, True))
        with self.assertRaisesRegex(AssertionError, "Inventory changed"):
            self.call("public.activate_puzzle_item('rating_boost',null,0)")
        self.call("public.save_puzzle_attempt('p1',false,1,null)")
        self.solve(b, won=False)
        self.assertTrue(self.inventory()["boost_active"])
        self.sql(f"""update public."Users" set rating=1200 where user_id='{ALICE}'""")
        first = self.solve(b)
        self.assertEqual(first["data"]["rating_gain"], 16)
        replay = self.solve(b)
        self.assertEqual(replay["data"], first["data"])
        self.assertEqual(replay["multiplier"], 2)
        self.assertFalse(self.inventory()["boost_active"])
        self.assertEqual(self.inventory()["boosts"], 1)
        self.assertEqual(
            self.sql(f"""select rating, puzzles_completed from public."Users" where user_id='{ALICE}'"""),
            "1216|3",
        )
        self.assertEqual(
            self.sql(f"""select overall from public."Ratings" where student_id='{ALICE}'"""), "1216"
        )

    def test_unrated_puzzle_preserves_boost_and_rating(self):
        b = self.board()
        self.sql(f"""update public."Puzzles" set "Rating"=null where "PuzzleId"='{b["puzzleIds"][0]}';
                     update puzzle_rewards.inventory set boost_active=true where player='{ALICE}';""")
        self.assertEqual(self.solve(b)["data"]["rating_gain"], 0)
        self.assertTrue(self.inventory()["boost_active"])
        self.assertEqual(self.board()["completedIds"], b["puzzleIds"][:1])
        self.assertEqual(self.sql(f"""select rating from public."Users" where user_id='{ALICE}'"""), "1200")

    def test_focus_resumes_current_board_then_consumes_on_one_full_matching_draw(self):
        b = self.board()
        self.sql(f"update puzzle_rewards.inventory set focuses=1 where player='{ALICE}'")
        with self.assertRaisesRegex(AssertionError, "unlocked"):
            self.call("public.activate_puzzle_item('theme_focus','deflection',0)")
        self.call("public.activate_puzzle_item('theme_focus','skewer',0)")
        self.assertEqual(self.board(), b)
        for i in range(9):
            self.solve(b, i)
        self.claim(b)
        with self.assertRaisesRegex(AssertionError, "Too few matching"):
            self.board()
        inv = self.inventory()
        self.assertEqual((inv["focuses"], inv["queued_theme"]), (1, "skewer"))
        self.call(f"""public.activate_puzzle_item('theme_focus','pin',{inv["version"]})""")
        with ThreadPoolExecutor(max_workers=3) as pool:
            boards = list(pool.map(lambda _: self.board(), range(3)))
        focused = boards[0]
        self.assertTrue(all(other == focused for other in boards))
        self.assertEqual(focused["pieceThemes"], ["pin"] * 9)
        self.assertFalse(set(b["puzzleIds"]) & set(focused["puzzleIds"]))
        self.assertEqual((self.inventory()["focuses"], self.inventory()["queued_theme"]), (0, None))
        for i in range(9):
            self.solve(focused, i)
        self.claim(focused)
        self.assertEqual(len(self.board()["themes"]), 10)

    def test_all_prizes_grant_real_balances_counts_and_distinct_unlocked_themes(self):
        self.enable()
        # Find seeds for each interval on the installed PostgreSQL version.
        seeds = {}
        for i in range(201):
            seed = (i - 100) / 100
            roll = int(self.sql(f"select setseed({seed}); select floor(random()*100);"))
            kind = next(
                kind
                for limit, kind in [
                    (45, "blitz"),
                    (70, "rating_boost"),
                    (90, "theme_focus"),
                    (95, "board_theme"),
                    (100, "puzzle_theme"),
                ]
                if roll < limit
            )
            seeds[kind] = seed
            if len(seeds) == 5:
                break
        self.assertEqual(len(seeds), 5)
        for kind in [*seeds, "board_theme", "puzzle_theme", "board_theme", "puzzle_theme"]:
            b = self.board()
            for i in range(9):
                self.solve(b, i)
            before = self.inventory()
            p = self.claim(b, seeds[kind])
            after = self.inventory()
            if (
                kind == "board_theme"
                and len(before["owned_boards"]) == 2
                or kind == "puzzle_theme"
                and len(before["earned_themes"]) == 2
            ):
                self.assertEqual(p, {"kind": "blitz", "amount": 500})
                self.assertEqual(after["currency"], before["currency"] + 500)
            elif kind == "blitz":
                self.assertIn(p["amount"], (250, 500, 1000))
                self.assertEqual(after["currency"], before["currency"] + p["amount"])
            elif kind in ("rating_boost", "theme_focus"):
                key = "boosts" if kind == "rating_boost" else "focuses"
                self.assertEqual(p["kind"], kind)
                self.assertEqual(after[key], before[key] + 1)
            else:
                key = "owned_boards" if kind == "board_theme" else "unlocked_themes"
                self.assertEqual(p["kind"], kind)
                self.assertNotIn(p["theme"], before[key])
                self.assertIn(p["theme"], after[key])
        inventory = self.inventory()
        self.assertEqual(
            inventory["draw_odds"],
            {"blitz": 45, "rating_boost": 25, "theme_focus": 20, "board_theme": 5, "puzzle_theme": 5},
        )
        self.call(f"""public.activate_puzzle_item('theme_focus','deflection',{inventory["version"]})""")
        self.assertEqual(self.board()["pieceThemes"], ["deflection"] * 9)
        self.assertEqual(set(inventory["earned_themes"]), {"deflection", "intermezzo"})

    def test_legacy_import_uses_real_attempts_and_is_one_time(self):
        ids = "array['p1','p2','p3','p4','p5','p6','p7','p8','p9']"
        self.call("public.save_puzzle_attempt('p1',true,1,null)")
        b = self.call(f"public.open_rated_board({ids}, {ids}, now()-interval '1 hour')")
        self.assertEqual(b["puzzleIds"], [f"p{i}" for i in range(1, 10)])
        self.assertEqual(b["completedIds"], ["p1"])
        self.assertEqual(self.board(), b)
        self.sql(REWARDS.read_text())
        self.assertEqual(self.board(), b)
        with self.assertRaisesRegex(AssertionError, "permission denied"):
            self.sql("set role authenticated; select * from puzzle_rewards.inventory")
        self.assertEqual(
            self.sql("select has_function_privilege('anon','public.claim_rated_board(uuid)','execute')"), "f"
        )
