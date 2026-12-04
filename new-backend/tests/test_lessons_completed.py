"""Lesson progress is one number per player that only goes up."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch
import test_classroom_membership as fixtures


class LessonsCompletedRouteTest(unittest.TestCase):
    def setUp(self):
        self.store = fixtures.Store()
        for row in self.store.rows['Users']:
            row['lessons_completed'] = 0
        self.client = fixtures.backend.app.test_client()
        self.headers = {'Authorization': 'Bearer alice-token'}
        auth = SimpleNamespace(get_user=lambda token: SimpleNamespace(user=SimpleNamespace(id='alice')))
        for p in [patch.object(fixtures.backend, 'supabase', SimpleNamespace(auth=auth)),
                  patch.object(fixtures.backend, 'get_supabase_with_auth', return_value=self.store)]:
            p.start()
            self.addCleanup(p.stop)

    def save(self, body):
        return self.client.patch('/users/me/lessons', json=body, headers=self.headers)

    def test_requires_authentication(self):
        self.assertEqual(self.client.patch('/users/me/lessons', json={'lessons_completed': 1}).status_code, 401)

    def test_saves_only_the_signed_in_players_count(self):
        result = self.save({'lessons_completed': 3, 'user_id': 'bob'})
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json, {'lessons_completed': 3})
        self.assertEqual([r['lessons_completed'] for r in self.store.rows['Users']], [3, 0])

    def test_never_goes_down(self):
        self.save({'lessons_completed': 4})
        result = self.save({'lessons_completed': 2})
        self.assertEqual(result.json, {'lessons_completed': 4})
        self.assertEqual(self.store.rows['Users'][0]['lessons_completed'], 4)

    def test_rejects_bad_input(self):
        for body in [None, {}, {'lessons_completed': -1}, {'lessons_completed': 1.5},
                     {'lessons_completed': '2'}, {'lessons_completed': True}, {'lessons_completed': 1001}]:
            with self.subTest(body=body):
                self.assertEqual(self.save(body).status_code, 400)
        self.assertEqual(self.store.rows['Users'][0]['lessons_completed'], 0)

    def test_missing_profile_and_database_failure(self):
        self.store.rows['Users'] = [self.store.rows['Users'][1]]
        self.assertEqual(self.save({'lessons_completed': 1}).status_code, 404)
        self.store.fail = True
        with self.assertLogs(fixtures.backend.app.logger, level='ERROR'):
            self.assertEqual(self.save({'lessons_completed': 1}).status_code, 500)
