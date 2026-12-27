begin;

create table public.habits (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(title) <= 160 and title ~ '[^[:space:]]'),
  started_on date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  primary key (user_id, id)
);

create table public.habit_completions (
  user_id uuid not null default auth.uid(),
  habit_id uuid not null,
  day date not null check (day between date '0001-01-01' and (now() at time zone 'America/Sao_Paulo')::date),
  primary key (user_id, habit_id, day),
  foreign key (user_id, habit_id) references public.habits (user_id, id) on delete cascade
);

create index habit_completions_by_day on public.habit_completions (user_id, day);

create table public.habit_day_ratings (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null check (day between date '0001-01-01' and (now() at time zone 'America/Sao_Paulo')::date),
  rating integer not null check (rating between 1 and 5),
  primary key (user_id, day)
);

alter table public.habits enable row level security;
alter table public.habit_completions enable row level security;
alter table public.habit_day_ratings enable row level security;

revoke all on public.habits, public.habit_completions, public.habit_day_ratings from public, anon, authenticated;
grant select on public.habits, public.habit_completions, public.habit_day_ratings to authenticated;
grant insert (id, title) on public.habits to authenticated;
grant insert (habit_id, day), delete on public.habit_completions to authenticated;
grant insert (day, rating), update (rating), delete on public.habit_day_ratings to authenticated;

create policy own_habits on public.habits for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy read_own_habit_completions on public.habit_completions for select to authenticated
  using (user_id = (select auth.uid()));
create policy delete_own_habit_completions on public.habit_completions for delete to authenticated
  using (user_id = (select auth.uid()));
create policy insert_own_habit_completions on public.habit_completions for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.habits h
    where h.user_id = habit_completions.user_id and h.id = habit_completions.habit_id
      and h.started_on <= habit_completions.day
  ));

create policy own_habit_day_ratings on public.habit_day_ratings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.ritmo_set_habit_done(selected_habit uuid, selected_day date, done boolean, today_only boolean)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if today_only and selected_day is distinct from today then
    raise exception 'O dia mudou. Atualize Hoje antes de marcar o hábito.';
  end if;
  if done is null or selected_day is null or selected_day > today or not exists (
    select 1 from public.habits h
    where h.user_id = (select auth.uid()) and h.id = selected_habit and h.started_on <= selected_day
  ) then
    raise exception 'Hábito indisponível para essa data.';
  end if;
  if done then
    insert into public.habit_completions (habit_id, day)
      values (selected_habit, selected_day) on conflict do nothing;
  else
    delete from public.habit_completions
      where user_id = (select auth.uid()) and habit_id = selected_habit and day = selected_day;
  end if;
end;
$$;

create function public.ritmo_set_day_rating(selected_day date, day_rating integer, today_only boolean)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if today_only and selected_day is distinct from today then
    raise exception 'O dia mudou. Atualize Hoje antes de avaliar o dia.';
  end if;
  if selected_day is null or selected_day not between date '0001-01-01' and today then
    raise exception 'Data inválida para a avaliação.';
  end if;
  if day_rating is null then
    delete from public.habit_day_ratings where user_id = (select auth.uid()) and day = selected_day;
  else
    insert into public.habit_day_ratings (day, rating) values (selected_day, day_rating)
      on conflict (user_id, day) do update set rating = excluded.rating;
  end if;
end;
$$;

create function public.ritmo_habit_snapshot(reference_day date, selected_day date, include_history boolean)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with habits as (
    select id, title, started_on
    from public.habits where user_id = (select auth.uid())
  )
  select jsonb_build_object(
    'habits', coalesce((select jsonb_agg(h order by h.started_on, lower(h.title), h.id) from habits h), '[]'::jsonb),
    'done', coalesce((
      select jsonb_agg(jsonb_build_object('habit_id', c.habit_id, 'day', c.day))
      from public.habit_completions c
      where c.user_id = (select auth.uid()) and (
        c.day = selected_day or (include_history and c.day between reference_day - 7 and reference_day)
      )
    ), '[]'::jsonb),
    'rating', (select r.rating from public.habit_day_ratings r
      where r.user_id = (select auth.uid()) and r.day = selected_day),
    'comparison', case when include_history then coalesce((
      select jsonb_object_agg(h.id, stats)
      from habits h
      cross join lateral (
        select count(*) filter (where c.habit_id is not null) as done_days,
          avg(r.rating) filter (where c.habit_id is not null) as done_average,
          count(*) filter (where c.habit_id is null) as missed_days,
          avg(r.rating) filter (where c.habit_id is null) as missed_average
        from public.habit_day_ratings r
        left join public.habit_completions c
          on c.user_id = r.user_id and c.day = r.day and c.habit_id = h.id
        where r.user_id = (select auth.uid()) and r.day between h.started_on and reference_day
      ) stats
    ), '{}'::jsonb) else '{}'::jsonb end
  );
$$;

revoke all on function public.ritmo_set_habit_done(uuid, date, boolean, boolean),
  public.ritmo_set_day_rating(date, integer, boolean), public.ritmo_habit_snapshot(date, date, boolean)
  from public, anon, authenticated;
grant execute on function public.ritmo_set_habit_done(uuid, date, boolean, boolean),
  public.ritmo_set_day_rating(date, integer, boolean), public.ritmo_habit_snapshot(date, date, boolean)
  to authenticated;

commit;
