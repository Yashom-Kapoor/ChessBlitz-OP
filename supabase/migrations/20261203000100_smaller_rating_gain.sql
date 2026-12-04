-- Halve the Elo K-factor (32 -> 16). Rated puzzles are drawn near the player's rating,
-- so an even match now moves the rating by about 8 instead of 16.
create or replace function puzzle_rewards.elo_gain(current_rating integer, opponent integer, won boolean)
returns integer language sql immutable strict set search_path = '' as $$
  select round(current_rating + 16 * (won::int - 1.0 / (1 + power(10::float8,
               (opponent - current_rating) / 400.0))))::int - current_rating;
$$;

notify pgrst, 'reload schema';
