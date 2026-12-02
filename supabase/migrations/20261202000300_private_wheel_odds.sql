begin;

-- Return the saved prize and board progress. Reward weights belong to the draw on the server.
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
    'focusRequired', b.reveal_pending and i.focuses > 0)
  from puzzle_rewards.inventory i where i.player = b.player;
$$;

commit;
