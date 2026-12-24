begin;

create or replace function public.ritmo_task(
  action text, task_id uuid, expected_version integer default null,
  task_title text default null, task_priority integer default null,
  task_date date default null, task_time time default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  task public.tasks%rowtype;
  is_early boolean;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if action is null or action not in ('create', 'edit', 'complete', 'reschedule', 'cancel') then
    raise exception 'Ação inválida.';
  end if;
  if task_date is not null and (not isfinite(task_date) or task_date < today or task_date > date '9999-12-31') then
    raise exception 'Escolha uma data a partir de hoje.';
  end if;
  if task_time is not null and (task_date is null or task_time >= time '24:00') then
    raise exception 'Informe uma data e um horário válido.';
  end if;

  if action in ('create', 'edit') then
    task_title := btrim(task_title);
    if task_title is null or char_length(task_title) > 160 or task_title !~ '[^[:space:]]' then
      raise exception 'Informe um título de até 160 caracteres.';
    end if;
    if task_priority is null or task_priority not between 1 and 4 then
      raise exception 'Escolha uma prioridade entre P1 e P4.';
    end if;
  end if;

  if action = 'create' then
    insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time)
    values (task_id, actor, task_title, task_priority, task_date, task_time)
    on conflict (id) do nothing;
    if not found and not exists (select 1 from public.tasks where id = task_id and user_id = actor) then
      raise exception 'Não foi possível criar a tarefa.';
    end if;
    return;
  end if;

  select * into task from public.tasks where id = task_id and user_id = actor for update;
  if not found then raise exception 'Tarefa indisponível.'; end if;
  if (action = 'complete' and task.status = 'completed') or (action = 'cancel' and task.status = 'canceled') then
    return;
  end if;
  if task.status <> 'open' or task.version is distinct from expected_version then
    raise exception 'Esta tarefa foi alterada. Atualize a lista e tente novamente.';
  end if;

  case action
    when 'edit' then
      if task.scheduled_on < today then raise exception 'Reagende ou cancele a tarefa atrasada.'; end if;
      if task.scheduled_on is not null and task_date is null then raise exception 'Informe uma data.'; end if;
      update public.tasks set title = task_title,
        priority = case when task.priority = 0 then 0 else task_priority end,
        scheduled_on = task_date, scheduled_time = task_time, version = version + 1
      where id = task.id;
      if task.scheduled_on is null and task_date is not null then
        insert into public.score_events (task_id, user_id, kind, day, title, half_points)
        values (task.id, actor, 'refined', today, task_title, 2);
      end if;
    when 'reschedule' then
      if task.scheduled_on is null or task.scheduled_on >= today or task_date is null then
        raise exception 'Escolha uma nova data para a tarefa atrasada.';
      end if;
      update public.tasks set priority = 0, scheduled_on = task_date,
        scheduled_time = task_time, version = version + 1 where id = task.id;
    when 'cancel' then
      update public.tasks set status = 'canceled', version = version + 1 where id = task.id;
    when 'complete' then
      if task.scheduled_on is null or task.scheduled_on not between today and today + 1 then
        raise exception 'Só é possível concluir tarefas de hoje ou de amanhã.';
      end if;
      is_early := task.scheduled_on = today + 1;
      update public.tasks set status = 'completed', version = version + 1 where id = task.id;
      insert into public.score_events (task_id, user_id, kind, day, title, half_points, early)
      values (task.id, actor, 'completed', today, task.title, (5 - task.priority) * case when is_early then 3 else 2 end, is_early);
  end case;
end
$$;

commit;
