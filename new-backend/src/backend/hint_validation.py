"""Deterministic checks for spoilers and facts grounded in a move record."""

from __future__ import annotations

import re

import chess

TIER_NAMES = ("Reflection", "Concept", "Piece", "Move", "Explanation")
PIECE = re.compile(r"\b(pawn|knight|bishop|rook|queen|king)s?\b", re.I)
SQUARE = re.compile(r"(?<![a-z])([a-h][1-8])(?![0-9])", re.I)
SPOKEN_SQUARE = re.compile(r"\b([a-h])[ -](one|two|three|four|five|six|seven|eight)\b", re.I)
RANKS = "one two three four five six seven eight".split()
NOTATION = re.compile(
    r"(?<!\w)(?:[a-h][1-8][a-h][1-8][qrbn]?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]"
    r"|(?:[a-h]x)?[a-h][1-8](?:=?[QRBN])?|[O0]-[O0](?:-[O0])?)[+#]?(?!\w)"
)
CAPTURE_INSTRUCTION = re.compile(
    r"\b(?:take|captur(?:e|ing)|grab|win|pick off)\s+(?:back\s+)?(?:out\s+)?"
    r"(?:(?:the|that|their|enemy|opposing|white|black|your|a|free|loose)\s+)*"
    r"(pawn|knight|bishop|rook|queen|king)\b",
    re.I,
)
PIECE_ACTION = re.compile(
    r"\b(?:move|push|advance|slide|send|walk|go|step)\b[^.!?]{0,45}"
    r"\b(?:one|two|1|2|another|a)\s+(?:more\s+)?(?:square|step)s?\b"
    r"|\b(?:castle(?:s|d)?|castling)\b"
    r"|\b(?:promote|turn|change|become)\b[^.!?]{0,45}\b(?:into\s+|to\s+|a\s+)"
    r"(?:queen|rook|bishop|knight)\b",
    re.I,
)


# Tier 1 lines that point at nothing. "Your last move" is also wrong: the player hasn't moved yet.
VAGUE = re.compile(
    r"\blook(?:ing)? again\b|\bnew plan\b|\bwhat changes\b"
    r"|\byour (?:last |current |next )?(?:move|position|pieces)\b|\bthe position\b",
    re.I,
)


def move_key(notation: str) -> str:
    return notation.replace("0", "O").rstrip("+#")


class HintValidator:
    def __init__(self, record: dict):
        self.record = record
        self.board = chess.Board(record["fen"])
        self.move = self.board.parse_san(record["move_san"])
        self.piece = record["moving_piece"]
        self.captured = record["captured_piece"]
        self.squares = {record["from"], record["to"]}
        self.pieces = {"white": set(), "black": set()}
        self.notation = set()
        self._read_solution()

    def _read_solution(self):
        board = self.board.copy()
        for san in self.record["solution_line"]:
            move = board.parse_san(san)
            color = chess.COLOR_NAMES[board.turn]
            enemy = chess.COLOR_NAMES[not board.turn]
            self.notation.update((move_key(san), move.uci()))
            self.squares.update(chess.square_name(s) for s in (move.from_square, move.to_square))
            self.pieces[color].add(board.piece_at(move.from_square).piece_type)
            if board.is_en_passant(move):
                self.pieces[enemy].add(chess.PAWN)
            elif board.is_capture(move):
                self.pieces[enemy].add(board.piece_at(move.to_square).piece_type)
            if move.promotion:
                self.pieces[color].add(move.promotion)
            if board.is_castling(move):
                self.pieces[color].add(chess.ROOK)
            if board.gives_check(move):
                self.pieces[enemy].add(chess.KING)
            board.push(move)

    def _piece_side(self, text: str, match: re.Match) -> str | None:
        # A color or ownership phrase must qualify this actual mention.
        prefix = text[:match.start()]
        qualifier = re.search(
            r"\b(your|their|enemy|opposing|opponent(?:['’]s)?|white(?:['’]s)?|black(?:['’]s)?)"
            r"\s+(?:(?:own|loose|trapped|pinned|advanced|[a-h]-)\s*)?$",
            prefix, re.I,
        )
        if not qualifier:
            return None
        side = qualifier[1].lower().split("'")[0].split("’")[0]
        player = self.record["player_color"]
        if side == "your":
            return player
        if side in ("white", "black"):
            return side
        return "black" if player == "white" else "white"

    def check(self, tier: int, hint: object) -> list[str]:
        if not isinstance(hint, str) or not hint.strip():
            return ["missing or empty hint"]

        errors = []
        tokens = [m[0] for m in NOTATION.finditer(hint)]
        squares = {m[1].lower() for m in SQUARE.finditer(hint)}
        squares.update(f"{m[1].lower()}{RANKS.index(m[2].lower()) + 1}"
                       for m in SPOKEN_SQUARE.finditer(hint) if m[1].lower() != "a" or "-" in m[0])
        # Also recognize squares joined to SAN or packed into UCI.
        for token in tokens:
            squares.update(re.findall(r"[a-h][1-8]", token))
        move_given = any(
            move_key(token) in (move_key(self.record["move_san"]), self.move.uci())
            for token in tokens
        )
        if tier == 1 and VAGUE.search(hint):
            errors.append("vague reflection")
        if tier <= 3 and squares:
            errors.append("square revealed")
        if tier <= 3 and (
            move_given
            or PIECE_ACTION.search(hint)
            or (tier == 3 and any(m[1].lower() == self.captured
                                  for m in CAPTURE_INSTRUCTION.finditer(hint)))
        ):
            errors.append("move revealed")
        if tier == 4 and not move_given:
            errors.append("solution move missing")
        if tier == 4 and any(move_key(token) not in (move_key(self.record["move_san"]), self.move.uci())
                             and not re.fullmatch(r"[a-h][1-8]", token) for token in tokens):
            errors.append("additional move given")
        if unknown := squares - self.squares:
            errors.append("squares absent from solution: " + ", ".join(sorted(unknown)))
        for token in tokens:
            if move_key(token) not in self.notation and not re.fullmatch(r"[a-h][1-8]", token):
                errors.append(f"move absent from solution: {token}")
            if move_key(token) == move_key(self.record["move_san"]):
                if token.endswith("#") and not self.record["is_checkmate"]:
                    errors.append("incorrect mate notation")
                elif token.endswith("+") and not self.record["is_check"]:
                    errors.append("incorrect check notation")

        names = []
        for match in PIECE.finditer(hint):
            name = match[1].lower()
            side = self._piece_side(hint, match)
            names.append((name, side))
            piece_type = chess.PIECE_NAMES.index(name)
            allowed = self.pieces[side] if side else self.pieces["white"] | self.pieces["black"]
            if piece_type not in allowed:
                errors.append(f"piece absent from solution: {side or 'either side'} {name}")
        player = self.record["player_color"]
        if tier <= 2 and any(name == self.piece and side in (None, player) for name, side in names):
            errors.append("moving piece revealed")
        if tier <= 2 and re.search(r"\ba (?:pawn|knight|bishop|rook|queen|king) move\b", hint, re.I):
            errors.append("suggested a move with a named piece")
        if tier == 3 and not any(name == self.piece and side in (None, player) for name, side in names):
            errors.append("moving piece missing")
        return list(dict.fromkeys(errors))
