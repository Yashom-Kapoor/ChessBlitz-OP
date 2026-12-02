"""HTTP contract for authenticated reward transactions."""

import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from postgrest.exceptions import APIError

import test_classroom_membership as fixtures

BOARD = "11111111-1111-4111-8111-111111111111"


class BoardRewardTest(unittest.TestCase):
    def setUp(self):
        self.client = fixtures.backend.app.test_client()
        self.headers = {"Authorization": "Bearer test-token"}
        self.database = MagicMock()
        auth = SimpleNamespace(get_user=lambda token: SimpleNamespace(user=SimpleNamespace(id="alice")))
        for p in [
            patch.object(fixtures.backend, "supabase", SimpleNamespace(auth=auth)),
            patch.object(fixtures.backend, "get_supabase_with_auth", return_value=self.database),
        ]:
            p.start()
            self.addCleanup(p.stop)

    def test_all_reward_routes_require_authentication(self):
        for method, path in [
            ("post", "/puzzles/board"),
            ("post", "/puzzles/board-reward"),
            ("get", "/shop/inventory"),
            ("post", "/shop/inventory/activate"),
            ("post", "/puzzles/completed"),
        ]:
            self.assertEqual(getattr(self.client, method)(path).status_code, 401)
        self.database.rpc.assert_not_called()

    def test_claim_requires_board_and_forwards_only_its_id(self):
        for body in [{}, {"board_id": 12}, []]:
            self.assertEqual(
                self.client.post("/puzzles/board-reward", json=body, headers=self.headers).status_code, 400
            )
        self.database.rpc.assert_not_called()
        prize = {"kind": "theme_focus"}
        self.database.rpc.return_value.execute.return_value.data = prize
        response = self.client.post(
            "/puzzles/board-reward", json={"board_id": BOARD, "amount": 99999}, headers=self.headers
        )
        self.database.rpc.assert_called_once_with("claim_rated_board", {"board_id": BOARD})
        self.assertEqual((response.status_code, response.json), (201, prize))

    def test_conflict_keeps_its_status_and_retry_message(self):
        self.database.rpc.return_value.execute.side_effect = APIError(
            {"code": "PT409", "message": "Finish all nine puzzles first."}
        )
        response = self.client.post("/puzzles/board-reward", json={"board_id": BOARD}, headers=self.headers)
        self.assertEqual(
            (response.status_code, response.json), (409, {"error": "Finish all nine puzzles first."})
        )

    def test_attempt_uses_authenticated_identity_and_ignores_client_multiplier(self):
        body = {"puzzleid": "p1", "board_id": BOARD, "completed": True, "multiplier": 200}
        self.assertEqual(
            self.client.post(
                "/puzzles/completed", json={**body, "studentid": "bob"}, headers=self.headers
            ).status_code,
            403,
        )
        self.database.rpc.return_value.execute.return_value.data = {"multiplier": 1}
        self.assertEqual(
            self.client.post("/puzzles/completed", json=body, headers=self.headers).status_code, 201
        )
        self.database.rpc.assert_called_once_with(
            "save_puzzle_attempt", {"puzzle_id": "p1", "rated_board": BOARD, "elapsed": None, "won": True}
        )

    def test_activation_passes_chosen_theme_and_inventory_version(self):
        self.database.rpc.return_value.execute.return_value.data = {"queued_theme": "fork"}
        response = self.client.post(
            "/shop/inventory/activate",
            json={"item": "theme_focus", "theme": "fork", "version": 2},
            headers=self.headers,
        )
        self.assertEqual(response.json, {"queued_theme": "fork"})
        self.database.rpc.assert_called_once_with(
            "activate_puzzle_item", {"item": "theme_focus", "theme": "fork", "expected_version": 2}
        )
