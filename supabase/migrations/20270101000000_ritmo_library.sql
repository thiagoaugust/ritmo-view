begin;

create table public.library_books (
  user_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null check (char_length(title) <= 240 and title ~ '[^[:space:]]'),
  subtitle text check (char_length(subtitle) <= 240),
  authors text[] not null default '{}' check (
    cardinality(authors) <= 30 and array_position(authors, null) is null
    and char_length(array_to_string(authors, ',')) <= 2000
  ),
  cover_url text check (char_length(cover_url) <= 2048 and cover_url ~ '^https://[^[:space:]]+$'),
  isbn text check (char_length(isbn) <= 32),
  publisher text check (char_length(publisher) <= 160),
  publication_year integer check (publication_year between 1 and 9999),
  pages integer check (pages between 1 and 1000000),
  category text check (char_length(category) <= 120),
  tags text[] not null default '{}' check (
    cardinality(tags) <= 30 and array_position(tags, null) is null
    and char_length(array_to_string(tags, ',')) <= 1000
  ),
  language text check (char_length(language) <= 80),
  format text check (format in ('physical', 'ebook', 'audiobook', 'comic')),
  favorite boolean not null default false,
  owned boolean not null default false,
  archived_at timestamptz check (isfinite(archived_at)),
  created_at timestamptz not null default now(),
  version integer not null default 1,
  primary key (user_id, id)
);

create table public.library_cycles (
  user_id uuid not null,
  id uuid not null,
  book_id uuid not null,
  cycle_number integer not null check (cycle_number > 0),
  status text not null check (status in ('want', 'reading', 'paused', 'completed', 'abandoned')),
  started_on date check (started_on between date '0001-01-01' and date '9999-12-31'),
  completion_precision text check (completion_precision in ('day', 'year', 'unknown')),
  completed_on date check (completed_on between date '0001-01-01' and date '9999-12-31'),
  completed_year integer check (completed_year between 1 and 9999),
  position integer check (position between 0 and 1000000),
  rating integer check (rating between 1 and 5),
  notes text check (char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  version integer not null default 1,
  primary key (user_id, id),
  unique (user_id, book_id, cycle_number),
  foreign key (user_id, book_id) references public.library_books (user_id, id) on delete cascade,
  check ((status = 'completed') = (completion_precision is not null)),
  check ((completed_on is not null) = coalesce(completion_precision = 'day', false)),
  check ((completed_year is not null) = coalesce(completion_precision = 'year', false)),
  check (completed_on >= started_on),
  check (completed_year >= extract(year from started_on))
);

alter table public.library_books enable row level security;
alter table public.library_cycles enable row level security;
revoke all on public.library_books, public.library_cycles from public, anon, authenticated;
grant select on public.library_books, public.library_cycles to authenticated;
grant delete on public.library_books to authenticated;
grant update (title, subtitle, authors, cover_url, isbn, publisher, publication_year, pages, category,
  tags, language, format, favorite, owned, archived_at) on public.library_books to authenticated;
grant update (status, started_on, completion_precision, completed_on, completed_year,
  position, rating, notes) on public.library_cycles to authenticated;

create policy own_library_books on public.library_books for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_library_cycles on public.library_cycles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function ritmo_private.bump_library_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;

revoke all on function ritmo_private.bump_library_version() from public, anon, authenticated;

create trigger library_book_version before update on public.library_books
  for each row execute function ritmo_private.bump_library_version();
create trigger library_cycle_version before update on public.library_cycles
  for each row execute function ritmo_private.bump_library_version();

create function public.ritmo_add_library_cycle(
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
      publication_year, pages, category, tags, language, format, favorite, owned)
    values (owner_id, book_id, book_values.title, book_values.subtitle, coalesce(book_values.authors, '{}'),
      book_values.cover_url, book_values.isbn, book_values.publisher, book_values.publication_year,
      book_values.pages, book_values.category, coalesce(book_values.tags, '{}'), book_values.language,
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

revoke all on function public.ritmo_add_library_cycle(uuid, uuid, jsonb, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.ritmo_add_library_cycle(uuid, uuid, jsonb, jsonb, uuid) to authenticated;

commit;
