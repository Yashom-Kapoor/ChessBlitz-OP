begin;

-- Every awarded boost is armed automatically. Older unused boosts carry over to
-- successive eligible solves. The attempt, doubled gain and charge share a transaction.
create or replace function puzzle_rewards.arm_next_boost() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not new.boost_active and new.boosts > 0 then
    new.boosts := new.boosts - 1;
    new.boost_active := true;
  end if;
  return new;
end $$;
create or replace trigger arm_next_boost before insert or update of boosts, boost_active
on puzzle_rewards.inventory for each row execute function puzzle_rewards.arm_next_boost();
update puzzle_rewards.inventory set boosts = boosts where not boost_active and boosts > 0;

drop function if exists public.activate_puzzle_item(text,text,bigint);
drop function if exists public.get_puzzle_inventory();

create or replace function puzzle_rewards.prize_pool() returns table (kind text, rolls int4range)
language sql immutable set search_path = '' as $$
  values ('blitz', int4range(0,54)), ('rating_boost', int4range(54,79)),
         ('theme_focus', int4range(79,99)), ('board_theme', int4range(99,100));
$$;

create or replace function puzzle_rewards.draw_prize(me uuid, use_draw boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  roll integer := floor(random() * 100);
  prize text; amount integer; skin text; shop public."Shop";
begin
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
    if skin is null then
      amount := 500;
    else
      execute format('update public."Shop" set %I = true where student_id = $1', skin) using me;
    end if;
  end if;
  if amount is not null then
    update public."Shop" set currency = coalesce(currency,0) + amount where student_id = me;
    prize := 'blitz';
  end if;
  update puzzle_rewards.inventory set boosts = boosts + (prize = 'rating_boost')::int,
    focuses = focuses + (prize = 'theme_focus')::int, version = version + 1 where player = me;
  return jsonb_strip_nulls(jsonb_build_object('kind',prize,'amount',amount,'theme',skin));
end $$;

-- Only new spins need a reveal. Previously paid board receipts stay in history.
alter table puzzle_rewards.boards add column if not exists reveal_pending boolean not null default false;

-- The ninth recorded solve settles the spin even if the client disconnects before
-- the animation. This also covers a fully verified board imported during an upgrade.
create or replace function puzzle_rewards.settle_finished_board() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.reward := puzzle_rewards.draw_prize(new.player, true);
  new.reveal_pending := true;
  return new;
end $$;
create or replace trigger settle_finished_board before insert or update of completed_ids
on puzzle_rewards.boards for each row
when (new.use_draw and new.reward is null and cardinality(new.completed_ids) = 9)
execute function puzzle_rewards.settle_finished_board();

-- Normalize any already-finished boards from the earlier draw design exactly once.
update puzzle_rewards.boards set completed_ids = completed_ids
where use_draw and reward is null and cardinality(completed_ids) = 9;

create or replace function puzzle_rewards.board_snapshot(b puzzle_rewards.boards) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'puzzleIds', b.puzzle_ids, 'completedIds', b.completed_ids,
    'themes', b.themes, 'useDraw', b.use_draw, 'prize', case when b.reveal_pending then b.reward end,
    'pieceThemes', array(
      select (select t from regexp_split_to_table(p."Themes", '\s+') t where t = any(b.themes) limit 1)
      from unnest(b.puzzle_ids) with ordinality ids(id,pos)
      join public."Puzzles" p on p."PuzzleId" = ids.id order by pos),
    'boostsRemaining', i.boosts + i.boost_active::int,
    'focusRequired', b.reveal_pending and i.focuses > 0,
    'drawOdds', (select jsonb_object_agg(kind, upper(rolls) - lower(rolls)) from puzzle_rewards.prize_pool()))
  from puzzle_rewards.inventory i where i.player = b.player;
$$;

-- All callers hold the player's row lock. Reuse the same rating window and exclusions
-- for mixed and single-theme boards. A failed nine-puzzle draw rolls back the choice.
create or replace function puzzle_rewards.issue_board(me uuid, previous text[], focus_theme text,
    legacy_ids text[] default null, legacy_solved text[] default '{}', legacy_started timestamptz default null)
returns puzzle_rewards.boards language plpgsql set search_path = '' as $$
declare
  b puzzle_rewards.boards; filters text[] := puzzle_rewards.base_themes();
  ids text[]; solved text[] := '{}';
begin
  if focus_theme is not null then
    if not (focus_theme = any(filters)) then raise sqlstate 'PT400' using message = 'Choose an available tactic.'; end if;
    filters := array[focus_theme];
  end if;
  if previous is null and legacy_started is not null and cardinality(legacy_ids) = 9
     and (select count(*) from public."Puzzles" p where p."PuzzleId" = any(legacy_ids)
          and regexp_split_to_array(p."Themes", '\s+') && filters) = 9 then
    ids := legacy_ids;
    select array(select distinct a.puzzleid from public."Puzzle_Attempts" a
      where a.studentid = me and a.completed and a.created_at >= legacy_started
        and a.puzzleid = any(ids) and a.puzzleid = any(legacy_solved)) into solved;
  else
    select array(select p."PuzzleId" from public.get_random_puzzle_set_by_themes(filters, coalesce(previous,'{}'),
      (select rating::integer from public."Users" where user_id = me)) p) into ids;
    if cardinality(ids) <> 9 then
      raise sqlstate 'PT409' using message = 'Too few matching puzzles. Choose another tactic or try again.';
    end if;
  end if;
  if focus_theme is not null then
    update puzzle_rewards.inventory set focuses = focuses - 1, queued_theme = null where player = me;
  end if;
  insert into puzzle_rewards.boards(player, created_at, puzzle_ids, themes, completed_ids, use_draw)
    values (me, clock_timestamp(), ids, filters, solved, (select draws_enabled from puzzle_rewards.settings))
    returning * into b;
  return b;
end $$;

create or replace function public.open_rated_board(legacy_ids text[] default null,
  legacy_solved text[] default '{}', legacy_started timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := puzzle_rewards.lock_player(); b puzzle_rewards.boards; saved_theme text;
begin
  select * into b from puzzle_rewards.boards where player = me order by created_at desc limit 1;
  if b.id is null then
    b := puzzle_rewards.issue_board(me, null, null, legacy_ids, legacy_solved, legacy_started);
  elsif not b.reveal_pending and b.reward is not null then
    -- Honor a previously queued focus on upgrade. A sparse theme falls back to
    -- the durable picker so an old selection cannot strand the account.
    select queued_theme into saved_theme from puzzle_rewards.inventory where player = me and focuses > 0;
    if (select focuses > 0 from puzzle_rewards.inventory where player = me) then
      if saved_theme is not null then
        begin
          b := puzzle_rewards.issue_board(me,b.puzzle_ids,saved_theme);
          return puzzle_rewards.board_snapshot(b);
        exception when sqlstate 'PT409' or sqlstate 'PT400' then
          null;
        end;
      end if;
      if b.reward->>'kind' = 'theme_focus' then
        update puzzle_rewards.boards set reveal_pending = true where id = b.id returning * into b;
        return puzzle_rewards.board_snapshot(b);
      end if;
    end if;
    b := puzzle_rewards.issue_board(me,b.puzzle_ids,null);
  end if;
  return puzzle_rewards.board_snapshot(b);
end $$;

create or replace function public.advance_rated_board(board_id uuid, focus_theme text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := puzzle_rewards.lock_player(); finished puzzle_rewards.boards; current_board puzzle_rewards.boards;
begin
  select * into finished from puzzle_rewards.boards where id = board_id and player = me;
  if not found then raise sqlstate 'PT404' using message = 'Board not found.'; end if;
  if finished.reward is null then raise sqlstate 'PT409' using message = 'Finish the board first.'; end if;
  select * into strict current_board from puzzle_rewards.boards where player = me order by created_at desc limit 1;
  -- If another device has already continued, resume its committed board.
  if current_board.id = board_id then
    if (select focuses > 0 from puzzle_rewards.inventory where player = me) then
      if focus_theme is null then raise sqlstate 'PT409' using message = 'Choose a tactic for your next board.'; end if;
    elsif focus_theme is not null then
      raise sqlstate 'PT409' using message = 'This spin did not award Theme Focus.';
    end if;
    current_board := puzzle_rewards.issue_board(me,finished.puzzle_ids,focus_theme);
    update puzzle_rewards.boards set reveal_pending = false where id = board_id;
  end if;
  return puzzle_rewards.board_snapshot(current_board);
end $$;

-- Return the authoritative board alongside a saved solve in the same transaction.
-- The existing Elo/attempt writer stays the single implementation for all modes.
do $$
begin
  if to_regprocedure('puzzle_rewards.save_puzzle_attempt(text,boolean,integer,uuid)') is null then
    alter function public.save_puzzle_attempt(text,boolean,integer,uuid) set schema puzzle_rewards;
  end if;
end $$;
create or replace function public.save_puzzle_attempt(puzzle_id text, won boolean, elapsed integer, rated_board uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  result := puzzle_rewards.save_puzzle_attempt(puzzle_id, won, elapsed, rated_board);
  if rated_board is not null then
    select result || jsonb_build_object('board', puzzle_rewards.board_snapshot(b)) into result
    from puzzle_rewards.boards b where b.id = rated_board and b.player = auth.uid();
  end if;
  return result;
end $$;

revoke all on all functions in schema puzzle_rewards from public, anon, authenticated;
revoke all on function public.advance_rated_board(uuid,text), public.save_puzzle_attempt(text,boolean,integer,uuid) from public, anon;
grant execute on function public.advance_rated_board(uuid,text), public.save_puzzle_attempt(text,boolean,integer,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
