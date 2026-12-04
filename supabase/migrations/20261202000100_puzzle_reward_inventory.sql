begin;

-- These are existing art assets. A reward unlocks the same flag as a shop purchase.
alter table public."Shop"
  add column if not exists space_board boolean default false,
  add column if not exists pixel_board boolean default false;
alter table public."Ratings"
  add column if not exists deflection integer,
  add column if not exists intermezzo integer;

-- Some installs imported only the ten tags in mini-puzzles.csv. Restore original
-- Lichess tags for a sample of matching IDs from the repository's full dataset.
with tags(theme, ids) as (values
  ('deflection', string_to_array('01Pko 05393 0NNlZ 0PQNg 0SSxS 0Sm3G 0bE0v 0cUVg 0dCmk 0rDvx 0zAnf 1ERfY 1LZXS 1NX0j 1cDoc 1vRih 1z0PF 2EtEa 2FVcD 2H6sd 2Q2Q4 2UNGK 2WyCZ 2oxJ9 2qtMU 3791U 3C7WB 3JZ6I 3S8HR 3ssbp 3ubUw 42TRt 45u3y 4CowS 4OIjT 4Q2LY', ' ')),
  ('intermezzo', string_to_array('0X5vo 11BcX 152KP 1zj0x 2UNGK 2aMUA 2gIRc 2oGIY 3bxxu 3v5TN 4Nbi5 5AfV3 5R42O 5hgrF 5vyXU 6tfwP 78J77 86A9o 9BMf5 9CwUD 9NdXG 9QZmd 9WbW4 9kruK AXOi2 AcYKl AtqGw BAvxc CUtt8 DJSDZ DgfWL Dk8Nc DmBhh DzNzo EScli Ej7aE', ' '))
), missing as (
  select p."PuzzleId", string_agg(t.theme, ' ' order by t.theme) as extra
  from tags t join public."Puzzles" p on p."PuzzleId" = any(t.ids)
  where not (t.theme = any(regexp_split_to_array(coalesce(p."Themes", ''), '\s+')))
  group by p."PuzzleId"
)
update public."Puzzles" p set "Themes" = trim(concat_ws(' ', p."Themes", m.extra))
from missing m where p."PuzzleId" = m."PuzzleId";

create schema if not exists puzzle_rewards;
revoke all on schema puzzle_rewards from public, anon, authenticated;

create table if not exists puzzle_rewards.inventory (
  player uuid primary key references public."Users"(user_id) on delete cascade,
  boosts integer not null default 0 check (boosts >= 0),
  focuses integer not null default 0 check (focuses >= 0),
  boost_active boolean not null default false,
  queued_theme text,
  earned_themes text[] not null default '{}',
  version bigint not null default 0
);
-- The existing mobile button promises 1,000 Blitz. Switch newly issued boards
-- to draws when the approved reward screen ships. In-flight boards keep their terms.
create table if not exists puzzle_rewards.settings (
  singleton boolean primary key default true check (singleton),
  draws_enabled boolean not null default false
);
insert into puzzle_rewards.settings(singleton) values (true) on conflict do nothing;

create table if not exists puzzle_rewards.boards (
  use_draw boolean not null,
  id uuid primary key default gen_random_uuid(),
  player uuid not null references public."Users"(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  puzzle_ids text[] not null check (cardinality(puzzle_ids) = 9),
  themes text[] not null,
  completed_ids text[] not null default '{}',
  reward jsonb
);
create unique index if not exists one_open_rated_board on puzzle_rewards.boards(player) where reward is null;
create index if not exists rated_board_history on puzzle_rewards.boards(player, created_at desc);

-- Serialize board, inventory and rating mutations for one account, including its first use.
create or replace function puzzle_rewards.lock_player() returns uuid
language plpgsql set search_path = '' as $$
declare me uuid := auth.uid();
begin
  perform 1 from public."Users" where user_id = me for update;
  if not found then raise sqlstate 'PT404' using message = 'Player profile not found.'; end if;
  insert into puzzle_rewards.inventory(player) values (me) on conflict do nothing;
  return me;
end $$;

create or replace function puzzle_rewards.base_themes() returns text[]
language sql immutable set search_path = '' as $$
  select array['fork','pin','promotion','skewer','backRankMate','discoveredAttack',
               'trappedPiece','capturingDefender','smotheredMate','zugzwang'];
$$;

-- One set of intervals drives both the draw and the odds shown before a claim.
create or replace function puzzle_rewards.prize_pool() returns table (kind text, rolls int4range)
language sql immutable set search_path = '' as $$
  values ('blitz', int4range(0,45)), ('rating_boost', int4range(45,70)),
         ('theme_focus', int4range(70,90)), ('board_theme', int4range(90,95)),
         ('puzzle_theme', int4range(95,100));
$$;

create or replace function public.get_puzzle_inventory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'boosts', coalesce(i.boosts, 0), 'focuses', coalesce(i.focuses, 0),
    'boost_active', coalesce(i.boost_active, false), 'queued_theme', i.queued_theme,
    'version', coalesce(i.version, 0), 'currency', coalesce(s.currency, 0),
    'unlocked_themes', puzzle_rewards.base_themes() || coalesce(i.earned_themes, '{}'),
    'earned_themes', coalesce(i.earned_themes, '{}'),
    'draw_odds', (select jsonb_object_agg(kind, upper(rolls) - lower(rolls)) from puzzle_rewards.prize_pool()),
    'owned_boards', array(select key from jsonb_each(to_jsonb(s))
                          where right(key, 6) = '_board' and value = 'true'::jsonb order by key),
    'last_reward', (select b.reward from puzzle_rewards.boards b where b.player = u.user_id
                    and b.reward is not null order by b.created_at desc limit 1))
  from public."Users" u left join puzzle_rewards.inventory i on i.player = u.user_id
  left join public."Shop" s on s.student_id = u.user_id where u.user_id = auth.uid();
$$;

create or replace function public.activate_puzzle_item(item text, theme text, expected_version bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := puzzle_rewards.lock_player(); inv puzzle_rewards.inventory;
begin
  select * into strict inv from puzzle_rewards.inventory where player = me;
  if inv.version is distinct from expected_version then
    raise sqlstate 'PT409' using message = 'Inventory changed. Refresh and try again.';
  end if;
  if item = 'rating_boost' and theme is null then
    if inv.boosts = 0 or inv.boost_active then
      raise sqlstate 'PT409' using message = 'A spare rating boost and an empty boost slot are required.';
    end if;
    update puzzle_rewards.inventory set boosts = boosts - 1, boost_active = true, version = version + 1 where player = me;
  elsif item = 'theme_focus' then
    if theme is not null and not (theme = any(puzzle_rewards.base_themes() || inv.earned_themes)) then
      raise sqlstate 'PT400' using message = 'Choose an unlocked puzzle theme.';
    end if;
    if inv.focuses = 0 and theme is not null then
      raise sqlstate 'PT409' using message = 'You need a Theme Focus item.';
    end if;
    -- A selection can be changed or cleared until all nine matching puzzles are issued.
    update puzzle_rewards.inventory set queued_theme = theme, version = version + 1 where player = me;
  else
    raise sqlstate 'PT400' using message = 'Choose a valid item.';
  end if;
  return public.get_puzzle_inventory();
end $$;

-- Adopt at most one pre-upgrade device board. Credit only its saved checkmarks
-- corroborated by actual attempts since the board was opened.
create or replace function public.open_rated_board(legacy_ids text[] default null,
  legacy_solved text[] default '{}', legacy_started timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := puzzle_rewards.lock_player();
  b puzzle_rewards.boards; inv puzzle_rewards.inventory;
  previous text[]; filters text[]; ids text[]; solved text[] := '{}'; pieces text[];
begin
  select * into b from puzzle_rewards.boards where player = me order by created_at desc limit 1;
  if b.id is null or b.reward is not null then
    previous := coalesce(b.puzzle_ids, '{}');
    select * into strict inv from puzzle_rewards.inventory where player = me;
    filters := puzzle_rewards.base_themes() || inv.earned_themes;
    if b.id is null and legacy_started is not null and cardinality(legacy_ids) = 9
       and inv.queued_theme is null and (select count(*) from public."Puzzles" p
         where p."PuzzleId" = any(legacy_ids)
         and regexp_split_to_array(p."Themes", '\s+') && filters) = 9 then
      ids := legacy_ids;
      select array(select distinct a.puzzleid from public."Puzzle_Attempts" a
        where a.studentid = me and a.completed and a.created_at >= legacy_started
          and a.puzzleid = any(ids) and a.puzzleid = any(legacy_solved)) into solved;
    else
      if inv.queued_theme is not null then filters := array[inv.queued_theme]; end if;
      select array(select p."PuzzleId" from public.get_random_puzzle_set_by_themes(filters, previous,
        (select rating::integer from public."Users" where user_id = me)) p) into ids;
      if cardinality(ids) <> 9 then
        raise sqlstate 'PT409' using message = 'Too few matching puzzles. Change the selected theme or try again.';
      end if;
      if inv.queued_theme is not null then
        update puzzle_rewards.inventory set focuses = focuses - 1, queued_theme = null, version = version + 1 where player = me;
      end if;
    end if;
    insert into puzzle_rewards.boards(player, puzzle_ids, themes, completed_ids, use_draw)
      values (me, ids, filters, solved, (select draws_enabled from puzzle_rewards.settings)) returning * into b;
  end if;
  select array(select (select t from regexp_split_to_table(p."Themes", '\s+') t
                       where t = any(b.themes) limit 1)
               from unnest(b.puzzle_ids) with ordinality ids(id,pos)
               join public."Puzzles" p on p."PuzzleId" = ids.id order by pos) into pieces;
  return jsonb_build_object('id', b.id, 'puzzleIds', b.puzzle_ids, 'completedIds', b.completed_ids,
                            'themes', b.themes, 'pieceThemes', pieces, 'useDraw', b.use_draw);
end $$;

-- This helper runs only inside the claim transaction. Roll and grant together.
create or replace function puzzle_rewards.draw_prize(me uuid, use_draw boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  roll integer := floor(random() * 100);
  prize text; amount integer; skin text; tactic text;
  shop public."Shop"; inv puzzle_rewards.inventory;
begin
  select * into strict inv from puzzle_rewards.inventory where player = me;
  select * into shop from public."Shop" where student_id = me for update;
  if not found then
    insert into public."Shop"(student_id, currency) values (me, 0) returning * into shop;
  end if;
  select kind into strict prize from puzzle_rewards.prize_pool() where roll <@ rolls;
  if not use_draw then
    amount := 1000;
  elsif prize = 'blitz' then
    amount := (array[250,500,1000])[1 + floor(random()*3)::int];
  elsif prize = 'board_theme' then
    select k into skin from unnest(array['space_board','pixel_board']) k
      where not coalesce((to_jsonb(shop)->>k)::boolean,false) order by random() limit 1;
    if skin is null then amount := 500;
    else
      execute format('update public."Shop" set %I = true where student_id = $1', skin) using me;
    end if;
  elsif prize = 'puzzle_theme' then
    select k into tactic from unnest(array['deflection','intermezzo']) k
      where not (k = any(inv.earned_themes)) and
        (select count(*) from (select 1 from public."Puzzles" p
         where k = any(regexp_split_to_array(p."Themes", '\s+')) limit 18) available) = 18
      order by random() limit 1;
    if tactic is null then amount := 500; end if;
  end if;
  if amount is not null then
    update public."Shop" set currency = coalesce(currency,0) + amount where student_id = me;
    prize := 'blitz';
  end if;
  update puzzle_rewards.inventory set boosts = boosts + (prize = 'rating_boost')::int,
    focuses = focuses + (prize = 'theme_focus')::int,
    earned_themes = case when tactic is null then earned_themes else array_append(earned_themes,tactic) end,
    version = version + 1 where player = me;
  return jsonb_strip_nulls(jsonb_build_object('kind',prize,'amount',amount,'theme',coalesce(skin,tactic)));
end $$;

create or replace function public.claim_rated_board(board_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := puzzle_rewards.lock_player(); b puzzle_rewards.boards;
begin
  select * into b from puzzle_rewards.boards where id = board_id and player = me;
  if not found then raise sqlstate 'PT404' using message = 'Board not found.'; end if;
  if b.reward is not null then return b.reward; end if;
  if cardinality(b.completed_ids) <> 9 then raise sqlstate 'PT409' using message = 'Finish all nine puzzles first.'; end if;
  b.reward := puzzle_rewards.draw_prize(me,b.use_draw);
  update puzzle_rewards.boards set reward = b.reward where id = board_id;
  return b.reward;
end $$;

alter table public."Puzzle_Attempts"
  add column if not exists board_id uuid references puzzle_rewards.boards(id) on delete set null,
  add column if not exists rating_multiplier smallint not null default 1 check (rating_multiplier in (1, 2));
create unique index if not exists one_solve_per_board_piece on public."Puzzle_Attempts"(board_id, puzzleid)
where board_id is not null and completed;

create or replace function puzzle_rewards.elo_gain(current_rating integer, opponent integer, won boolean)
returns integer language sql immutable strict set search_path = '' as $$
  select round(current_rating + 32 * (won::int - 1.0 / (1 + power(10::float8,
               (opponent - current_rating) / 400.0))))::int - current_rating;
$$;

create or replace function public.save_puzzle_attempt(puzzle_id text, won boolean, elapsed integer, rated_board uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := puzzle_rewards.lock_player(); b puzzle_rewards.boards; puzzle public."Puzzles";
  attempt public."Puzzle_Attempts"; current_rating integer; gain integer; multiplier integer := 1;
  scores jsonb; updates jsonb := '{}'; col text; score integer;
begin
  if won is null or elapsed < 0 then raise sqlstate 'PT400' using message = 'Invalid puzzle attempt.'; end if;
  select * into puzzle from public."Puzzles" where "PuzzleId" = puzzle_id;
  if not found then raise sqlstate 'PT404' using message = 'Puzzle not found.'; end if;
  if rated_board is not null then
    select * into b from puzzle_rewards.boards where id = rated_board and player = me;
    if not found or not (puzzle_id = any(b.puzzle_ids)) then
      raise sqlstate 'PT404' using message = 'Puzzle is not on this board.';
    end if;
    if puzzle_id = any(b.completed_ids) then
      select * into attempt from public."Puzzle_Attempts" where board_id = rated_board and puzzleid = puzzle_id and completed;
      return jsonb_build_object('message','Puzzle already recorded','data',to_jsonb(attempt),'multiplier',coalesce(attempt.rating_multiplier,1),'theme_ratings',updates);
    end if;
  end if;
  select coalesce(rating,0) into current_rating from public."Users" where user_id = me;
  gain := coalesce(puzzle_rewards.elo_gain(current_rating, puzzle."Rating"::int, won), 0);
  if rated_board is not null and won and gain > 0 and
     (select boost_active from puzzle_rewards.inventory where player = me) then
    multiplier := 2;
    gain := gain * multiplier;
    update puzzle_rewards.inventory set boost_active = false, version = version + 1 where player = me;
  end if;
  insert into public."Puzzle_Attempts"(studentid,puzzleid,completed,time_elapsed,rating_gain,board_id,rating_multiplier)
    values (me,puzzle_id,won,elapsed,gain,rated_board,multiplier) returning * into attempt;
  update public."Users" set rating = current_rating + gain, puzzles_completed = coalesce(puzzles_completed,0) + 1
    where user_id = me;
  -- Keep the existing per-tag Elo convention, including case-insensitive column matching.
  select to_jsonb(r) into scores from public."Ratings" r where student_id = me;
  for col in select key from jsonb_object_keys(scores) key
      where puzzle."Rating" is not null and key not in ('overall','student_id','name')
        and lower(key) = any(regexp_split_to_array(lower(puzzle."Themes"), '\s+'))
        and exists (select 1 from pg_catalog.pg_attribute where attrelid = 'public."Ratings"'::regclass
          and attname = key and atttypid in ('int2'::regtype,'int4'::regtype,'int8'::regtype,
                                             'numeric'::regtype,'float4'::regtype,'float8'::regtype))
  loop
    score := coalesce((scores->>col)::numeric::int,1000);
    score := score + puzzle_rewards.elo_gain(score,puzzle."Rating"::int,won);
    execute format('update public."Ratings" set %I = $1 where student_id = $2',col) using score,me;
    updates := updates || jsonb_build_object(col,score);
  end loop;
  if rated_board is not null and won then
    update puzzle_rewards.boards set completed_ids = array_append(completed_ids,puzzle_id) where id = rated_board;
  end if;
  return jsonb_build_object('message','Puzzle attempt recorded','data',to_jsonb(attempt),
                            'multiplier',multiplier,'theme_ratings',updates);
end $$;

-- Purchases share the balance and cosmetic flags with the draw. Lock the same shop
-- row so a purchase cannot overwrite a concurrent Blitz award or charge for a won skin.
create or replace function public.buy_shop_item(item text) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare price integer; shop public."Shop"; me uuid := auth.uid();
begin
  select currency_cost into price from public."Shop-Items" where item_name = item;
  if price is null or price < 0 or not exists (select 1 from pg_catalog.pg_attribute
    where attrelid = 'public."Shop"'::regclass and attname = item and atttypid = 'bool'::regtype and not attisdropped)
    then raise sqlstate 'PT404' using message = 'Item not found'; end if;
  select * into shop from public."Shop" where student_id = me for update;
  if not found then raise sqlstate 'PT404' using message = 'Shop not found'; end if;
  if (to_jsonb(shop)->>item)::boolean then raise sqlstate 'PT400' using message = 'Item already unlocked'; end if;
  if coalesce(shop.currency,0) < price then raise sqlstate 'PT400' using message = 'Not enough currency'; end if;
  execute format('update public."Shop" set currency = coalesce(currency,0) - $1, %I = true where student_id = $2',item)
    using price,me;
  return jsonb_build_object('message','Success!');
end $$;

revoke all on all functions in schema puzzle_rewards from public, anon, authenticated;
revoke all on function public.open_rated_board(text[],text[],timestamptz), public.claim_rated_board(uuid),
  public.get_puzzle_inventory(), public.activate_puzzle_item(text,text,bigint),
  public.save_puzzle_attempt(text,boolean,integer,uuid), public.buy_shop_item(text) from public, anon;
grant execute on function public.open_rated_board(text[],text[],timestamptz), public.claim_rated_board(uuid),
  public.get_puzzle_inventory(), public.activate_puzzle_item(text,text,bigint),
  public.save_puzzle_attempt(text,boolean,integer,uuid), public.buy_shop_item(text) to authenticated;
notify pgrst, 'reload schema';
commit;
