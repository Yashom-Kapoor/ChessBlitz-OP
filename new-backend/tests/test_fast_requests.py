"""Requests skip repeat Auth round trips, and a puzzle save returns the player's new numbers."""
import time
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import jwt as pyjwt
import test_classroom_membership as fixtures

backend = fixtures.backend
SECRET = 'test-jwt-secret-that-is-long-enough-for-hs256'


def make_token(user_id='alice', secret=SECRET, audience='authenticated', expires_in=3600):
    return pyjwt.encode({'sub': user_id, 'aud': audience, 'exp': int(time.time()) + expires_in}, secret, algorithm='HS256')


class VerifyTokenTest(unittest.TestCase):
    def setUp(self):
        backend._verified_tokens.clear()
        self.addCleanup(backend._verified_tokens.clear)
        self.get_user = MagicMock(return_value=SimpleNamespace(user=SimpleNamespace(id='alice')))
        p = patch.object(backend, 'supabase', SimpleNamespace(auth=SimpleNamespace(get_user=self.get_user)))
        p.start()
        self.addCleanup(p.stop)

    def test_secret_verifies_locally_without_calling_auth(self):
        with patch.object(backend, 'SUPABASE_JWT_SECRET', SECRET):
            self.assertEqual(backend.verify_token(make_token()), 'alice')
        self.get_user.assert_not_called()

    def test_secret_rejects_forged_expired_and_anon_tokens(self):
        with patch.object(backend, 'SUPABASE_JWT_SECRET', SECRET):
            for token in [make_token(secret='some-other-secret-that-is-long-enough'),
                          make_token(expires_in=-10), make_token(audience='anon')]:
                with self.assertRaises(pyjwt.PyJWTError):
                    backend.verify_token(token)

    def test_without_secret_auth_is_asked_once_then_cached(self):
        token = make_token()
        with patch.object(backend, 'SUPABASE_JWT_SECRET', None):
            self.assertEqual(backend.verify_token(token), 'alice')
            self.assertEqual(backend.verify_token(token), 'alice')
        self.get_user.assert_called_once_with(token)

    def test_cache_expires(self):
        token = make_token()
        with patch.object(backend, 'SUPABASE_JWT_SECRET', None):
            backend.verify_token(token)
            backend._verified_tokens[token] = ('alice', time.time() - 1)
            backend.verify_token(token)
        self.assertEqual(self.get_user.call_count, 2)

    def test_rejected_tokens_are_not_cached(self):
        self.get_user.side_effect = Exception('invalid JWT')
        token = make_token()
        with patch.object(backend, 'SUPABASE_JWT_SECRET', None):
            for _ in range(2):
                with self.assertRaises(Exception):
                    backend.verify_token(token)
        self.assertEqual(self.get_user.call_count, 2)
        self.assertNotIn(token, backend._verified_tokens)

    def test_bad_token_is_a_401(self):
        self.get_user.side_effect = Exception('invalid JWT')
        response = backend.app.test_client().get('/users/me', headers={'Authorization': 'Bearer nope'})
        self.assertEqual(response.status_code, 401)


class UserSupabaseTest(unittest.TestCase):
    def test_clients_share_one_pool_and_keep_their_own_token(self):
        alice, bob = backend.get_supabase_with_auth('alice-jwt'), backend.get_supabase_with_auth('bob-jwt')
        self.assertIs(alice.postgrest.session, backend.SUPABASE_HTTP)
        self.assertIs(bob.postgrest.session, backend.SUPABASE_HTTP)
        self.assertEqual(alice.table('Users').headers['Authorization'], 'Bearer alice-jwt')
        self.assertEqual(bob.table('Users').headers['Authorization'], 'Bearer bob-jwt')
        self.assertNotIn('Authorization', backend.SUPABASE_HTTP.headers)


class CompletedPuzzleResponseTest(unittest.TestCase):
    def setUp(self):
        auth = SimpleNamespace(get_user=lambda token: SimpleNamespace(user=SimpleNamespace(id='alice')))
        for p in [patch.object(backend, 'supabase', SimpleNamespace(auth=auth)),
                  patch.object(backend, 'get_supabase_with_auth', return_value=MagicMock())]:
            p.start()
            self.addCleanup(p.stop)
        self.client = backend.app.test_client()

    def post(self, body):
        stubs = {
            'get_user_info': MagicMock(return_value={'rating': 1200, 'puzzles_completed': 3}),
            'get_puzzle_by_id': MagicMock(return_value={'Rating': 1200, 'Themes': 'pin fork'}),
            'record_puzzle_completion': MagicMock(return_value={'id': 1}),
            'update_user_info': MagicMock(),
            'update_theme_ratings': MagicMock(return_value={'pin': 1016}),
        }
        with patch.multiple(backend, **stubs):
            response = self.client.post('/puzzles/completed', headers={'Authorization': 'Bearer test-token'}, json=body)
        return response, stubs

    def test_returns_new_rating_count_and_theme_ratings(self):
        response, _ = self.post({'puzzleid': 'p1', 'studentid': 'alice', 'completed': True})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json['rating'], 1216)
        self.assertEqual(response.json['puzzles_completed'], 4)
        self.assertEqual(response.json['theme_ratings'], {'pin': 1016})

    def test_invalid_body_is_rejected_before_touching_the_database(self):
        response, stubs = self.post({'puzzleid': 'p1', 'studentid': 'alice'})
        self.assertEqual(response.status_code, 400)
        stubs['get_user_info'].assert_not_called()



class HealthTest(unittest.TestCase):
    def test_health_answers_without_a_token(self):
        response = backend.app.test_client().get('/health')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {'ok': True})


if __name__ == '__main__':
    unittest.main()
