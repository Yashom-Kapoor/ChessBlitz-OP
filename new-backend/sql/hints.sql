create table if not exists public.hints (
    puzzle_id text not null,
    move_index integer not null check (move_index > 0),
    tiers jsonb not null check (
        jsonb_typeof(tiers) = 'array' and jsonb_array_length(tiers) = 5
    ),
    source text not null check (source in ('llm', 'template')),
    primary key (puzzle_id, move_index)
);

alter table public.hints enable row level security;
grant select, insert, update on public.hints to service_role;
