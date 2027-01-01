begin;

alter table public.library_cycles
  add column summary text check (char_length(summary) <= 4000),
  add column lessons text check (char_length(lessons) <= 4000),
  add column excerpts text check (char_length(excerpts) <= 4000),
  add column reflections text check (char_length(reflections) <= 4000),
  add column ideas text check (char_length(ideas) <= 4000),
  add column page_refs text check (char_length(page_refs) <= 4000);
grant update (summary, lessons, excerpts, reflections, ideas, page_refs) on public.library_cycles to authenticated;

create view public.library_achievements with (security_invoker = true) as
  select c.id, b.title, c.cycle_number, c.completed_on,
    coalesce(c.completed_year, extract(year from c.completed_on)::integer) as year
  from public.library_cycles c join public.library_books b on (b.user_id,b.id) = (c.user_id,c.book_id)
  where c.status = 'completed' and c.completion_precision in ('day','year');
grant select on public.library_achievements to authenticated;

alter table public.tasks add unique (user_id, id);
create table public.library_task_links (
  user_id uuid not null default auth.uid(),
  task_id uuid not null,
  book_id uuid not null,
  primary key (user_id, task_id),
  foreign key (user_id, task_id) references public.tasks(user_id, id) on delete cascade,
  foreign key (user_id, book_id) references public.library_books(user_id, id) on delete cascade
);
create index library_links_by_book on public.library_task_links(user_id, book_id);
alter table public.library_task_links enable row level security;
revoke all on public.library_task_links from public, anon, authenticated;
grant select, delete, insert(task_id, book_id), update(book_id) on public.library_task_links to authenticated;
create policy own_library_links on public.library_task_links for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (
    select from public.tasks t where t.id = task_id and t.status = 'open'
  ));

alter table public.library_sessions add column task_id uuid,
  add unique(user_id, task_id),
  add foreign key (user_id, task_id) references public.tasks(user_id, id) on delete set null (task_id);

create function public.ritmo_task_reading(source_task uuid, book_id uuid, cycle_id uuid, expected_version integer, entry jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
begin
  perform 1 from public.tasks t join public.library_task_links l on (t.user_id,t.id) = (l.user_id,l.task_id)
    where (t.user_id,t.id,l.book_id) = (owner_id,source_task,ritmo_task_reading.book_id)
      and t.status = 'completed' for update;
  if not found then
    raise exception 'Vínculo indisponível.' using errcode = 'P0002';
  end if;
  -- A tarefa fornece o UUID estável inclusive após perda da resposta.
  if exists (select from public.library_sessions s where s.user_id = owner_id and s.id = source_task
    and s.task_id is distinct from source_task) then
    raise exception 'Identificador em uso.' using errcode = '23505';
  end if;
  perform public.ritmo_add_library_session(book_id, cycle_id, source_task, expected_version, entry);
  update public.library_sessions s set task_id = source_task
    where s.user_id = owner_id and s.id = source_task and s.task_id is null;
  return source_task;
end;
$$;
revoke all on function public.ritmo_task_reading(uuid,uuid,uuid,integer,jsonb) from public, anon;
grant execute on function public.ritmo_task_reading(uuid,uuid,uuid,integer,jsonb) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library-covers', 'library-covers', false, 2097152, array['image/jpeg','image/png','image/webp']);

create policy own_library_cover on storage.objects for all to authenticated
  using (bucket_id = 'library-covers' and split_part(name,'/',1) = (select auth.uid())::text)
  with check (bucket_id = 'library-covers' and exists (
    select from public.library_books b where b.user_id = (select auth.uid())
      and name = b.user_id::text || '/' || b.id::text
  ));

create view public.library_covers with (security_invoker = true) as
  select id, name, updated_at from storage.objects where bucket_id = 'library-covers';
grant select on public.library_covers to authenticated;

create policy remove_cover_first on public.library_books as restrictive for delete to authenticated
  using (not exists (select from storage.objects o where o.bucket_id = 'library-covers'
    and o.name = library_books.user_id::text || '/' || library_books.id::text));

commit;
