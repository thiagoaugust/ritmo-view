begin;

create schema ritmo_private;
revoke all on schema ritmo_private from public, anon, authenticated;

create table ritmo_private.task_quotas (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null,
  expires_at timestamptz not null,
  used integer not null,
  primary key (user_id, bucket)
);

create function ritmo_private.charge_task_quota(actor uuid, quota_bucket text, quota_limit integer, quota_window interval)
returns void language plpgsql set search_path = '' as $$
declare
  attempted_at timestamptz := statement_timestamp();
  retry_after integer;
begin
  insert into ritmo_private.task_quotas as quota (user_id, bucket, expires_at, used)
  values (actor, quota_bucket, attempted_at + quota_window, 1)
  on conflict (user_id, bucket) do update
  set used = case when quota.expires_at <= attempted_at then 1 else quota.used + 1 end,
      expires_at = case when quota.expires_at <= attempted_at then excluded.expires_at else quota.expires_at end
  where quota.expires_at <= attempted_at or quota.used < quota_limit;

  if not found then
    select greatest(1, ceil(extract(epoch from expires_at - attempted_at))::integer) into retry_after
    from ritmo_private.task_quotas where user_id = actor and bucket = quota_bucket;
    raise sqlstate 'PT429' using message = 'Limite de criação de tarefas atingido.', detail = retry_after::text;
  end if;
end
$$;

create function public.ritmo_reserve_task_import() returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null then
    raise sqlstate '28000' using message = 'Entre na sua conta.';
  end if;
  perform ritmo_private.charge_task_quota(actor, 'import_requests', 12, interval '1 minute');
end
$$;

revoke execute on function public.ritmo_reserve_task_import() from public, anon, authenticated;
grant execute on function public.ritmo_reserve_task_import() to authenticated;

create function ritmo_private.charge_created_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform ritmo_private.charge_task_quota(new.user_id, 'created_tasks', 1000, interval '24 hours');
  return null;
end
$$;

-- Charge only inserted rows so idempotent retries and rolled-back batches do not use the quota.
create trigger charge_created_task after insert on public.tasks
for each row execute function ritmo_private.charge_created_task();

commit;
