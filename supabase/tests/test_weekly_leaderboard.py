"""Weekly standings are aggregated in the caller's classroom, without exposing attempt rows."""
import json
import unittest
from pathlib import Path

import test_leaderboard_sync as fixtures
from test_leaderboard_sync import ALICE, BOB, NEW_USER

MIGRATION = Path(__file__).resolve().parents[1] / 'migrations' / '20261201000100_weekly_classroom_leaderboard.sql'


class WeeklyLeaderboardTests(unittest.TestCase):
    setUpClass = classmethod(fixtures.LeaderboardSyncTests.setUpClass.__func__)
    stop_server = classmethod(fixtures.LeaderboardSyncTests.stop_server.__func__)
    sql = classmethod(fixtures.LeaderboardSyncTests.sql.__func__)

    def setUp(self):
        self.sql(f"""
          drop schema public cascade;
          create schema public;
          grant usage on schema public to authenticated, anon;
          create schema if not exists auth;
          create or replace function auth.uid() returns uuid language sql stable as $$
            select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
          $$;
          create table public."Users" (user_id uuid primary key, classroom bigint);
          create table public."Ratings" (student_id uuid primary key, name text);
          create table public."Classroom-DB" (classroom_id bigint primary key, name text);
          create table public."Puzzle_Attempts" (studentid uuid, rating_gain int, created_at timestamptz);
          insert into public."Classroom-DB" values (1, 'Class #1'), (2, 'Class #2');
          insert into public."Users" values ('{ALICE}', 1), ('{BOB}', 1), ('{NEW_USER}', 2);
          insert into public."Ratings" values ('{ALICE}', 'Ace'), ('{BOB}', 'Bob'), ('{NEW_USER}', 'Other');
        """)
        self.sql(MIGRATION.read_text())

    def standings(self, user=ALICE):
        res = self.sql(f"""set role authenticated; set timezone='America/Los_Angeles';
            set request.jwt.claim.sub='{user}'; select public.get_my_weekly_leaderboard();""")
        return json.loads(res)

    def test_counts_gains_and_losses_from_monday_utc_for_current_classmates_only(self):
        self.sql(f"""set timezone='UTC';
          insert into public."Puzzle_Attempts" values
            ('{ALICE}', 50, date_trunc('week', now()) - interval '1 microsecond'),
            ('{ALICE}', 12, date_trunc('week', now())),
            ('{ALICE}', -4, now()), ('{BOB}', -2, now()), ('{NEW_USER}', 90, now()),
            ('{BOB}', 100, now() + interval '8 days');""")
        self.assertEqual(self.standings(), {'classroom': {'classroom_id': 1, 'name': 'Class #1'}, 'rankings': [
            {'student_id': ALICE, 'name': 'Ace', 'rating': 8}, {'student_id': BOB, 'name': 'Bob', 'rating': -2},
        ]})
        self.sql(f"""update public."Users" set classroom=2 where user_id='{ALICE}';""")
        self.assertEqual([r['student_id'] for r in self.standings()['rankings']], [NEW_USER, ALICE])

    def test_empty_week_and_no_enrollment_are_distinct(self):
        self.assertEqual(self.standings()['rankings'], [])
        self.assertEqual(self.standings()['classroom']['name'], 'Class #1')
        self.sql(f"""update public."Users" set classroom=null where user_id='{ALICE}';""")
        self.assertEqual(self.standings(), {'classroom': None, 'rankings': []})

    def test_read_access_is_limited_to_the_authenticated_aggregate(self):
        self.assertEqual(self.sql("select has_function_privilege('anon', 'public.get_my_weekly_leaderboard()', 'execute')"), 'f')
        self.assertEqual(self.sql("""select has_table_privilege('authenticated', 'public."Puzzle_Attempts"', 'select')"""), 'f')
        self.assertEqual(self.standings(''), {'classroom': None, 'rankings': []})
