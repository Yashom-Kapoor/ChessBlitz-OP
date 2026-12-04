-- How many lessons each player has finished, in roadmap order (0 = none yet).
alter table public."Users" add column if not exists lessons_completed integer not null default 0;
