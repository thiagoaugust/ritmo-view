begin;

create function public.ritmo_delete_completed_task(task_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;

  -- Deleting a completion can change the project status.
  perform 1 from public.projects p
  join public.tasks t on t.user_id = p.user_id and t.project_id = p.id
  where t.id = task_id and t.user_id = actor and t.status = 'completed'
  for no key update of p;

  delete from public.tasks t where t.user_id = actor and t.id = task_id and t.status = 'completed';
end
$$;

revoke execute on function public.ritmo_delete_completed_task(uuid) from public, anon, authenticated;
grant execute on function public.ritmo_delete_completed_task(uuid) to authenticated;

commit;
