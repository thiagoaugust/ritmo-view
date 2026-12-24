begin;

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
    if item - array['id', 'title', 'priority', 'scheduled_on', 'scheduled_time', 'status'] <> '{}'::jsonb
      or jsonb_typeof(item->'title') is distinct from 'string'
      or coalesce(jsonb_typeof(item->'id'), 'null') not in ('string', 'null')
      or coalesce(jsonb_typeof(item->'priority'), 'null') not in ('number', 'null')
      or item->>'scheduled_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or item->>'scheduled_time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
      or item_status not in ('open', 'completed') then
      raise invalid_parameter_value using message = format('A tarefa %s tem campos inválidos.', item_number);
    end if;

    item_id := coalesce((item->>'id')::uuid, gen_random_uuid());
    item_title := btrim(item->>'title');
    item_priority := coalesce((item->>'priority')::integer, 4);
    item_date := (item->>'scheduled_on')::date;
    item_time := (item->>'scheduled_time')::time;
    if item_id = any(ids) then
      raise invalid_parameter_value using message = format('A tarefa %s tem um ID repetido no lote.', item_number);
    end if;

    -- A retry can include a task whose original scheduling date has already passed.
    if not exists (select 1 from public.tasks t where t.id = item_id and t.user_id = actor) then
      if item_status = 'open' then
        perform public.ritmo_task('create', item_id, task_title => item_title,
          task_priority => item_priority, task_date => item_date, task_time => item_time);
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

        insert into public.tasks (id, user_id, title, priority, scheduled_on, scheduled_time, status)
        values (item_id, actor, item_title, item_priority, item_date, item_time, item_status)
        on conflict (id) do nothing;

        if found then
          insert into public.score_events (task_id, user_id, kind, day, title, half_points)
          values (item_id, actor, 'completed', item_date, item_title, (5 - item_priority) * 2);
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

revoke execute on function public.ritmo_create_tasks(jsonb) from public, anon;
grant execute on function public.ritmo_create_tasks(jsonb) to authenticated;

commit;
