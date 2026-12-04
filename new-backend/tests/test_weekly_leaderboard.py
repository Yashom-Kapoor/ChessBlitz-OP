"""Check the mobile leaderboard route and its authenticated database call."""
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import test_classroom_membership as fixtures


class WeeklyLeaderboardRouteTests(unittest.TestCase):
    def test_requires_a_session(self):
        client = fixtures.backend.app.test_client()
        self.assertEqual(client.get('/leaderboards/weekly').status_code, 401)

    def test_uses_the_verified_session_and_returns_the_class_and_scores(self):
        payload = {'classroom': {'classroom_id': 1, 'name': 'Class #1'}, 'rankings': [
            {'student_id': 'alice', 'name': 'Alice', 'rating': 27},
        ]}
        db = MagicMock()
        db.rpc.return_value.execute.return_value.data = payload
        auth = SimpleNamespace(get_user=lambda token: SimpleNamespace(user=SimpleNamespace(id='alice')))
        with patch.object(fixtures.backend, 'supabase', SimpleNamespace(auth=auth)), \
                patch.object(fixtures.backend, 'get_supabase_with_auth', return_value=db) as scoped:
            response = fixtures.backend.app.test_client().get('/leaderboards/weekly', headers={'Authorization': 'Bearer test-token'})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, payload)
        scoped.assert_called_once_with('test-token')
        db.rpc.assert_called_once_with('get_my_weekly_leaderboard', {})
