begin;

create table public.milestones (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(title) <= 160 and title ~ '[^[:space:]]'),
  occurred_on date not null check (occurred_on between date '0001-01-01' and (now() at time zone 'America/Sao_Paulo')::date),
  sentiment text not null check (sentiment in ('good', 'bad')),
  description text,
  version integer not null default 1 check (version > 0),
  primary key (user_id, id)
);

create index milestones_by_date on public.milestones (user_id, occurred_on, id);

alter table public.milestones enable row level security;
revoke all on public.milestones from public, anon, authenticated;
grant select, insert, delete on public.milestones to authenticated;
grant update (title, occurred_on, sentiment, description, version) on public.milestones to authenticated;

create policy own_milestones on public.milestones for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create function public.ritmo_milestones(start_on date, end_on date) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'title', title, 'occurred_on', occurred_on, 'sentiment', sentiment
  ) order by occurred_on, id), '[]'::jsonb)
  from public.milestones
  where user_id = (select auth.uid()) and occurred_on between start_on and end_on;
$$;

revoke all on function public.ritmo_milestones(date, date) from public, anon, authenticated;
grant execute on function public.ritmo_milestones(date, date) to authenticated;

commit;
