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
upserts one row per player move with the service-role key. The GET hint route generates
hints on demand and returns the Concept hint in `hint` alongside the full `tiers` list.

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

### Weekly classroom standings

Apply `supabase/migrations/20261201000100_weekly_classroom_leaderboard.sql` when setting up a new database.
`GET /leaderboards/weekly` uses the caller’s membership and sums recorded gains and losses from rated attempts
since Monday at 00:00 UTC. Only classmates with an attempt in that window appear. An unenrolled player receives
`{"classroom": null, "rankings": []}`. Overall standings continue to use each player's current rating across all classrooms.

## Rated board rewards

Apply the migrations through `20261202000400_enable_reward_wheel.sql` in timestamp order.
New rated boards award a spin after the ninth solve. Boards already issued with a fixed offer
retain their 1,000 Blitz payout. In a development build, open Puzzles and tap **Preview reward wheel**
to try a practice spin without changing your account.

| Request | Behavior |
|---|---|
| `POST /puzzles/board` | Resume the saved board, or return its pending wheel result. Includes nine puzzle IDs, solved IDs, themes and remaining automatic boosts. |
| `POST /puzzles/completed` | Send the assigned `board_id`. The ninth distinct solve settles the spin and records the prize in the same transaction. The response includes the updated board. Replays return the saved attempt. |
| `POST /puzzles/board-reward` | Claim a legacy fixed payout or read an existing wheel receipt by board ID. |
| `POST /puzzles/board/continue` | Send `{"board_id":"<uuid>"}` after the reveal. When `focusRequired` is true, also send a tactic such as `"theme":"fork"`. The server saves the complete next board atomically. A retried request resumes the committed board. |

The server selects Blitz, an automatically armed 2× boost, Theme Focus or a permanent cosmetic board theme. A boost applies once to the next positive rated-board
gain. Additional boosts cover successive eligible solves. A focus spin resumes at the tactic
choice until nine matching puzzles can be issued. All wheel, board and boost state belongs to the
authenticated account in PostgreSQL. The app can recover it on a fresh install.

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
