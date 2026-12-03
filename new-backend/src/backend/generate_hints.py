"""Generate, validate, and optionally save five chess hints per player move."""

from __future__ import annotations

from functools import cache
import json
import logging
import os
from pathlib import Path

import chess
import requests

from .hint_validation import HintValidator, TIER_NAMES

HERE = Path(__file__).resolve().parent
MODEL = "openai/gpt-4o-mini"
URL = "https://openrouter.ai/api/v1/chat/completions"
LOG = logging.getLogger(__name__)
RULES = """You are a chess tutor writing five hints for a child. Use short sentences and simple words.
Return only a JSON list of exactly five nonempty strings in this order:
1. Reflection: ask the player to look again. Do not reveal their moving piece, any square, or any move.
2. Concept: suggest a tactical idea. Do not reveal their moving piece, any square, or any move.
3. Piece: name their moving piece. Do not reveal any square or tell them what to do with the piece.
4. Move: give the exact move_san.
5. Explanation: explain why the move works.
Use only facts in the current record. An example is only a style reference. For concepts, prefer
teaching_themes when the theme applies to this move or its role in the line. A theme may describe
the puzzle as a whole. Refer to a piece or square only if it appears in the move or solution line.
In tiers 1–2, naming an enemy piece is allowed when you explicitly identify it as the enemy's.
Do not invent threats or claim a reply is forced. Use the solution line for what happens next."""


def template_hints(record: dict, validator: HintValidator) -> list[str]:
    san = record["move_san"]
    if record["is_checkmate"]:
        idea, reason = "Look for checkmate.", f"{san} is checkmate. The other side has no legal reply."
    elif validator.move.promotion:
        idea = "Look for a promotion."
        promoted = chess.piece_name(validator.move.promotion)
        reason = f"{san} promotes your pawn to a {promoted}."
    elif record["is_check"] and record["is_capture"]:
        idea, reason = "Can you gain something while giving check?", f"{san} takes a piece and gives check."
    elif record["is_check"]:
        idea = "Find a check that makes the other side respond."
        reason = f"{san} gives check. The other side has to answer it."
    elif record["is_capture"]:
        idea = "Look for a capture that improves your position."
        reason = f"{san} takes the enemy {record['captured_piece']}."
    elif record["outcome"].get("checkmate"):
        idea = "Look for a move that sets up checkmate."
        reason = f"After {san}, the puzzle line ends in checkmate."
    elif record["outcome"].get("promotion"):
        idea = "Look for a move that helps set up a promotion."
        reason = f"After {san}, the puzzle line leads to a promotion."
    elif record["outcome"].get("material_change", 0) > 0:
        idea = "Look for a move that helps you win material later."
        reason = f"After {san}, you come out ahead in material in the puzzle line."
    else:
        idea = "Consider a quiet move. What could it set up?"
        reason = f"{san} is a quiet move. It neither captures nor gives check."
    return [
        "What changes if you look for a new plan?",
        idea,
        f"Take a closer look at your {record['moving_piece']}.",
        f"Play {san}.",
        reason,
    ]


@cache
def load_examples() -> dict:
    return json.loads((HERE / "hint_examples.json").read_text())


def select_examples(puzzle_id: str, move_index: int, examples: dict) -> list[list[str]]:
    others = [moves for example_id, moves in examples.items() if example_id != puzzle_id]
    start = (move_index - 1) % len(others)
    return [moves[(move_index - 1) % len(moves)] for moves in (others + others)[start:start + 3]]


class OpenRouter:
    def __init__(self, key: str):
        self.key = key
        self.calls = 0
        self.input_tokens = 0
        self.output_tokens = 0
        self.costs = []

    def __call__(self, payload: dict) -> str:
        self.calls += 1
        response = requests.post(
            URL,
            headers={"Authorization": f"Bearer {self.key}"},
            json={
                "model": MODEL,
                "temperature": 0.3,
                "max_tokens": 450,
                "usage": {"include": True},
                "messages": [
                    {"role": "system", "content": RULES},
                    {"role": "user", "content": json.dumps(payload)},
                ],
            },
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        usage = data.get("usage") or {}
        self.input_tokens += usage.get("prompt_tokens") or 0
        self.output_tokens += usage.get("completion_tokens") or 0
        if isinstance(usage.get("cost"), (int, float)):
            self.costs.append(usage["cost"])
        return data["choices"][0]["message"]["content"]


def openrouter_client() -> OpenRouter | None:
    key = os.environ.get("OPEN_ROUTER_KEY")
    return OpenRouter(key) if key else None


def parse_hints(content: str) -> list:
    try:
        tiers = json.loads(content)
    except (TypeError, ValueError):
        return [None] * 5
    return tiers if isinstance(tiers, list) and len(tiers) == 5 else [None] * 5


def generate_move(record: dict, examples: dict, ask: OpenRouter | None) -> dict:
    validator = HintValidator(record)
    payload = {
        "record": record,
        "style_examples": select_examples(record["puzzle_id"], record["move_index"], examples),
    }
    tiers = [None] * 5
    first_failures = {}
    fallback = {}
    for attempt in range(2):
        try:
            if ask is None:
                raise RuntimeError("OpenRouter disabled or OPEN_ROUTER_KEY missing")
            content = ask(payload)
        except (requests.RequestException, ValueError, KeyError, TypeError, IndexError, RuntimeError) as error:
            status = getattr(getattr(error, "response", None), "status_code", None)
            detail = f"HTTP {status}" if status else type(error).__name__
            if ask is None:
                detail = str(error)
            fallback = dict.fromkeys(range(1, 6), f"LLM call failed ({detail})")
            break

        failures = {}
        for tier, hint in enumerate(parse_hints(content), 1):
            if tiers[tier - 1] is not None:
                continue
            if errors := validator.check(tier, hint):
                failures[tier] = errors
            else:
                tiers[tier - 1] = hint.strip()
        if attempt == 0:
            first_failures = failures
        if not failures:
            break
        if attempt == 1:
            fallback = {tier: "; ".join(errors) for tier, errors in failures.items()}
        else:
            payload["retry"] = {"rewrite_these_tiers": failures, "return_all_five_tiers": True}

    if fallback:
        templates = template_hints(record, validator)
        for tier, reason in fallback.items():
            text = templates[tier - 1]
            if errors := validator.check(tier, text):
                raise ValueError(f"invalid fallback tier {tier}: {errors}")
            tiers[tier - 1] = text
            LOG.warning("%s move %d tier %d (%s) used template: %s",
                        record["puzzle_id"], record["move_index"], tier, TIER_NAMES[tier - 1], reason)
    return {
        "puzzle_id": record["puzzle_id"],
        "move_index": record["move_index"],
        "tiers": tiers,
        "source": "template" if len(fallback) == 5 else "llm",
        "first_failures": first_failures,
        "fallback": fallback,
    }
