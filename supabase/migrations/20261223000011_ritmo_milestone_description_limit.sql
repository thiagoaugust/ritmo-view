begin;

create function ritmo_private.check_milestone_description() returns trigger
language plpgsql set search_path = '' as $$
begin
  if char_length(new.description) > 4000
    and (tg_op = 'INSERT' or new.description is distinct from old.description) then
    raise check_violation using message = 'A descrição deve ter até 4000 caracteres.';
  end if;
  return new;
end
$$;

-- Preserve existing descriptions while enforcing the limit on new or changed text.
create trigger check_milestone_description before insert or update of description on public.milestones
for each row execute function ritmo_private.check_milestone_description();

commit;
