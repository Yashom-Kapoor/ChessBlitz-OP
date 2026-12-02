begin;

-- Rank only the signed-in student's classmates. Return totals and public leaderboard
-- identities without granting students access to one another's individual attempts.
create or replace function public.get_my_weekly_leaderboard()
returns jsonb
language sql stable security definer set search_path = '' set timezone = 'UTC'
as $function$
    with my_class as (
        select c.classroom_id, c.name
        from public."Users" me
        join public."Classroom-DB" c on c.classroom_id = me.classroom
        where me.user_id = (select auth.uid())
    ), weekly_scores as (
        select r.student_id, r.name, sum(a.rating_gain) as rating
        from my_class c
        join public."Users" member on member.classroom = c.classroom_id
        join public."Ratings" r on r.student_id = member.user_id
        join public."Puzzle_Attempts" a on a.studentid = member.user_id
        where a.created_at >= (date_trunc('week', now() at time zone 'UTC') at time zone 'UTC')
          and a.created_at <= now()
          and a.rating_gain is not null
          and nullif(trim(r.name), '') is not null
          and lower(trim(r.name)) <> 'unknown student'
        group by r.student_id, r.name
    )
    select jsonb_build_object(
        'classroom', (select to_jsonb(c) from my_class c),
        'rankings', coalesce((
            select jsonb_agg(to_jsonb(s) order by s.rating desc, s.name, s.student_id)
            from weekly_scores s
        ), '[]'::jsonb)
    );
$function$;

revoke all on function public.get_my_weekly_leaderboard() from public, anon;
grant execute on function public.get_my_weekly_leaderboard() to authenticated;

commit;
