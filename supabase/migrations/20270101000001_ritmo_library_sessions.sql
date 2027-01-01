begin;

alter table public.library_books add column audio_minutes integer check (audio_minutes between 1 and 1000000);
alter table public.library_cycles
  add column audio_unit text check (audio_unit in ('minutes', 'percent')),
  add column audio_position integer,
  add constraint library_audio_position check (
    (audio_unit is null) = (audio_position is null)
    and audio_position between 0 and case when audio_unit = 'percent' then 100 else 1000000 end
  );
grant update (audio_minutes) on public.library_books to authenticated;
grant update (audio_unit, audio_position) on public.library_cycles to authenticated;

create or replace function public.ritmo_add_library_cycle(
  book_id uuid, cycle_id uuid, cycle jsonb, book jsonb default null, previous_cycle_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  book_values public.library_books;
  cycle_values public.library_cycles;
  latest public.library_cycles;
  existing_book_id uuid;
  inserted_book uuid;
  is_archived boolean;
begin
  if owner_id is null then
    raise exception 'Acesso restrito à conta.' using errcode = '42501';
  end if;

  if book is not null then
    if previous_cycle_id is not null then
      raise exception 'O cadastro inicial não tem ciclo anterior.' using errcode = '22023';
    end if;
    book_values := jsonb_populate_record(null::public.library_books, book);
    insert into public.library_books (user_id, id, title, subtitle, authors, cover_url, isbn, publisher,
      publication_year, pages, audio_minutes, category, tags, language, format, favorite, owned)
    values (owner_id, book_id, book_values.title, book_values.subtitle, coalesce(book_values.authors, '{}'),
      book_values.cover_url, book_values.isbn, book_values.publisher, book_values.publication_year,
      book_values.pages, book_values.audio_minutes, book_values.category, coalesce(book_values.tags, '{}'), book_values.language,
      book_values.format, coalesce(book_values.favorite, false), coalesce(book_values.owned, false))
    on conflict (user_id, id) do nothing returning id into inserted_book;
  end if;

  select b.archived_at is not null into is_archived from public.library_books b
  where b.user_id = owner_id and b.id = book_id for update;
  if not found then
    raise exception 'Obra indisponível.' using errcode = 'P0002';
  end if;

  select c.book_id into existing_book_id from public.library_cycles c
  where c.user_id = owner_id and c.id = cycle_id;
  if found then
    if existing_book_id = book_id then return cycle_id; end if;
    raise exception 'Identificador já usado em outra obra.' using errcode = '23505';
  end if;

  if is_archived then
    raise exception 'Restaure a obra para iniciar uma releitura.' using errcode = '22023';
  end if;

  select c.* into latest from public.library_cycles c
  where c.user_id = owner_id and c.book_id = ritmo_add_library_cycle.book_id
  order by c.cycle_number desc limit 1 for update;
  if (book is not null and inserted_book is null)
    or (book is null and (previous_cycle_id is null or latest.id is distinct from previous_cycle_id
      or latest.status not in ('completed', 'abandoned'))) then
    raise exception 'A obra ou o ciclo mudou. Atualize a Biblioteca e tente novamente.' using errcode = '40001';
  end if;

  cycle_values := jsonb_populate_record(null::public.library_cycles, cycle);
  insert into public.library_cycles (user_id, id, book_id, cycle_number, status, started_on,
    completion_precision, completed_on, completed_year, position, rating, notes)
  values (owner_id, cycle_id, book_id, coalesce(latest.cycle_number, 0) + 1, cycle_values.status,
    cycle_values.started_on, cycle_values.completion_precision, cycle_values.completed_on,
    cycle_values.completed_year, cycle_values.position, cycle_values.rating, cycle_values.notes);
  return cycle_id;
end;
$$;

alter table public.library_cycles add unique (user_id, book_id, id);

create table public.library_sessions (
  user_id uuid not null,
  id uuid not null,
  book_id uuid not null,
  cycle_id uuid not null,
  read_on date not null check (read_on between date '0001-01-01' and date '9999-12-31'),
  unit text not null check (unit in ('pages', 'minutes', 'percent')),
  start_position integer not null check (start_position >= 0),
  end_position integer not null check (
    end_position >= start_position and end_position <= case when unit = 'percent' then 100 else 1000000 end
  ),
  duration_minutes integer not null check (duration_minutes between 1 and 1440),
  notes text check (char_length(notes) <= 4000),
  primary key (user_id, id),
  foreign key (user_id, book_id, cycle_id) references public.library_cycles (user_id, book_id, id) on delete cascade
);
create index library_sessions_by_cycle on public.library_sessions (user_id, book_id, cycle_id, read_on desc);

create table public.library_goals (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year integer not null check (year between 1 and 9999),
  books integer check (books between 1 and 1000000),
  pages integer check (pages between 1 and 1000000),
  hours numeric check (hours between 0.1 and 24 * date_part('doy', make_date(year, 12, 31)) and hours = round(hours, 1)),
  days integer check (days between 1 and date_part('doy', make_date(year, 12, 31))),
  version integer not null default 1,
  primary key (user_id, year)
);

alter table public.library_sessions enable row level security;
alter table public.library_goals enable row level security;
revoke all on public.library_sessions, public.library_goals from public, anon, authenticated;
grant select on public.library_sessions, public.library_goals to authenticated;
grant insert (year, books, pages, hours, days), update (books, pages, hours, days)
  on public.library_goals to authenticated;
create policy own_library_sessions on public.library_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy own_library_goals on public.library_goals for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger library_goal_version before update on public.library_goals
  for each row execute function ritmo_private.bump_library_version();

create function public.ritmo_add_library_session(
  book_id uuid, cycle_id uuid, session_id uuid, expected_version integer, entry jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  work public.library_books;
  reading public.library_cycles;
  session_values public.library_sessions;
  saved public.library_sessions;
begin
  if owner_id is null then
    raise exception 'Acesso restrito à conta.' using errcode = '42501';
  end if;

  select b.* into work from public.library_books b
  where (b.user_id, b.id) = (owner_id, book_id) for update;
  if not found then
    raise exception 'Obra indisponível.' using errcode = 'P0002';
  end if;

  select s.* into saved from public.library_sessions s where (s.user_id, s.id) = (owner_id, session_id);
  if found then
    if (saved.book_id, saved.cycle_id) = (book_id, cycle_id) then return session_id; end if;
    raise exception 'Identificador já usado em outro ciclo.' using errcode = '23505';
  end if;

  select c.* into reading from public.library_cycles c
  where (c.user_id, c.book_id, c.id) = (owner_id, ritmo_add_library_session.book_id, cycle_id) for update;
  if not found or work.archived_at is not null then
    raise exception 'Ciclo indisponível.' using errcode = 'P0002';
  end if;
  if reading.version is distinct from expected_version then
    raise exception 'O ciclo mudou. Atualize a Biblioteca e tente novamente.' using errcode = '40001';
  end if;

  session_values := jsonb_populate_record(null::public.library_sessions, entry);
  if (work.format is not distinct from 'audiobook') is distinct from (session_values.unit in ('minutes', 'percent'))
    or (session_values.unit = 'minutes' and session_values.end_position > work.audio_minutes)
    or session_values.read_on > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Confira a data e a unidade de progresso.' using errcode = '22023';
  end if;

  insert into public.library_sessions (user_id, id, book_id, cycle_id, read_on, unit,
    start_position, end_position, duration_minutes, notes)
  values (owner_id, session_id, book_id, cycle_id, session_values.read_on, session_values.unit,
    session_values.start_position, session_values.end_position, session_values.duration_minutes, session_values.notes);

  if not exists (
    select 1 from public.library_sessions s
    where (s.user_id, s.book_id, s.cycle_id) = (owner_id, ritmo_add_library_session.book_id, ritmo_add_library_session.cycle_id)
      and s.read_on > session_values.read_on
  ) then
    update public.library_cycles c set
      position = case when session_values.unit = 'pages' then session_values.end_position else c.position end,
      audio_unit = case when session_values.unit = 'pages' then c.audio_unit else session_values.unit end,
      audio_position = case when session_values.unit = 'pages' then c.audio_position else session_values.end_position end
    where (c.user_id, c.id) = (owner_id, cycle_id);
  end if;
  return session_id;
end;
$$;

revoke all on function public.ritmo_add_library_session(uuid, uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.ritmo_add_library_session(uuid, uuid, uuid, integer, jsonb) to authenticated;

commit;
