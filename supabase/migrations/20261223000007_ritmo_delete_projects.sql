begin;

alter table public.tasks
  drop constraint tasks_user_id_project_id_fkey,
  add constraint tasks_user_id_project_id_fkey
    foreign key (user_id, project_id) references public.projects (user_id, id) on delete cascade;

create function public.ritmo_delete_project(project_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  delete from public.projects p where p.user_id = actor and p.id = project_id;
end
$$;

revoke execute on function public.ritmo_delete_project(uuid) from public, anon, authenticated;
grant execute on function public.ritmo_delete_project(uuid) to authenticated;

commit;
