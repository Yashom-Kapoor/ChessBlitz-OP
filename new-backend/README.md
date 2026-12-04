# ChessBlitz API

Flask API backing the ChessBlitz mobile app. Auth and data live in Supabase; AI hints come from
OpenRouter.

See the [root README](../README.md) for the overall architecture.

## Setup

Requires Python 3.12 and [`uv`](https://github.com/astral-sh/uv).

```bash
uv sync
cp .env.example .env    # then fill in the real values
uv run backend
```

If you already have `.env`, set `PORT=5050` there and restart the backend. Pulling repository
changes does not update an existing local `.env`.

Serves on `http://127.0.0.1:5050`, matching the app's local API port. Verify with:

```bash
curl -i http://127.0.0.1:5050/shop/prices
```

A `401` is the correct response — the server is running and refusing an unauthenticated request.
A connection error means it isn't up. (`Server: AirTunes` means macOS AirPlay has taken port 5000.)

## Environment

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_KEY` | The **anon** key — not the service-role key |
| `SUPABASE_SERVICE_KEY` | The server-only service-role key used for stored facts records and saving generated hints |
| `OPEN_ROUTER_KEY` | OpenRouter key, for AI hint generation |
| `PORT` | Optional, defaults to `5050`; use `5050` to match the app |
| `DEV_TOOLS` | Optional. `1` enables the dev console at `/dev` and its endpoints; anything else makes them 404 |
| `HINT_ENGINES` | Optional, default `2`. Stockfish processes (and background hint jobs) at once |
| `HINT_WAIT_SECONDS` | Optional, default `3`. How long a hint tap waits for a puzzle's hints to finish before getting template hints |
| `HINT_PREFETCH` | Optional. `0` stops the puzzle routes from starting hint generation in the background |
| `STOCKFISH_PATH` | Optional. Stockfish binary, if it isn't `stockfish` on `PATH` |

> Note the name is `OPEN_ROUTER_KEY`, not `OPENROUTER_API_KEY`. Easy to get wrong.

## Generate hints

From `new-backend/`:

```bash
uv run python generate_hints.py --puzzle-ids 00AhO 01F1N --dry-run
uv run python generate_hints.py --offline --dry-run
```

The first command uses GPT-4o mini through OpenRouter. It’s the model the existing hint
route used and was selected for short, low-cost responses. The script reads stored facts
when a service key is available and can also use the demo records or the mini-puzzle CSV.
The second command checks the templates locally with no network calls. Omitting puzzle IDs
runs the five demos. Dry-run output includes the cleaned references for side-by-side review.

Apply [sql/hints.sql](sql/hints.sql) before using save mode. A run without `--dry-run`
upserts one row per player move with the service-role key.

### On demand (the backend does this by itself)

You don't have to run the scripts first. The backend fills in records and hints as puzzles get
played ([src/backend/hint_cache.py](src/backend/hint_cache.py)):

1. When `/puzzles/random/`, `/puzzles/random-set/` or `/puzzles/<id>/` hands out a puzzle, a
   background job starts for it, unless its hints are already stored.
2. The job builds the puzzle's facts records with Stockfish if it has none (saved to
   `Puzzles_Mini_Records`), then generates five hint tiers per player move (saved to `hints`).
3. `GET /puzzles/<id>/hints/<ply>` answers from memory or the `hints` table. If the job is still
   running it waits up to `HINT_WAIT_SECONDS`, then returns template hints, which are correct but
   plain and are not stored, so the real ones show up on a later tap.

The response is `{"hint": <tier 2>, "tiers": [5], "source": "llm" | "template", "cached": bool}`.

It writes the same tables, in the same format, as `facts/build_all_records.py` and
`generate_hints.py`, and skips anything they already filled in, so the batch scripts are still
the way to fill in everything ahead of time.

Only full-quality results are stored: records analyzed by Stockfish, and hints from those records
whose LLM call went through. So:

| Missing | What happens |
|---|---|
| `SUPABASE_SERVICE_KEY` | Works, but results live only in the backend's memory until it restarts |
| Stockfish | Hints come from records without engine analysis; they're kept in memory, not stored |
| `OPEN_ROUTER_KEY`, or OpenRouter is down | Template hints; nothing stored, so it's retried next time |
| The SQL hasn't been run | Same as no service key (errors are logged) |

Needs `brew install stockfish` (or `STOCKFISH_PATH`) on the machine running the backend, plus
[sql/puzzles_mini_records.sql](sql/puzzles_mini_records.sql) and [sql/hints.sql](sql/hints.sql)
run once in Supabase.

## How auth works

Everything lives in `src/backend/app.py`.

The app signs in with Supabase directly and sends the resulting JWT as
`Authorization: Bearer <token>`. Two pieces handle it:

```python
@require_auth              # verifies the token, sets g.user_id, else 401
def my_route():
    token = get_bearer_token(request)
    supabase = get_supabase_with_auth(token)   # client scoped to THIS user
```

`get_supabase_with_auth` is the important one: it returns a Supabase client authenticated **as the
requesting user**, so row-level security applies automatically. Queries through it can only reach
rows that user is allowed to see.

**When you add a route, add `@require_auth`** unless it is genuinely public. Several existing
routes are missing it — see Known issues in the root README.

## Leaderboard profile synchronization

`Users.name` and `Users.rating` are the source for the leaderboard's display name and overall Elo.
Apply `supabase/migrations/20261118000100_sync_leaderboard_profiles.sql` from the repository root
in Supabase's SQL Editor. It updates the existing signup trigger to populate `Ratings.name` and
`Ratings.overall` on signup and whenever a profile's name or rating is updated. Puzzle completion
already updates `Users.rating`, so the leaderboard follows in the same database transaction.
The migration fills missing leaderboard fields for existing accounts and preserves per-theme scores.

Run its integration tests from the repository root with
`python3 -m unittest discover -s supabase/tests -v`. PostgreSQL's `initdb`, `pg_ctl`, and `psql`
must be on `PATH`; the tests create and remove their own isolated local database.

## Working with Supabase queries

`.single()` **raises** when a query matches zero rows, which surfaces as a `500`. Use
`.maybe_single()` and handle `None` instead:

```python
res = supabase.table('Shop').select('*').maybe_single().execute()
return res.data if res else None
```

This matters more than it sounds — a brand-new user often has no row yet, and `.single()` turns
that ordinary case into a server error.

## Dev tools

Set `DEV_TOOLS=1` in `.env` and **restart**, then open <http://127.0.0.1:5050/dev>. That is the
dev console: a single self-contained page that manages currency and lets you load any puzzle on a
real board. It replaces the old in-app dev menu, so the Expo app now ships no dev UI at all.

Sign in on the page with your own ChessBlitz account. Everything it does runs as that user through
RLS — there is no service-role key involved, and it cannot touch anyone else's data.

| Route | Body | Does |
|---|---|---|
| `GET /dev` | — | The console itself (HTML) |
| `POST /dev/currency` | `{"set": 50000}` or `{"add": 1000}` | Sets or adjusts the balance; returns the new value |
| `PUT /dev/items` | `{"unlocked": true}` | Unlocks (or re-locks) every item in `Shop-Items` |

All three are gated by `@require_dev`, stacked **above** `@require_auth` so it runs first: with the
flag off they return `404` without looking at the token, so they are indistinguishable from routes
that do not exist. **Never set this in production** — the flag is the only thing protecting them.

`GET /dev` deliberately carries no `@require_auth`: a browser navigation cannot send an
`Authorization` header, so requiring one would make the page unreachable. The page signs in
itself and attaches the token to the calls that follow. The Supabase anon key is rendered into
that page, which is why it must stay behind the gate — it is the same key the mobile bundle
already ships, but there is no reason to hand it out from a server.

The console lives in `src/backend/templates/dev.html`, deliberately in one file with no build
step. It is not split into `static/`, because Flask serves `/static/` regardless of `DEV_TOOLS`
and that would leave the console's JavaScript fetchable with the flag off.

The two write routes call `ensure_shop_row()` first, which creates an empty `Shop` row if the
account has none. Sign-up creates that row now, but accounts made before that fix have none, and
without a row every shop read 404s. The ordinary `/shop/*` routes still report the 404 rather than
hiding it.

A `404` from any of these means the flag is off, not that something is missing.

## Code layout

`app.py` is one long file, organized by section markers:

| Section | Contents |
|---|---|
| `SETUP` | Supabase client, env loading, CORS |
| `AUTHORIZATION` | `get_bearer_token`, `get_supabase_with_auth`, `@require_auth`, `@require_dev` |
| `HELPER FUNCTIONS` | Database logic, grouped by area (users, puzzles, shop, classrooms) |
| `FLASK ROUTES` | The HTTP endpoints, thin wrappers over the helpers |
| `DEV TOOLS` | `DEV_TOOLS`-gated console (`templates/dev.html`) and its endpoints |

Keep that split: **routes stay thin, logic goes in a helper.** It keeps things testable and makes
the route list readable.

Splitting `app.py` into blueprints is a worthwhile project once you're comfortable with it.
