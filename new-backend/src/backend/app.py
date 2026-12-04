from functools import wraps
import os
import random
import string
import threading
import time
import uuid

import httpx
import jwt as pyjwt
from dotenv import load_dotenv
from flask import Flask, jsonify, redirect, render_template, request, g
from flask_cors import CORS
from postgrest import SyncPostgrestClient
from postgrest.constants import DEFAULT_POSTGREST_CLIENT_HEADERS
from supabase import Client, create_client

from backend.generate_hints import generate_move, load_examples, openrouter_client
from backend.hint_records import records_from_puzzle
from backend.records_api import get_records, records_bp

# ======================== SETUP ========================

load_dotenv()

# Load Supabase
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
# Optional. With the project's JWT secret set, access tokens are checked here instead of by a
# round trip to Supabase Auth on every request (Dashboard > Project Settings > JWT Keys).
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET")
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# One connection pool for every per-user database client, so requests reuse open connections
# instead of paying for a new TLS handshake each time. HTTP/1.1: the pool is shared across threads.
SUPABASE_HTTP = httpx.Client(timeout=30, follow_redirects=True)

app = Flask(__name__)
CORS(app)

# Facts records (Puzzles_Mini_Records). Backend code reads them with records_api.get_records();
# GET /puzzles/<id>/records is a debug-only view that 404s unless DEV_TOOLS=1.
app.register_blueprint(records_bp)
# ======================== AUTHORIZATION ========================

# Extract JWT from header
def get_bearer_token(request):
    auth_header = request.headers.get("Authorization")

    if not auth_header:
        return None

    parts = auth_header.split(" ")

    if len(parts) != 2 or parts[0] != "Bearer":
        return None

    return parts[1]

class UserSupabase:
    """Database access as one signed-in user (RLS applies), over the shared connection pool.

    Only the database part of a Supabase client: building a whole client per request also built
    auth, realtime and HTTP clients that were thrown away after one query."""

    def __init__(self, jwt: str):
        self.postgrest = SyncPostgrestClient(
            f"{SUPABASE_URL}/rest/v1",
            headers={**DEFAULT_POSTGREST_CLIENT_HEADERS, "apiKey": SUPABASE_KEY, "Authorization": f"Bearer {jwt}"},
            http_client=SUPABASE_HTTP,
        )

    def table(self, table_name: str):
        return self.postgrest.from_(table_name)

    from_ = table

    def rpc(self, fn: str, params=None, count=None, head: bool = False, get: bool = False):
        return self.postgrest.rpc(fn, params or {}, count, head, get)


def get_supabase_with_auth(jwt: str):
    return UserSupabase(jwt)


# A token Supabase Auth has accepted is trusted again for up to this long (never past its expiry),
# so a burst of requests from one screen costs one Auth round trip, not one each.
TOKEN_CACHE_SECONDS = 60
_verified_tokens: dict = {}
_verified_tokens_lock = threading.Lock()


def verify_token(token: str) -> str:
    """The user id for a valid access token. Raises if the token is invalid or expired."""
    return verify_token_details(token)[0]


def verify_token_details(token: str) -> tuple[str, bool]:
    """(user id, whether it is an anonymous guest) for a valid access token.

    "Continue without an account" signs in anonymously: a real Supabase user with no Users or Shop
    row, whose progress stays on their device. Raises if the token is invalid or expired."""
    now = time.time()
    cached = _verified_tokens.get(token)
    if cached and cached[1] > now:
        return cached[0], cached[2]

    try:
        header = pyjwt.get_unverified_header(token)
        claims = pyjwt.decode(token, options={"verify_signature": False})
    except pyjwt.PyJWTError:
        header, claims = {}, None  # Not a JWT: Supabase Auth gives the verdict.

    if claims is not None and header.get("alg") == "HS256" and SUPABASE_JWT_SECRET:
        verified = pyjwt.decode(token, SUPABASE_JWT_SECRET, algorithms=["HS256"], audience="authenticated")
        user_id, anonymous = verified["sub"], verified.get("is_anonymous") is True
    elif claims is not None and header.get("kid") and header.get("alg") != "HS256":
        # Asymmetric signing keys: checked locally against the project's cached public keys.
        verified = supabase.auth.get_claims(token)["claims"]
        user_id, anonymous = verified["sub"], verified.get("is_anonymous") is True
    else:
        user = supabase.auth.get_user(token).user
        user_id, anonymous = user.id, getattr(user, "is_anonymous", False) is True

    if not user_id:
        raise ValueError("Token has no user")
    expiry = claims.get("exp") if claims else None
    if isinstance(expiry, (int, float)):
        with _verified_tokens_lock:
            if len(_verified_tokens) > 1000:
                for key in [k for k, (_, until, _) in _verified_tokens.items() if until <= now]:
                    del _verified_tokens[key]
            _verified_tokens[token] = (user_id, min(expiry, now + TOKEN_CACHE_SECONDS), anonymous)
    return user_id, anonymous


# Decorator: verify JWT, attach user_id to g, return 401 if invalid/missing
def require_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = get_bearer_token(request)
        if not token:
            print("[auth] FAIL: no token in header")
            return jsonify({"error": "Missing authorization token"}), 401
        try:
            g.user_id, g.is_anonymous = verify_token_details(token)
        except Exception as e:
            print(f"[auth] FAIL: token present but verification failed — {e}")
            return jsonify({"error": "Invalid or expired token"}), 401
        return f(*args, **kwargs)
    return decorated


# Decorator, stacked BELOW @require_auth: 403 for guests (anonymous sign-ins). They can play
# puzzles and read hints and lessons, but saving progress, blitz, the shop, the leaderboard
# nickname and classes need an account. The app keeps a guest's progress on their device instead.
def require_account(action: str):
    def wrap(f):
        @wraps(f)
        def decorated(*args, **kwargs):
            if g.get("is_anonymous"):
                return jsonify({"error": f"Create an account to {action}."}), 403
            return f(*args, **kwargs)
        return decorated
    return wrap

# Decorator: 404 unless DEV_TOOLS=1. Read per-request so flipping .env only needs a restart,
# not a code change. Stack it ABOVE @require_auth so it runs first — with the flag off the route
# answers 404 without even looking at the token, so it is indistinguishable from one that does
# not exist. The handler still gets the authed, RLS-scoped client via get_supabase_with_auth().
def require_dev(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        if os.getenv("DEV_TOOLS") != "1":
            return jsonify({"error": "Not found"}), 404
        return f(*args, **kwargs)
    return decorated

# ======================== HELPER FUNCTIONS ========================

# -------- USER MANAGEMENT --------
def get_user_info(supabase):
    res = supabase.table("Users") \
        .select("name,leaderboard_name,email,username,rating,puzzles_completed,classroom,created_at") \
        .maybe_single() \
        .execute()
    return res.data

def update_user_info(supabase, token, update_info):
    user_id = g.user_id
    res = supabase.table("Users").update(update_info).eq("user_id", user_id).execute()
    return res.data

# -------- PUZZLES --------

PUZZLE_THEMES = frozenset({
    "fork", "pin", "promotion", "skewer", "backRankMate", "discoveredAttack",
    "trappedPiece", "capturingDefender", "smotheredMate", "zugzwang",
})


def get_random_puzzle_by_themes(supabase, themes):
    result = supabase.rpc("get_random_puzzle_by_themes", {"theme_filters": themes}).execute()
    return result.data[0] if result.data else None


# Get random puzzle
def get_random_puzzle(supabase):
    try:
        ids_res = supabase.table("Puzzles").select("PuzzleId").execute()
        ids = [p["PuzzleId"] for p in ids_res.data]
        chosen_id = random.choice(ids)

        puzzle_res = supabase.table("Puzzles").select("*").eq("PuzzleId", chosen_id).execute()
        return puzzle_res.data[0]
    
    except Exception as e:
        print(f"Error fetching random puzzle: {e}")
        return None

# Get puzzle by puzzle id.
# `client` defaults to the module-level anon client so existing callers keep working; pass the
# per-user client from get_supabase_with_auth() to stay inside RLS. maybe_single() returns None
# for an unknown id instead of raising, so a bad id can 404 rather than 500.
def get_puzzle_by_id(puzzle_id: str, client=None):
    client = client or supabase
    try:
        response = (
            client
            .table("Puzzles")
            .select("*")
            .eq("PuzzleId", puzzle_id)
            .maybe_single()
            .execute()
        )

        return response.data if response else None

    except Exception as e:
        print(f"Error fetching puzzle: {e}")
        return None

# Mark puzzle as completed
def record_puzzle_completion(puzzle_id: str, student_id: str, completed: bool, time: int, rating_gain: int, supabase):
    try:
        response = (
            supabase
            .table("Puzzle_Attempts")
            .insert({
                "puzzleid": puzzle_id,
                "studentid": student_id,
                "completed": completed,
                "time_elapsed": time,
                "rating_gain": rating_gain
            })
            .execute()
        )

        return response.data[0] if response.data else None

    except Exception as e:
        print(f"Error recording puzzle attempt: {e}")
        return None

def update_elo(rating_a, rating_b, score_a, k=32):
    """
    rating_a: player rating
    rating_b: opponent rating
    score_a: 1 (win), 0.5 (draw), 0 (loss)
    """
    expected_score = 1 / (1 + 10 ** ((rating_b - rating_a) / 400))
    new_rating_a = rating_a + k * (score_a - expected_score)
    return new_rating_a

# -------- THEME RATINGS --------
# One row per student in "Ratings", with an `overall` column plus one column per puzzle theme
# (fork, pin, skewer, ...). Theme names match the Lichess tags stored in Puzzles.Themes.
def get_theme_ratings(supabase, user_id):
    res = supabase.table("Ratings") \
        .select("*") \
        .eq("student_id", user_id) \
        .maybe_single() \
        .execute()
    return (res.data if res else None) or {}

def puzzle_theme_names(themes):
    """Puzzles.Themes may be a space-separated string or a list; return a list of names."""
    if not themes:
        return []
    if isinstance(themes, str):
        return themes.split()
    return [str(t) for t in themes]

def theme_column(row, theme):
    """The Ratings column for a theme, matching case-insensitively (backRankMate vs backrankmate)."""
    if theme in row:
        return theme
    lowered = theme.lower()
    return next((key for key in row if key.lower() == lowered), None)

def update_theme_ratings(supabase, user_id, themes, puzzle_rating, completed):
    """Apply the Elo update to every theme column this puzzle is tagged with."""
    try:
        row = get_theme_ratings(supabase, user_id)
        if not row:
            return {}

        updates = {}
        for theme in puzzle_theme_names(themes):
            column = theme_column(row, theme)
            if column is None or column in ("student_id", "name", "overall"):
                continue
            current = row.get(column)
            if not isinstance(current, (int, float)):
                current = 1000
            updates[column] = round(update_elo(current, puzzle_rating, int(completed)))

        if updates:
            supabase.table("Ratings").update(updates).eq("student_id", user_id).execute()
        return updates

    except Exception as e:
        print(f"Error updating theme ratings: {e}")
        return {}

def get_puzzle_attempt(puzzle_id: str, student_id: str, supabase):
    ...

def upsert_puzzle_completion(puzzle_id: str, student_id: str, completed: bool, supabase):
    ...

def get_student_progress(student_id: str, supabase):
    ...

# -------- TEACHER PROFILE --------

# Get teacher profile by uid
def get_teacher_profile(teacher_uid, supabase):

    res = supabase.table("Users") \
        .select("*") \
        .eq("id", teacher_uid) \
        .single() \
        .execute()

    return res.data

# Update teacher bio by uid
def update_teacher_profile(teacher_uid, bio, supabase):

    supabase.table("Users") \
        .update({"bio": bio}) \
        .eq("id", teacher_uid) \
        .execute()

    return True

# -------- CLASSROOM MANAGEMENT --------

# Generate a new classroom code
def generate_classroom_code(supabase):

    while True:

        code = ''.join(random.choices(string.ascii_uppercase + string.digits, k=6))

        exists = supabase.table("Classroom-DB") \
            .select("join_code") \
            .eq("join_code", code) \
            .execute()

        if len(exists.data) == 0:
            return code
        
# Create new classroom
def create_classroom(name, teacher_uid, supabase):

    code = generate_classroom_code()

    classroom = {
        "name": name,
        "teacher_uid": teacher_uid,
        "join_code": code
    }

    supabase.table("Classroom-DB").insert(classroom).execute()

    return classroom

# Get classrooms by teacher uid
def get_teacher_classrooms(teacher_uid, supabase):

    res = supabase.table("Classroom-DB") \
        .select("*") \
        .eq("teacher_uid", teacher_uid) \
        .execute()

    return res.data

# Get classroom by classroom id
def get_classroom(classroom_id, supabase):

    res = supabase.table("Classroom-DB") \
        .select("*") \
        .eq("classroom_id", classroom_id) \
        .single() \
        .execute()

    return res.data

# Delete classroom by classroom id
def delete_classroom(classroom_id, supabase):

    supabase.table("Classroom-DB") \
        .delete() \
        .eq("classroom_id", classroom_id) \
        .execute()

    return True

# -------- STUDENT CLASSROOM MEMBERSHIP --------

class MembershipError(Exception):
    def __init__(self, message, status):
        super().__init__(message)
        self.status = status


def get_membership_profile(student_uid, supabase):
    response = supabase.table("Users").select("classroom") \
        .eq("user_id", student_uid).maybe_single().execute()
    if response is None or response.data is None:
        raise MembershipError("Your student profile could not be found.", 404)
    return response.data


def get_student_classroom(student_uid, supabase):
    classroom_id = get_membership_profile(student_uid, supabase)["classroom"]
    if classroom_id is None:
        return None
    response = supabase.table("Classroom-DB").select("classroom_id,name") \
        .eq("classroom_id", classroom_id).maybe_single().execute()
    if response is None or response.data is None:
        raise MembershipError("Your classroom could not be loaded. Please try again.", 404)
    return response.data


def join_classroom(student_uid, join_code, supabase):
    profile = get_membership_profile(student_uid, supabase)
    classroom = supabase.table("Classroom-DB").select("classroom_id,name,is_active") \
        .eq("join_code", join_code).maybe_single().execute()
    if classroom is None or classroom.data is None or classroom.data.get("is_active") is False:
        raise MembershipError("No active classroom matches that join code.", 404)
    classroom_id = classroom.data["classroom_id"]
    if profile["classroom"] not in (None, classroom_id):
        raise MembershipError("Unenroll from your current classroom before joining another.", 409)
    if profile["classroom"] is None:
        updated = supabase.table("Users").update({"classroom": classroom_id}) \
            .eq("user_id", student_uid).is_("classroom", "null").execute()
        # Do not overwrite a membership changed by another request/device.
        if not updated.data and get_membership_profile(student_uid, supabase)["classroom"] != classroom_id:
            raise MembershipError("Your enrollment changed. Refresh and try again.", 409)
    return {"classroom_id": classroom_id, "name": classroom.data["name"]}


def leave_classroom(student_uid, supabase):
    classroom_id = get_membership_profile(student_uid, supabase)["classroom"]
    if classroom_id is not None:
        updated = supabase.table("Users").update({"classroom": None}) \
            .eq("user_id", student_uid).eq("classroom", classroom_id).execute()
        if not updated.data and get_membership_profile(student_uid, supabase)["classroom"] is not None:
            raise MembershipError("Your enrollment changed. Refresh and try again.", 409)

# Student roster
def get_students_in_classroom(classroom_id,supabase):

    res = supabase.table("Users") \
        .select("user_id,name,username,email") \
        .eq("classroom", classroom_id) \
        .execute()

    return res.data

# -------- LEADERBOARD (RANKINGS) --------
def get_rankings_by_overall(supabase):
    ratings_res = supabase.table("Ratings") \
        .select("student_id,name,overall") \
        .order("overall", desc=False) \
        .execute()

    rating_rows = ratings_res.data or []

    return [
        {
            "student_id": row.get("student_id"),
            "name": row.get("name") or "Unknown Student",
            "username": "",
            "overall": row.get("overall"),
            "rating": row.get("overall"),
            "puzzles_completed": 0,
        }
        for row in rating_rows
    ]


def get_rankings_by_elo(supabase):
    return get_rankings_by_overall(supabase)


def get_rankings_by_puzzles_complete(supabase):
    return get_rankings_by_overall(supabase)

# -------- SHOP MANAGEMENT --------
def get_shop_data(supabase):
    res = supabase.table('Shop').select('*').maybe_single().execute()
    return res.data if res else None

def get_shop_prices(supabase):
    res = supabase.table('Shop-Items').select('*').execute()
    return res.data

def get_item_price(supabase, item):
    res = supabase.table('Shop-Items').select('*').eq("item_name", item).maybe_single().execute()
    return res.data if res else None

def update_currency(supabase, token, currency_gain):
    data = get_shop_data(supabase)
    if data is None:
        return False
    curr = data["currency"]
    user_id = g.user_id
    if curr + currency_gain >= 0:
        supabase.table('Shop').update({"currency": curr + currency_gain}).eq("student_id", user_id).execute()
        return True
    else:
        return False

def set_currency(supabase, token, value):
    """Absolute set, clamped at 0. Dev tooling only."""
    data = get_shop_data(supabase)
    if data is None:
        return None
    value = max(0, int(value))
    user_id = g.user_id
    supabase.table('Shop').update({"currency": value}).eq("student_id", user_id).execute()
    return value

def set_all_items(supabase, token, unlocked: bool):
    """Set every purchasable item column to `unlocked` in one update. Dev tooling only.
    Goes direct rather than looping unlock_item(), which refuses already-unlocked rows."""
    shop = get_shop_data(supabase)
    if shop is None:
        return None
    items = [row["item_name"] for row in (get_shop_prices(supabase) or [])]
    # Only touch columns the Shop row actually has, so a stale Shop-Items row can't 400 the update.
    items = [item for item in items if item in shop]
    if not items:
        return []
    user_id = g.user_id
    supabase.table('Shop').update({item: unlocked for item in items}).eq("student_id", user_id).execute()
    return items

def ensure_shop_row(supabase, token):
    """Return the caller's Shop row, creating an empty one if it is missing.

    Sign-up creates this row now, but accounts made before that fix have none, which made every
    shop read 404. Dev tooling only — the normal shop routes still surface the 404 rather than
    papering over it."""
    shop = get_shop_data(supabase)
    if shop is not None:
        return shop
    user_id = g.user_id
    supabase.table('Shop').insert({"student_id": user_id, "currency": 0}).execute()
    return get_shop_data(supabase)

def unlock_item(supabase, token, item):
    data = get_shop_data(supabase)
    if data is None or data.get(item):
        return False
    user_id = g.user_id
    supabase.table('Shop').update({item: True}).eq("student_id", user_id).execute()
    return True

# ======================== FLASK ROUTES ========================

# Reachability check for the app: no auth and no database, so it answers fast even when
# Supabase is slow. The app tells "no internet" apart from "our server is down" with it.
@app.route("/health", methods=["GET"])
def health():
    return jsonify({"ok": True}), 200


# -------- USER MANAGEMENT --------
# Get user information
@app.route("/users/me", methods=["GET"])
@require_auth
def get_user():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    response = get_user_info(supabase)
    
    if response is None:
        return jsonify({"error": "User not found"}), 404

    return jsonify(response), 200    

@app.route("/users/me/leaderboard-name", methods=["PATCH"])
@require_auth
@require_account("appear on the leaderboard")
def set_leaderboard_name():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or "leaderboard_name" not in data:
        return jsonify({"error": "Provide a leaderboard nickname, or null to use your account name."}), 400
    nickname = data["leaderboard_name"]
    if nickname is not None:
        if not isinstance(nickname, str) or any(
            ord(c) < 32 or 127 <= ord(c) <= 159 or c in "\u2028\u2029" for c in nickname
        ):
            return jsonify({"error": "Use a single line without control characters."}), 400
        nickname = nickname.strip()
        if not 3 <= len(nickname) <= 24:
            return jsonify({"error": "Use 3–24 characters for your leaderboard nickname."}), 400
        # Rankings filters this legacy placeholder out of the list.
        if nickname.lower() == "unknown student":
            return jsonify({"error": "Please choose a different leaderboard nickname."}), 400

    try:
        client = get_supabase_with_auth(get_bearer_token(request))
        result = client.table("Users").update({"leaderboard_name": nickname}).eq("user_id", g.user_id).execute()
        if not result.data:
            return jsonify({"error": "Your profile could not be found."}), 404
        return jsonify({"leaderboard_name": result.data[0]["leaderboard_name"]}), 200
    except Exception:
        app.logger.exception("Leaderboard nickname update failed")
        return jsonify({"error": "Could not save your leaderboard nickname. Please try again."}), 500


# Get the user's per-theme puzzle ratings (one row from "Ratings"; {} if they have none yet)
@app.route("/ratings/me", methods=["GET"])
@require_auth
def get_my_ratings():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    try:
        return jsonify(get_theme_ratings(supabase, g.user_id)), 200
    except Exception as e:
        print(f"Error fetching ratings: {e}")
        return jsonify({"error": "Failed to fetch ratings"}), 500

# -------- PUZZLES --------

# Get random puzzle
@app.route("/puzzles/random/", methods=["GET"])
@require_auth
def random_puzzle_route():
    # Repeated parameters mean OR: ?theme=fork&theme=pin matches either tag.
    themes = list(dict.fromkeys(value.strip() for value in request.args.getlist("theme")))
    if any(theme not in PUZZLE_THEMES for theme in themes):
        return jsonify({"error": "Choose a valid puzzle theme."}), 400

    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    try:
        puzzle = get_random_puzzle_by_themes(supabase, themes) if themes else get_random_puzzle(supabase)
    except Exception:
        app.logger.exception("Random puzzle lookup failed")
        return jsonify({"error": "Could not load a puzzle. Please try again."}), 500

    if not puzzle:
        return jsonify({"error": "No puzzles found for this theme." if themes else "No puzzles found"}), 404

    return jsonify({
        "puzzleid": puzzle["PuzzleId"],
        "fen": puzzle["FEN"],
        "moves": puzzle["Moves"],
        "rating": puzzle["Rating"],
        "themes": puzzle["Themes"]
    }), 200

@app.route("/puzzles/random-set/", methods=["GET"])
@require_auth
def random_puzzle_set_route():
    # Repeated theme parameters are the player's unlocked themes; the set mixes all of them.
    themes = list(dict.fromkeys(request.args.getlist("theme")))
    excluded_ids = request.args.getlist("exclude")
    if not themes or any(theme not in PUZZLE_THEMES for theme in themes):
        return jsonify({"error": "Choose a valid puzzle theme."}), 400
    if len(excluded_ids) > 9 or any(not value or len(value) > 100 for value in excluded_ids):
        return jsonify({"error": "Invalid previous puzzle set."}), 400

    client = get_supabase_with_auth(get_bearer_token(request))
    # Draw near the player's overall rating; SQL widens the window if too few puzzles are close.
    try:
        rating = (get_user_info(client) or {}).get("rating")
    except Exception:
        app.logger.exception("Rating lookup failed; drawing the puzzle set without it")
        rating = None
    target_rating = round(rating) if isinstance(rating, (int, float)) and not isinstance(rating, bool) else None
    try:
        puzzles = client.rpc("get_random_puzzle_set_by_themes", {
            "theme_filters": themes, "excluded_ids": excluded_ids, "target_rating": target_rating,
        }).execute().data or []
    except Exception:
        app.logger.exception("Puzzle set lookup failed")
        return jsonify({"error": "Could not load the puzzles. Please try again."}), 500

    if len(puzzles) != 9:
        return jsonify({"error": "Not enough puzzles available for this theme."}), 404
    return jsonify([{
        "puzzleid": puzzle["PuzzleId"], "fen": puzzle["FEN"], "moves": puzzle["Moves"],
        "rating": puzzle["Rating"], "themes": puzzle["Themes"],
    } for puzzle in puzzles]), 200


# Get puzzle by puzzle id
@app.route("/puzzles/<puzzle_id>/", methods=["GET"])
@require_auth
def get_puzzle_route(puzzle_id):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    puzzle = get_puzzle_by_id(puzzle_id, supabase)

    if not puzzle:
        return jsonify({"error": "Puzzle not found"}), 404

    # Same lowercase shape as /puzzles/random/ — the app reads these keys.
    return jsonify({
        "puzzleid": puzzle["PuzzleId"],
        "fen": puzzle["FEN"],
        "moves": puzzle["Moves"],
        "rating": puzzle["Rating"],
        "themes": puzzle["Themes"]
    }), 200
    
# Mark puzzle as completed
@app.route("/puzzles/completed", methods=["POST"])
@require_auth
@require_account("save your progress")
def completed_puzzle_route():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    data = request.get_json()

    puzzle_id = data.get("puzzleid")
    student_id = data.get("studentid")
    completed = data.get("completed")
    time_elapsed = data.get("time_elapsed")

    # Basic validation, before any database work
    if not puzzle_id or not student_id or not isinstance(completed, bool):
        return jsonify({"error": "Missing or invalid parameters"}), 400

    info = get_user_info(supabase)
    student_rating = info["rating"]
    puzzles_completed = info["puzzles_completed"]
    puzzle = get_puzzle_by_id(puzzle_id)
    puzzle_rating = puzzle["Rating"]
    new_rating = round(update_elo(student_rating, puzzle_rating, int(completed)))
    rating_gain = new_rating - student_rating

    result = record_puzzle_completion(puzzle_id, student_id, completed, time_elapsed, rating_gain, supabase)

    update_user_info(supabase, token, update_info={ "rating": new_rating, "puzzles_completed": puzzles_completed + 1 })

    # No blitz per puzzle: blitz comes from claiming a finished Rated board (/puzzles/board-reward).
    theme_updates = update_theme_ratings(supabase, g.user_id, puzzle.get("Themes"), puzzle_rating, completed)

    if not result:
        return jsonify({"error": "Failed to record attempt"}), 500

    return jsonify({
        "message": "Puzzle attempt recorded",
        "data": result,
        # The player's numbers after this attempt, so the app can show them without reloading.
        "rating": new_rating,
        "puzzles_completed": puzzles_completed + 1,
        "theme_ratings": theme_updates
    }), 201

# Blitz for finishing all nine puzzles on a Rated board. The app tracks the board, so this trusts it.
BOARD_REWARD = 1000

@app.route("/puzzles/board-reward", methods=["POST"])
@require_auth
@require_account("earn blitz")
def board_reward_route():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    if not update_currency(supabase, token, BOARD_REWARD):
        return jsonify({"error": "Could not add the reward. Please try again."}), 500
    shop = get_shop_data(supabase) or {}
    return jsonify({"currency": shop.get("currency")}), 201

# -------- LESSONS (CONTENT SUBTEAM) --------
lessons = [
    {
        'id': 1,
        'slug': 'fork',
        'puzzleTheme': 'fork',
        'name': 'Fork',
        'desc': 'When one move hits two pieces at once.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 2,
        'slug': 'pin',
        'puzzleTheme': 'pin',
        'name': 'Pin',
        'desc': 'When a piece cannot move without losing more.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 3,
        'slug': 'promotion',
        'puzzleTheme': 'promotion',
        'name': 'Promotion',
        'desc': 'When a pawn reaches the end and becomes powerful.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 4,
        'slug': 'skewer',
        'puzzleTheme': 'skewer',
        'name': 'Skewer',
        'desc': 'When you are stuck defending another piece.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 5,
        'slug': 'back_rank_mate',
        'puzzleTheme': 'backRankMate',
        'name': 'Back Rank Mate',
        'desc': 'When the king is trapped behind a wall.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 6,
        'slug': 'discovered_attack',
        'puzzleTheme': 'discoveredAttack',
        'name': 'Discovered Attack',
        'desc': 'When stepping aside reveals a hidden attack.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 7,
        'slug': 'trapped_piece',
        'puzzleTheme': 'trappedPiece',
        'name': 'Trapped Piece',
        'desc': 'When a piece has nowhere safe to run.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 8,
        'slug': 'removing_defender',
        'puzzleTheme': 'capturingDefender',
        'name': 'Removing the Defender',
        'desc': 'When you take away the piece keeping another safe.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 9,
        'slug': 'smothered_mate',
        'puzzleTheme': 'smotheredMate',
        'name': 'Smothered Mate',
        'desc': 'When the king is crushed by his own pieces.',
        'content': '',
        'icon': 'default'
    },
    {
        'id': 10,
        'slug': 'zugzwang',
        'puzzleTheme': 'zugzwang',
        'name': 'Zugzwang',
        'desc': 'When every choice ends badly.',
        'content': '',
        'icon': 'default'
    },
]

def _find_lesson(lesson_key):
    """Match a lesson by slug or display name."""
    key = (lesson_key or '').strip()
    return next(
        (
            l for l in lessons
            if l.get('slug') == key or l.get('name') == key
        ),
        None,
    )

# Get all lessons
@app.route('/lessons', methods=['GET'])
def get_lessons():
    return jsonify(lessons)

# Get a specific lesson by slug or name
@app.route('/lessons/<string:lesson_name>', methods=['GET'])
def get_lesson(lesson_name):
    lesson = _find_lesson(lesson_name)
    if lesson:
        return jsonify(lesson)
    return jsonify({'error': 'Lesson not found'}), 404

# Create a new lesson
@app.route('/lessons', methods=['POST'])
def create_lesson():
    data = request.get_json() or {}
    new_lesson = {
        'id': lessons[-1]['id'] + 1 if lessons else 1,
        'slug': data.get('slug'),
        'puzzleTheme': data.get('puzzleTheme'),
        'name': data.get('name'),
        'desc': data.get('desc'),
        'content': data.get('content'),
        'icon': data.get('icon')
    }
    lessons.append(new_lesson)
    return jsonify(new_lesson), 201

# Update a lesson
@app.route('/lessons/<string:lesson_name>', methods=['PUT'])
def update_lesson(lesson_name):
    data = request.get_json() or {}
    lesson = _find_lesson(lesson_name)
    if lesson:
        lesson['name'] = data.get('name', lesson['name'])
        lesson['desc'] = data.get('desc', lesson['desc'])
        lesson['content'] = data.get('content', lesson['content'])
        lesson['icon'] = data.get('icon', lesson['icon'])
        if 'slug' in data:
            lesson['slug'] = data.get('slug')
        if 'puzzleTheme' in data:
            lesson['puzzleTheme'] = data.get('puzzleTheme')
        return jsonify(lesson)
    return jsonify({'error': 'Lesson not found'}), 404

# Delete a lesson
@app.route('/lessons/<string:lesson_name>', methods=['DELETE'])
def delete_lesson(lesson_name):
    global lessons
    lessons = [l for l in lessons if l.get('name') != lesson_name and l.get('slug') != lesson_name]
    return jsonify({'message': 'Lesson deleted'}), 200

# -------- HINTS (LLM SUBTEAM) --------

# Handle hints
@app.route("/puzzles/<puzzle_id>/hints/<int:move_number>", methods=["GET"])
def gethint(puzzle_id, move_number):
    # Existing clients send the ply number, including the opponent's setup move.
    if move_number < 2 or move_number % 2:
        return jsonify({"error": "Invalid move number"}), 400

    try:
        records = get_records(puzzle_id) if os.getenv("SUPABASE_SERVICE_KEY") else []
        if not records:
            puzzle = get_puzzle_by_id(puzzle_id)
            if not puzzle:
                return jsonify({"error": "Puzzle not found"}), 404
            records = records_from_puzzle(puzzle_id, puzzle, [])

        move_index = move_number // 2
        if move_index > len(records):
            return jsonify({"error": "Invalid move number"}), 400

        result = generate_move(records[move_index - 1], load_examples(), openrouter_client())
        tiers = result["tiers"]
        return jsonify({"hint": tiers[1], "tiers": tiers, "source": result["source"]})
    except Exception:
        app.logger.exception("Could not generate a hint for puzzle %s, ply %d", puzzle_id, move_number)
        return jsonify({"error": "Something went wrong"}), 500


# -------- TEACHER PROFILE --------

# Return teacher profile
@app.route("/teachers/<teacher_uid>", methods=["GET"])
@require_auth
def route_get_teacher_profile(teacher_uid):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    teacher = get_teacher_profile(teacher_uid, supabase)

    return jsonify(teacher)

# Update teacher bio
@app.route("/teachers/<teacher_uid>", methods=["PATCH"])
@require_auth
def route_update_teacher_profile(teacher_uid):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    data = request.json

    bio = data["bio"]

    update_teacher_profile(teacher_uid, bio, supabase)

    return jsonify({"status": "updated"})

# -------- CLASSROOM MANAGEMENT --------

# Create a classroom
@app.route("/classrooms", methods=["POST"])
@require_auth
def route_create_classroom():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    data = request.json

    name = data["name"]
    teacher_uid = data["teacher_uid"]

    classroom = create_classroom(name, teacher_uid, supabase)

    return jsonify(classroom)

# Get all classrooms owned by a teacher
@app.route("/classrooms/<teacher_uid>", methods=["GET"])
@require_auth
def route_get_classrooms(teacher_uid):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    classrooms = get_teacher_classrooms(teacher_uid, supabase)

    return jsonify(classrooms)

# Get a single classroom's info
@app.route("/classrooms/<classroom_id>", methods=["GET"])
@require_auth
def route_get_classroom(classroom_id):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    classroom = get_classroom(classroom_id, supabase)

    return jsonify(classroom)

# Delete a classroom
@app.route("/classrooms/<classroom_id>", methods=["DELETE"])
@require_auth
def route_delete_classroom(classroom_id):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    delete_classroom(classroom_id, supabase)

    return jsonify({"status": "deleted"})

# -------- STUDENT CLASSROOM MEMBERSHIP --------

@app.route("/classrooms/me", methods=["GET", "DELETE"])
@require_auth
def route_my_classroom():
    client = get_supabase_with_auth(get_bearer_token(request))
    try:
        if request.method == "DELETE":
            leave_classroom(g.user_id, client)
            return jsonify({"classroom": None})
        return jsonify({"classroom": get_student_classroom(g.user_id, client)})
    except MembershipError as error:
        return jsonify({"error": str(error)}), error.status
    except Exception:
        app.logger.exception("Classroom membership request failed")
        return jsonify({"error": "Could not load or update your enrollment. Please try again."}), 500


# Join a classroom
@app.route("/classrooms/join", methods=["POST"])
@require_auth
@require_account("join a class")
def route_join_classroom():
    data = request.get_json(silent=True)
    join_code = data.get("join_code") if isinstance(data, dict) else None
    if not isinstance(join_code, str):
        return jsonify({"error": "Enter a six-character classroom code."}), 400
    join_code = join_code.strip().upper()
    if len(join_code) != 6 or any(c not in string.ascii_uppercase + string.digits for c in join_code):
        return jsonify({"error": "Enter a six-character classroom code."}), 400

    client = get_supabase_with_auth(get_bearer_token(request))
    try:
        # Membership always belongs to the verified user, never a caller-supplied ID.
        classroom = join_classroom(g.user_id, join_code, client)
        return jsonify({"classroom_id": classroom["classroom_id"], "classroom": classroom})
    except MembershipError as error:
        return jsonify({"error": str(error)}), error.status
    except Exception:
        app.logger.exception("Classroom enrollment failed")
        return jsonify({"error": "Could not enroll in this classroom. Please try again."}), 500

# Get students in a classroom
@app.route("/classrooms/<classroom_id>/students", methods=["GET"])
@require_auth
def route_get_students(classroom_id):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    students = get_students_in_classroom(classroom_id, supabase)

    return jsonify(students)

# -------- LEADERBOARD MANAGEMENT --------
# Get students in a classroom
@app.route("/leaderboards/<classroom_id>/<sorting_method>", methods=["GET"])
@require_auth
def route_get_students_with_ordering(classroom_id, sorting_method:str):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    if sorting_method:
        if sorting_method.lower() == "elo":
            students = get_rankings_by_elo(supabase)
        elif sorting_method.lower() == "puzzles_completed":
            students = get_rankings_by_puzzles_complete(supabase)
        else:
            students = get_rankings_by_elo(supabase)
    else:
        students = get_rankings_by_elo(supabase)
   
    return jsonify(students)

# -------- SHOP MANAGEMENT --------
@app.route("/shop/me", methods=["GET"])
@require_auth
@require_account("use the shop")
def get_shop_data_route():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    data = get_shop_data(supabase)
    if data is None:
        return jsonify({"error": "Shop not found"}), 404
    return jsonify(data), 200

@app.route("/shop/prices", methods=["GET"])
@require_auth
def get_prices():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    data = get_shop_prices(supabase)

    items_to_dict = {
        item["item_name"]: item["currency_cost"]
        for item in data
    }

    return jsonify(items_to_dict), 200

@app.route("/shop/<item>", methods=["PUT"])
@require_auth
@require_account("use the shop")
def buy_item(item):
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)

    data = get_item_price(supabase, item)
    if data is None:
        return jsonify({"error": "Item not found"}), 404
    
    price = data["currency_cost"]

    if price is None:
        return jsonify({"error": "Item not found"}), 404

    shop = get_shop_data(supabase)
    if shop is None:
        return jsonify({"error": "Shop not found"}), 404

    if shop.get(item):
        return jsonify({"error": "Item already unlocked"}), 400

    if not update_currency(supabase, token, -1 * price):
        return jsonify({"error": "Not enough currency"}), 400
    
    if not unlock_item(supabase, token, item):
        return jsonify({"error": "Item already unlocked"}), 400

    return jsonify({"message": "Success!"}), 200

# ======================== DEV TOOLS ========================
# All gated by DEV_TOOLS=1 (see require_dev) — they 404 when it is off. The consumer is the dev
# console served at /dev below.

# With the console enabled, the bare origin goes to it. The API has no root route otherwise, so
# landing on http://127.0.0.1:5000 after a restart used to dead-end on a 404 instead of coming
# back to the console.
@app.route("/")
@require_dev
def dev_root():
    return redirect("/dev", code=302)

# Both rules are needed: strict_slashes only auto-redirects when the rule itself ends in a slash,
# so a lone "/dev" would 404 on "/dev/".
@app.route("/dev")
@app.route("/dev/")
@require_dev
def dev_console():
    """The dev console, a single self-contained page.

    Deliberately NOT @require_auth: a browser navigation cannot send an Authorization header, so
    requiring one here would make the page unreachable. The page signs in with Supabase itself and
    attaches the token to the XHRs that follow, which do go through @require_auth.

    The anon key is injected here rather than served from a /config endpoint so it is only ever
    emitted behind require_dev. It is the same key the mobile bundle already ships
    (frontend-expo/app.config.js), and RLS is what scopes every write to the signed-in user.
    """
    return render_template(
        "dev.html",
        supabase_url=SUPABASE_URL,
        supabase_key=SUPABASE_KEY,
    )


@app.route("/dev/currency", methods=["POST"])
@require_dev
@require_auth
def dev_set_currency():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    data = request.get_json(silent=True) or {}

    if ensure_shop_row(supabase, token) is None:
        return jsonify({"error": "Could not read or create a Shop row for this user"}), 500

    if "set" in data:
        try:
            value = set_currency(supabase, token, data["set"])
        except (TypeError, ValueError):
            return jsonify({"error": "'set' must be a number"}), 400
        return jsonify({"currency": value}), 200

    if "add" in data:
        try:
            delta = int(data["add"])
        except (TypeError, ValueError):
            return jsonify({"error": "'add' must be a number"}), 400
        if not update_currency(supabase, token, delta):
            return jsonify({"error": "Would leave currency below zero"}), 400
        return jsonify({"currency": get_shop_data(supabase)["currency"]}), 200

    return jsonify({"error": "Body must contain 'set' or 'add'"}), 400

@app.route("/dev/items", methods=["PUT"])
@require_dev
@require_auth
def dev_set_items():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)
    data = request.get_json(silent=True) or {}

    unlocked = data.get("unlocked")
    if not isinstance(unlocked, bool):
        return jsonify({"error": "Body must contain 'unlocked' as true or false"}), 400

    if ensure_shop_row(supabase, token) is None:
        return jsonify({"error": "Could not read or create a Shop row for this user"}), 500

    items = set_all_items(supabase, token, unlocked)

    return jsonify({"unlocked": unlocked, "items": items}), 200

# ======================== RUN FLASK ========================

def main():
    # 0.0.0.0 so a phone on the same Wi-Fi can reach this machine. 127.0.0.1 is loopback only.
    # Default off 5000: macOS AirPlay Receiver already listens on *:5000 and answers with AirTunes.
    app.run(
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", 5050)),
        debug=True,
    )

if __name__ == "__main__":
    main()

