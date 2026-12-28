begin;

alter table public.tasks
  add column effort_level smallint check (effort_level between 1 and 8);

create function ritmo_private.task_completion_half_points(task_priority integer, effort_level integer, early boolean)
returns integer language sql immutable set search_path = '' as $$
  select (5 - task_priority) * case when early then 3 else 2 end + 2 * coalesce(effort_level, 0)
$$;

drop function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid, uuid);

create function public.ritmo_task(
  action text, task_id uuid, expected_version integer default null,
  task_title text default null, task_priority integer default null,
  task_date date default null, task_time time default null,
  task_project_id uuid default null, task_category_id uuid default null,
  task_project_milestone_id uuid default null, task_effort_level integer default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  task public.tasks%rowtype;
  is_early boolean;
  linked_project uuid;
  project_archived boolean;
  project_status text;
begin
  if actor is null then raise exception 'Entre na sua conta.'; end if;
  if action is null or action not in ('create', 'edit', 'complete', 'reschedule', 'cancel', 'categorize', 'move') then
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
    if action = 'create' and task_project_id is not null then
      if task_date is not null or task_priority is not null then
        raise exception 'Cadastre a tarefa do projeto e use Refinar para definir a data e a prioridade.';
      end if;
    elsif task_priority is null or task_priority not between 1 and 4 then
      raise exception 'Escolha uma prioridade entre P1 e P4.';
    end if;
    if task_effort_level not between (case when action = 'edit' then 0 else 1 end) and 8 then
      raise exception 'Escolha um esforço entre E1 e E8.';
    end if;
  end if;

  if action = 'create' then
    if task_project_id is not null then
      select p.archived_at is not null into project_archived
      from public.projects p where p.user_id = actor and p.id = task_project_id for no key update;
      if not found then raise exception 'Projeto indisponível.'; end if;
      if exists (select 1 from public.tasks where id = task_id and user_id = actor and project_id = task_project_id) then
        return;
      end if;
      if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
      select s.status into project_status from public.ritmo_project_state s
      where s.user_id = actor and s.id = task_project_id;
      if project_status = 'canceled' then raise exception 'Este projeto foi cancelado.'; end if;
      if project_status = 'completed' then raise exception 'Este projeto já foi concluído.'; end if;
    end if;

    perform ritmo_private.require_open_project_milestone(actor, task_project_id, task_project_milestone_id);
    insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time, project_id, project_milestone_id, effort_level)
    values (task_id, actor, task_title, task_priority, task_date, task_time, task_project_id, task_project_milestone_id, task_effort_level)
    on conflict (id) do nothing;
    if not found and not exists (
      select 1 from public.tasks where id = task_id and user_id = actor and project_id is not distinct from task_project_id
    ) then
      raise exception 'Não foi possível criar a tarefa.';
    end if;
    return;
  end if;

  -- Lock the project before its task, as in project cancellation and archiving.
  select p.id, p.archived_at is not null into linked_project, project_archived
  from public.projects p
  join public.tasks t on t.user_id = p.user_id and t.project_id = p.id
  where t.id = task_id and t.user_id = actor
  for no key update of p;
  select * into task from public.tasks where id = task_id and user_id = actor
    and project_id is not distinct from linked_project for update;
  if not found then raise exception 'Tarefa indisponível.'; end if;
  if (action = 'complete' and task.status = 'completed') or (action = 'cancel' and task.status = 'canceled') then
    return;
  end if;
  if action = 'move' and task.project_id is not null and task.status = 'open'
    and task.project_milestone_id is not distinct from task_project_milestone_id then
    return;
  end if;
  if project_archived then raise exception 'Desengavete o projeto para fazer alterações.'; end if;
  if task.status <> 'open' or task.version is distinct from expected_version then
    raise exception 'Esta tarefa foi alterada. Atualize a lista e tente novamente.';
  end if;

  case action
    when 'edit' then
      if task.scheduled_on < today then raise exception 'Reagende ou cancele a tarefa atrasada.'; end if;
      if (task.scheduled_on is not null or task.project_id is not null) and task_date is null then
        raise exception 'Informe uma data.';
      end if;
      update public.tasks set title = task_title,
        priority = case when task.priority = 0 then 0 else task_priority end,
        effort_level = nullif(coalesce(task_effort_level, task.effort_level), 0),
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
      values (task.id, actor, 'completed', today, task.title,
        ritmo_private.task_completion_half_points(task.priority, task.effort_level, is_early), is_early);
    when 'categorize' then
      if task.project_id is not null then raise exception 'A tarefa usa a categoria do projeto.'; end if;
      update public.tasks set category_id = task_category_id, version = version + 1 where id = task.id;
    when 'move' then
      if task.project_id is null then raise exception 'A tarefa precisa pertencer a um projeto.'; end if;
      perform ritmo_private.require_open_project_milestone(actor, task.project_id, task_project_milestone_id);
      update public.tasks set project_milestone_id = task_project_milestone_id, version = version + 1 where id = task.id;
  end case;

  if task.project_id is not null and action in ('complete', 'cancel') then
    perform ritmo_private.record_milestone_project_completion(actor, task.project_id);
  end if;
exception
  when foreign_key_violation then
    raise exception 'Categoria indisponível.';
end
$$;

revoke execute on function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.ritmo_task(text, uuid, integer, text, integer, date, time, uuid, uuid, uuid, integer) to authenticated;

create or replace function public.ritmo_create_tasks(tasks jsonb) returns uuid[]
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  item jsonb;
  item_id uuid;
  item_title text;
  item_priority integer;
  item_effort_level numeric;
  item_date date;
  item_time time;
  item_status text;
  item_number integer;
  ids uuid[] := '{}';
begin
  if actor is null then
    raise sqlstate '28000' using message = 'Entre na sua conta.';
  end if;
  if jsonb_typeof(tasks) is distinct from 'array' then
    raise invalid_parameter_value using message = 'Envie uma lista de tarefas.';
  end if;
  if jsonb_array_length(tasks) not between 1 and 100 then
    raise invalid_parameter_value using message = 'Envie de 1 a 100 tarefas por lote.';
  end if;

  for item, item_number in select value, ordinality from jsonb_array_elements(tasks) with ordinality loop
    if jsonb_typeof(item) is distinct from 'object' then
      raise invalid_parameter_value using message = format('A tarefa %s deve ser um objeto.', item_number);
    end if;
    item_status := coalesce(item->>'status', 'open');
    if item - array['id', 'title', 'priority', 'effort_level', 'scheduled_on', 'scheduled_time', 'status'] <> '{}'::jsonb
      or jsonb_typeof(item->'title') is distinct from 'string'
      or coalesce(jsonb_typeof(item->'id'), 'null') not in ('string', 'null')
      or coalesce(jsonb_typeof(item->'priority'), 'null') not in ('number', 'null')
      or coalesce(jsonb_typeof(item->'effort_level'), 'null') not in ('number', 'null')
      or item->>'scheduled_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or item->>'scheduled_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
      or item_status not in ('open', 'completed') then
      raise invalid_parameter_value using message = format('A tarefa %s tem campos inválidos.', item_number);
    end if;

    item_id := coalesce((item->>'id')::uuid, gen_random_uuid());
    item_title := btrim(item->>'title');
    item_priority := coalesce((item->>'priority')::integer, 4);
    item_effort_level := (item->>'effort_level')::numeric;
    if item_effort_level not between 1 and 8 or item_effort_level <> trunc(item_effort_level) then
      raise invalid_parameter_value using message = format('Tarefa %s. Escolha um esforço entre E1 e E8.', item_number);
    end if;
    item_date := (item->>'scheduled_on')::date;
    item_time := (item->>'scheduled_time')::time;
    if item_id = any(ids) then
      raise invalid_parameter_value using message = format('A tarefa %s tem um ID repetido no lote.', item_number);
    end if;

    -- A retry can include a task whose original scheduling date has already passed.
    if not exists (select 1 from public.tasks t where t.id = item_id and t.user_id = actor) then
      if item_status = 'open' then
        perform public.ritmo_task('create', item_id, task_title => item_title,
          task_priority => item_priority, task_date => item_date, task_time => item_time, task_effort_level => item_effort_level::integer);
      else
        if item_date is null or item_date > today then
          raise exception 'Informe uma data de hoje ou anterior para a tarefa concluída.';
        end if;
        if char_length(item_title) > 160 or item_title !~ '[^[:space:]]' then
          raise exception 'Informe um título de até 160 caracteres.';
        end if;
        if item_priority not between 1 and 4 then
          raise exception 'Escolha uma prioridade entre P1 e P4.';
        end if;

        insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time, status, effort_level)
        values (item_id, actor, item_title, item_priority, item_date, item_time, item_status, item_effort_level::integer)
        on conflict (id) do nothing;

        if found then
          insert into public.score_events (task_id, user_id, kind, day, title, half_points)
          values (item_id, actor, 'completed', item_date, item_title,
            ritmo_private.task_completion_half_points(item_priority, item_effort_level::integer, false));
        elsif not exists (select 1 from public.tasks t where t.id = item_id and t.user_id = actor) then
          raise exception 'Não foi possível criar a tarefa.';
        end if;
      end if;
    end if;
    ids := array_append(ids, item_id);
  end loop;
  return ids;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
    raise invalid_parameter_value using message = format('A tarefa %s tem campos inválidos.', item_number);
  when raise_exception then
    raise invalid_parameter_value using message = format('Tarefa %s. %s', item_number, sqlerrm);
end
$$;

commit;
