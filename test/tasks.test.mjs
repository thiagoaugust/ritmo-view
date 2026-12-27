import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("tarefas e pontuação ficam consistentes e isoladas por conta", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = randomUUID();
  const other = randomUUID();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `);
  await db.query("insert into auth.users values ($1), ($2)", [owner, other]);
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000000_ritmo.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000001_ritmo_create_tasks.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000002_ritmo_cancel_open_tasks.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000003_ritmo_import_completed_tasks.sql", import.meta.url), "utf8"));
  const [{ today, yesterday, tomorrow, future }] = (await db.query(`
    select day::text as today, (day-1)::text as yesterday, (day+1)::text as tomorrow,
      (day+2)::text as future from (select (now() at time zone 'America/Sao_Paulo')::date as day) d
  `)).rows;
  const overdue = randomUUID();
  const abandoned = randomUUID();
  await db.query("insert into public.tasks (id, user_id, title, scheduled_on) values ($1, $3, 'Atrasada', $4), ($2, $3, 'Dispensável', $4)",
    [overdue, abandoned, owner, yesterday]);
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000004_ritmo_projects.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000005_ritmo_milestones.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000006_ritmo_cancel_projects.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000007_ritmo_delete_projects.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000008_ritmo_delete_completed_tasks.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000009_ritmo_project_status_on_schedule.sql", import.meta.url), "utf8"));
  const legacyMilestone = randomUUID();
  const legacyDescription = "a".repeat(4001);
  await db.query(`
    insert into public.milestones (user_id, id, title, occurred_on, sentiment, description)
    values ($1, $2, 'Marco antigo', '2020-01-01', 'good', $3)
  `, [owner, legacyMilestone, legacyDescription]);
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000010_ritmo_task_quotas.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000011_ritmo_milestone_description_limit.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000012_ritmo_project_completion_dates.sql", import.meta.url), "utf8"));
  await db.exec("set role authenticated");
  const actAs = (user) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  const write = (action, id, version = null, title = null, priority = null, date = null, time = null) =>
    db.query("select public.ritmo_task($1, $2, $3, $4, $5, $6, $7)", [action, id, version, title, priority, date, time]);
  const read = async () => (await db.query("select public.ritmo_snapshot() as data")).rows[0].data;
  await actAs(owner);

  await t.test("refina e adianta uma P2 por 5,5 pontos, sem duplicação", async () => {
    const id = randomUUID();
    await write("create", id, null, "Relatório", 2);
    await write("create", id, null, "Relatório", 2);
    assert.equal((await read()).tasks.filter((task) => task.id === id).length, 1);
    await assert.rejects(write("complete", id, 1), /hoje ou de amanhã/);
    await write("edit", id, 1, "Relatório", 2, tomorrow, "09:00");
    await assert.rejects(write("edit", id, 1, "Versão antiga", 2, today), /foi alterada/);
    await write("complete", id, 2);
    await write("complete", id, 2);
    const snapshot = await read();
    assert.equal(snapshot.today, today);
    assert.equal(snapshot.tasks.some((task) => task.id === id), false);
    assert.deepEqual(snapshot.scores.filter((event) => event.task_id === id).map(({ kind, half_points, early }) =>
      [kind, half_points, early]), [["refined", 2, false], ["completed", 9, true]]);
  });

  await t.test("faz P0 ao reagendar, preserva o horário e cancela sem pontos", async () => {
    await assert.rejects(write("complete", overdue, 1), /hoje ou de amanhã/);
    await write("reschedule", overdue, 1, null, null, today, "10:00");
    await write("cancel", abandoned, 1);
    await write("cancel", abandoned, 1);
    const snapshot = await read();
    assert.equal(snapshot.tasks.some((task) => task.id === abandoned), false);
    assert.equal(snapshot.scores.some((event) => event.task_id === abandoned), false);
    const rescheduled = snapshot.tasks.find((task) => task.id === overdue);
    assert.equal(rescheduled.priority, 0);
    assert.equal(rescheduled.scheduled_on, today);
    assert.equal(rescheduled.scheduled_time, "10:00:00");
    await write("complete", overdue, 2);
    assert.equal((await read()).scores.find((event) => event.task_id === overdue).half_points, 10);
  });

  await t.test("cancela tarefas abertas com ou sem data", async () => {
    for (const date of [null, today, tomorrow, future]) {
      const id = randomUUID();
      await write("create", id, null, "Para cancelar", 4, date);
      await assert.rejects(write("cancel", id, 2), /foi alterada/);
      await write("cancel", id, 1);
      await write("cancel", id, 1);
      const { tasks, scores } = await read();
      assert.equal(tasks.some((task) => task.id === id), false);
      assert.equal(scores.some((event) => event.task_id === id), false);
    }
  });

  await t.test("impede P0 manual, escrita direta e acesso a tarefas de outra conta", async () => {
    const id = randomUUID();
    await assert.rejects(write("create", id, null, "\t", 4), /Informe um título/);
    await assert.rejects(write("create", id, null, "Urgente", 0, today), /prioridade entre P1 e P4/);
    await write("create", id, null, "Futura", 4, future);
    await assert.rejects(write("complete", id, 1), /hoje ou de amanhã/);
    await assert.rejects(db.exec("update public.tasks set priority = 0"), /permission denied/);
    await assert.rejects(db.exec("delete from public.score_events"), /permission denied/);
    await actAs(other);
    const snapshot = await read();
    assert.deepEqual(snapshot.tasks, []);
    assert.deepEqual(snapshot.scores, []);
    await assert.rejects(write("edit", id, 1, "Invasível", 1, today), /Tarefa indisponível/);
    await assert.rejects(write("cancel", id, 1), /Tarefa indisponível/);
    await db.exec("set role anon");
    await assert.rejects(db.exec("select public.ritmo_snapshot()"), /permission denied/);
  });

  await t.test("cria lotes atômicos com reenvio e isolamento por conta", async () => {
    const createTasks = async (tasks) => (await db.query("select public.ritmo_create_tasks($1) as ids", [JSON.stringify(tasks)])).rows[0].ids;
    await db.exec("set role anon");
    await assert.rejects(createTasks([{ title: "Sem sessão" }]), /permission denied/);
    await db.exec("set role authenticated");
    await actAs(owner);

    const id = randomUUID();
    const rollbackId = randomUUID();
    await assert.rejects(createTasks([{ title: "Será revertida", id: rollbackId }, { title: "Inválida", scheduled_on: yesterday }]), /data a partir de hoje/);
    await assert.rejects(createTasks([{ title: "Data inválida", scheduled_on: "2026-02-30" }]), { code: "22023", message: /tarefa 1 tem campos inválidos/ });
    await assert.rejects(createTasks([]), /1 a 100/);
    await assert.rejects(createTasks(Array.from({ length: 101 }, () => ({ title: "Em excesso" }))), /1 a 100/);
    await assert.rejects(createTasks([{ id: rollbackId, title: "A" }, { id: rollbackId, title: "B" }]), /ID repetido no lote/);
    assert.equal((await read()).tasks.some((task) => task.id === rollbackId), false);

    const completedId = randomUUID();
    const [scheduledId, inboxId, importedId] = await createTasks([
      { id, title: " Planejar a semana ", priority: 2, scheduled_on: tomorrow, scheduled_time: "09:00" },
      { title: "Revisar anotações" },
      { id: completedId, title: " Organizar arquivos ", priority: 2, scheduled_on: yesterday, scheduled_time: "10:30", status: "completed" },
    ]);
    assert.equal(scheduledId, id);
    assert.equal(importedId, completedId);
    assert.deepEqual(await createTasks([{ id, title: "Reenvio", scheduled_on: yesterday }, { id: inboxId, title: "Reenvio" }]), [id, inboxId]);
    assert.deepEqual(await createTasks([{ id: completedId, title: "Reenvio", scheduled_on: today, status: "completed" }]), [completedId]);
    const { tasks, scores } = await read();
    assert.equal(tasks.some((task) => task.id === completedId), false);
    assert.equal(scores.some((score) => score.task_id === completedId), false);
    assert.deepEqual(tasks.filter((task) => [id, inboxId].includes(task.id)).map((task) =>
      [task.title, task.priority, task.scheduled_on, task.scheduled_time]).sort(), [
      ["Planejar a semana", 2, tomorrow, "09:00:00"], ["Revisar anotações", 4, null, null],
    ]);
    assert.deepEqual((await db.query(
      "select status, scheduled_on::text, scheduled_time::text from public.tasks where id = $1", [completedId],
    )).rows, [{ status: "completed", scheduled_on: yesterday, scheduled_time: "10:30:00" }]);
    assert.deepEqual((await db.query(
      "select kind, day::text, title, half_points, early from public.score_events where task_id = $1", [completedId],
    )).rows, [{ kind: "completed", day: yesterday, title: "Organizar arquivos", half_points: 6, early: false }]);

    for (const scheduled_on of [null, tomorrow]) {
      await assert.rejects(createTasks([{ title: "Concluída", scheduled_on, status: "completed" }]), /data de hoje ou anterior/);
    }
    await assert.rejects(createTasks([{ title: "Status inválido", status: "canceled" }]), /campos inválidos/);
    await assert.rejects(createTasks([
      { id: rollbackId, title: "Conclusão a reverter", scheduled_on: yesterday, status: "completed" },
      { title: "Prioridade inválida", priority: 0, scheduled_on: today, status: "completed" },
    ]), /prioridade entre P1 e P4/);
    assert.deepEqual((await db.query("select id from public.tasks where id = $1", [rollbackId])).rows, []);
    assert.deepEqual((await db.query("select task_id from public.score_events where task_id = $1", [rollbackId])).rows, []);

    await actAs(other);
    await assert.rejects(createTasks([{ title: "Será revertida" }, { id, title: "UUID de outra conta" }]), /Não foi possível criar a tarefa/);
    await assert.rejects(createTasks([
      { id: completedId, title: "UUID de outra conta", scheduled_on: yesterday, status: "completed" },
    ]), /Não foi possível criar a tarefa/);
    assert.deepEqual((await read()).tasks, []);
    await actAs("");
    await assert.rejects(createTasks([{ title: "Sem usuário" }]), /Entre na sua conta/);
  });

  await t.test("agenda a mesma tarefa, encerra o projeto e preserva o histórico", async () => {
    await actAs(owner);
    const category = randomUUID();
    const project = randomUUID();
    const first = randomUUID();
    const second = randomUUID();
    const projectTask = (id) => db.query("select public.ritmo_task('create', $1, task_title => 'Tarefa do projeto', task_project_id => $2)", [id, project]);
    const detail = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data;

    await db.query("select public.ritmo_category('create', $1, ' Curso ')", [category]);
    await assert.rejects(db.query("select public.ritmo_create_project($1, 'Inglês', null)", [project]), /Escolha uma categoria/);
    await db.query("select public.ritmo_create_project($1, 'Inglês', $2)", [project, category]);
    assert.deepEqual((await detail()).projects.find((item) => item.id === project), {
      id: project, title: "Inglês", category_id: category, expected_on: null, completed_on: null, status: "not_started",
    });
    await projectTask(first);
    await write("cancel", first, 1);
    assert.equal((await detail()).projects.find((item) => item.id === project).status, "not_started");
    await projectTask(second);
    await projectTask(second);
    assert.deepEqual((await detail()).tasks.filter((task) => task.project_id === project).map((task) =>
      [task.id, task.scheduled_on, task.priority, task.category_id]), [[second, null, null, null]]);
    await assert.rejects(write("edit", second, 1, "Sem data", 1), /Informe uma data/);
    await assert.rejects(db.query("select public.ritmo_task('categorize', $1, 1, task_category_id => $2)", [second, category]), /categoria do projeto/);
    await write("edit", second, 1, "Refinada", 1, tomorrow);
    const scheduled = await detail();
    assert.equal(scheduled.projects.find((item) => item.id === project).status, "in_progress");
    assert.deepEqual(scheduled.project_history.map(({ status }) => status), ["canceled"]);
    const refined = scheduled.tasks.find((task) => task.id === second);
    assert.deepEqual([refined.project_id, refined.scheduled_on, refined.priority], [project, tomorrow, 1]);

    const last = randomUUID();
    await projectTask(last);
    await write("complete", second, 2);
    await write("complete", second, 2);
    const ongoing = (await detail()).projects.find((item) => item.id === project);
    assert.deepEqual([ongoing.status, ongoing.completed_on], ["in_progress", null]);
    await write("cancel", last, 1);
    const finished = await detail();
    const finishedProject = finished.projects.find((item) => item.id === project);
    assert.deepEqual([finishedProject.status, finishedProject.completed_on], ["completed", today]);
    assert.deepEqual(finished.project_history.map((task) => [task.id, task.status]), [
      [first, "canceled"], [second, "completed"], [last, "canceled"],
    ]);
    assert.equal(finished.tasks.some((task) => task.project_id === project), false);
    assert.deepEqual(finished.scores.filter((event) => event.task_id === second).map((event) => event.kind), ["refined", "completed"]);
    assert.equal(finished.categories.find((item) => item.id === category).in_use, true);
    assert.deepEqual((await read()).project_history, []);
    await assert.rejects(db.query("select public.ritmo_category('delete', $1)", [category]), /vinculada/);
    await projectTask(second);
    await assert.rejects(projectTask(randomUUID()), /projeto já foi concluído/);
    await assert.rejects(db.query("select public.ritmo_cancel_project($1)", [project]), /projeto já foi concluído/);

    await actAs(other);
    assert.deepEqual((await detail()).categories, []);
    assert.deepEqual((await detail()).projects, []);
    assert.deepEqual((await detail()).project_history, []);
    await assert.rejects(projectTask(randomUUID()), /Projeto indisponível/);
    await assert.rejects(db.query("select public.ritmo_create_project($1, 'Outro projeto', $2)", [randomUUID(), category]), /Categoria indisponível/);
  });

  await t.test("permite categorizar uma tarefa avulsa sem agendar e protege categorias vinculadas", async () => {
    await actAs(owner);
    const category = randomUUID();
    const id = randomUUID();
    await db.query("select public.ritmo_category('create', $1, 'Saúde')", [category]);
    await write("create", id, null, "Marcar consulta", 4);
    const categorize = (version, value) => db.query("select public.ritmo_task('categorize', $1, $2, task_category_id => $3)", [id, version, value]);
    await categorize(1, category);
    const categorized = (await read()).tasks.find((task) => task.id === id);
    assert.deepEqual([categorized.category_id, categorized.scheduled_on, categorized.priority], [category, null, 4]);
    await assert.rejects(db.query("select public.ritmo_category('delete', $1)", [category]), /vinculada/);
    await write("edit", id, 2, "Marcar consulta", 4, today);
    assert.equal((await read()).tasks.find((task) => task.id === id).category_id, category);
    await categorize(3, null);
    await db.query("select public.ritmo_category('delete', $1)", [category]);
    assert.equal((await read()).categories.some((item) => item.id === category), false);
    assert.equal((await read()).tasks.find((task) => task.id === id).category_id, null);
  });

  await t.test("cancela um projeto e suas tarefas abertas preservando histórico e pontos", async () => {
    await actAs(owner);
    const category = randomUUID();
    const project = randomUUID();
    const completed = randomUUID();
    const pending = randomUUID();
    const cancelProject = () => db.query("select public.ritmo_cancel_project($1)", [project]);
    const add = (id) => db.query("select public.ritmo_task('create', $1, task_title => 'Tarefa', task_project_id => $2)", [id, project]);
    const detail = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data;
    await db.query("select public.ritmo_category('create', $1, 'Pessoal')", [category]);
    await db.query("select public.ritmo_create_project($1, 'Projeto para cancelar', $2)", [project, category]);
    await add(completed);
    await add(pending);
    await write("edit", completed, 1, "Concluída", 2, today);
    await write("complete", completed, 2);
    await write("edit", pending, 1, "Pendente", 2, today);
    const scores = (await detail()).scores;

    await actAs(other);
    await assert.rejects(cancelProject(), /Projeto indisponível/);
    await actAs(owner);
    await cancelProject();
    await cancelProject();

    const snapshot = await detail();
    assert.equal(snapshot.projects.find((item) => item.id === project).status, "canceled");
    assert.equal(snapshot.tasks.some((task) => task.project_id === project), false);
    assert.deepEqual(new Map(snapshot.project_history.map(({ id, status, version }) => [id, [status, version]])),
      new Map([[completed, ["completed", 3]], [pending, ["canceled", 3]]]));
    assert.deepEqual(snapshot.scores, scores);
    await assert.rejects(add(randomUUID()), /projeto foi cancelado/);
    await assert.rejects(write("complete", pending, 2), /foi alterada/);
    await db.exec("set role anon");
    await assert.rejects(cancelProject(), { code: "42501" });
    await db.exec("set role authenticated");
  });

  await t.test("exclui apenas o projeto da conta e suas tarefas e pontuação", async () => {
    await actAs(owner);
    const category = randomUUID();
    const project = randomUUID();
    const otherProject = randomUUID();
    const open = randomUUID();
    const completed = randomUUID();
    const canceled = randomUUID();
    const unrelated = randomUUID();
    const otherOwnerTask = randomUUID();
    const createProject = (id, categoryId) => db.query("select public.ritmo_create_project($1, 'Projeto', $2)", [id, categoryId]);
    const add = (id, projectId) => db.query("select public.ritmo_task('create', $1, task_title => 'Tarefa', task_project_id => $2)", [id, projectId]);
    const remove = () => db.query("select public.ritmo_delete_project($1)", [project]);
    const taskIds = async () => (await db.query("select id from public.tasks where project_id = $1 order by id", [project])).rows.map(({ id }) => id);

    await db.query("select public.ritmo_category('create', $1, 'Projetos')", [category]);
    await createProject(project, category);
    await createProject(otherProject, category);
    await add(open, project);
    await add(completed, project);
    await add(canceled, project);
    await add(unrelated, otherProject);
    await write("edit", completed, 1, "Concluída", 2, today);
    await write("complete", completed, 2);
    await write("cancel", canceled, 1);
    assert.equal((await read()).scores.filter((event) => event.task_id === completed).length, 2);

    await actAs(other);
    await remove();
    const otherCategory = randomUUID();
    await db.query("select public.ritmo_category('create', $1, 'Outra conta')", [otherCategory]);
    await createProject(project, otherCategory);
    await add(otherOwnerTask, project);

    await actAs(owner);
    assert.deepEqual(await taskIds(), [open, completed, canceled].sort());
    await remove();
    await remove();
    const snapshot = await read();
    assert.deepEqual(await taskIds(), []);
    assert.equal(snapshot.projects.some(({ id }) => id === project), false);
    assert.equal(snapshot.scores.some(({ task_id }) => task_id === completed), false);
    assert.equal(snapshot.tasks.some(({ id }) => id === unrelated), true);
    assert.equal(snapshot.categories.some(({ id }) => id === category), true);

    await actAs(other);
    assert.deepEqual(await taskIds(), [otherOwnerTask]);
    await db.exec("set role anon");
    await assert.rejects(remove(), { code: "42501" });
    await db.exec("set role authenticated");
  });

  await t.test("exclui somente a tarefa concluída escolhida pelo dono e sua pontuação", async () => {
    await actAs(owner);
    const category = randomUUID();
    const project = randomUUID();
    const completed = randomUUID();
    const pending = randomUUID();
    const standalone = randomUUID();
    const remove = (id) => db.query("select public.ritmo_delete_completed_task($1)", [id]);
    const history = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data.project_history;
    await db.query("select public.ritmo_category('create', $1, 'Limpeza')", [category]);
    await db.query("select public.ritmo_create_project($1, 'Projeto', $2)", [project, category]);
    for (const id of [completed, pending]) {
      await db.query("select public.ritmo_task('create', $1, task_title => 'Tarefa', task_project_id => $2)", [id, project]);
    }
    await write("edit", completed, 1, "Concluída", 2, today);
    await write("complete", completed, 2);
    await write("create", standalone, null, "Avulsa", 3, today);
    await write("complete", standalone, 1);

    await actAs(other);
    await remove(completed);
    await actAs(owner);
    assert.deepEqual((await history()).map(({ id }) => id), [completed]);
    await remove(pending);
    await remove(completed);
    await remove(completed);

    const snapshot = await read();
    assert.deepEqual(await history(), []);
    assert.equal(snapshot.tasks.some(({ id }) => id === pending), true);
    assert.equal(snapshot.scores.some(({ task_id }) => task_id === completed), false);
    assert.equal(snapshot.scores.some(({ task_id }) => task_id === standalone), true);
    await remove(standalone);
    assert.equal((await read()).scores.some(({ task_id }) => task_id === standalone), false);
    await db.exec("set role anon");
    await assert.rejects(remove(completed), { code: "42501" });
    await db.exec("set role authenticated");
  });

  await t.test("registra marcos por ano e protege detalhes e alterações por conta", async () => {
    await actAs(owner);
    const first = randomUUID();
    const last = randomUUID();
    const next = randomUUID();
    const description = "O que aconteceu\nComo foi";
    const create = (id, title, date, sentiment, description = null) => db.query(`
      insert into public.milestones (id, title, occurred_on, sentiment, description)
      values ($1, $2, $3, $4, $5) on conflict (user_id, id) do nothing
    `, [id, title, date, sentiment, description]);
    const annual = async (year) => (await db.query("select public.ritmo_milestones($1, $2) as data",
      [`${year}-01-01`, `${year}-12-31`])).rows[0].data;

    await create(last, "Despedida", "2024-12-31", "bad", description);
    await create(first, "Conquista", "2024-01-01", "good");
    await create(next, "Recomeço", "2025-01-01", "good");
    assert.equal((await create(last, "Repetido", "2024-12-31", "good")).affectedRows, 0);
    await assert.rejects(create(randomUUID(), " ", "2024-12-31", "good"), { code: "23514" });
    await assert.rejects(create(randomUUID(), "Inválido", "2024-12-31", "neutral"), { code: "23514" });
    await assert.rejects(create(randomUUID(), "Futuro", tomorrow, "good"), { code: "23514" });
    assert.deepEqual(await annual(2024), [
      { id: first, title: "Conquista", occurred_on: "2024-01-01", sentiment: "good" },
      { id: last, title: "Despedida", occurred_on: "2024-12-31", sentiment: "bad" },
    ]);

    const detail = () => db.query("select description, version from public.milestones where id = $1", [last]);
    const update = () => db.query(`
      update public.milestones set sentiment = 'good', occurred_on = '2025-01-02', description = 'Revisto', version = 2
      where id = $1 and version = 1 returning id
    `, [last]);
    const remove = () => db.query("delete from public.milestones where id = $1 and version = 2 returning id", [last]);
    assert.deepEqual((await detail()).rows, [{ description, version: 1 }]);
    assert.deepEqual((await update()).rows, [{ id: last }]);
    assert.deepEqual((await update()).rows, []);
    assert.deepEqual((await detail()).rows, [{ description: "Revisto", version: 2 }]);
    assert.deepEqual((await annual(2024)).map(({ id }) => id), [first]);
    assert.deepEqual((await annual(2025)).map(({ id, sentiment }) => [id, sentiment]), [[next, "good"], [last, "good"]]);

    await actAs(other);
    assert.deepEqual(await annual(2025), []);
    assert.deepEqual((await detail()).rows, []);
    assert.deepEqual((await db.query("update public.milestones set title = 'Outro' where id = $1 returning id", [last])).rows, []);
    assert.deepEqual((await remove()).rows, []);
    await assert.rejects(db.query(`
      insert into public.milestones (user_id, id, title, occurred_on, sentiment) values ($1, $2, 'Outro', '2024-12-31', 'good')
    `, [owner, randomUUID()]), { code: "42501" });
    await actAs(owner);
    assert.deepEqual((await remove()).rows, [{ id: last }]);
    assert.deepEqual((await annual(2025)).map(({ id }) => id), [next]);
    await db.exec("set role anon");
    await assert.rejects(annual(2025), { code: "42501" });
    await db.exec("set role authenticated");
  });

  await t.test("limita descrições novas e preserva descrições que já existiam", async () => {
    await actAs(owner);
    const id = randomUUID();
    const description = "🌱".repeat(4000);
    const create = (id, text) => db.query(`
      insert into public.milestones (id, title, occurred_on, sentiment, description)
      values ($1, 'Marco', '2025-01-01', 'good', $2) returning id
    `, [id, text]);
    assert.deepEqual((await create(id, description)).rows, [{ id }]);
    await assert.rejects(create(randomUUID(), description + "a"), { code: "23514" });
    await assert.rejects(db.query("update public.milestones set description = $2 where id = $1", [id, description + "a"]), { code: "23514" });
    const { rows } = await db.query(`
      update public.milestones set title = 'Revisado', description = $2 where id = $1 returning description
    `, [legacyMilestone, legacyDescription]);
    assert.deepEqual(rows, [{ description: legacyDescription }]);
    assert.deepEqual((await db.query(`
      update public.milestones set description = 'Resumo' where id = $1 returning description
    `, [legacyMilestone])).rows, [{ description: "Resumo" }]);
  });

  await t.test("limita requisições e gravações por conta sem cobrar lotes revertidos ou reenviados", async () => {
    const reserve = () => db.query("select public.ritmo_reserve_task_import()");
    const createTasks = async (tasks) => (await db.query("select public.ritmo_create_tasks($1) as ids", [JSON.stringify(tasks)])).rows[0].ids;
    await db.exec("set role anon");
    await assert.rejects(reserve(), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);
    for (let request = 0; request < 12; request++) await reserve();
    await assert.rejects(reserve(), (error) => error.code === "PT429" && Number(error.detail) > 0 && Number(error.detail) <= 60);
    await assert.rejects(db.query("select * from ritmo_private.task_quotas"), { code: "42501" });
    await actAs(other);
    await reserve();

    await db.exec("reset role");
    await db.query(`
      update ritmo_private.task_quotas set expires_at = statement_timestamp() - interval '1 second'
      where user_id = $1 and bucket = 'import_requests'
    `, [owner]);
    await db.query(`
      update ritmo_private.task_quotas set used = 999, expires_at = statement_timestamp() + interval '1 day'
      where user_id = $1 and bucket = 'created_tasks'
    `, [owner]);
    await db.exec("set role authenticated");
    await actAs(owner);
    await reserve();
    const first = { id: randomUUID(), title: "Nova tarefa" };
    const second = { id: randomUUID(), title: "Tarefa concluída", status: "completed", scheduled_on: today };
    await assert.rejects(createTasks([first, second]), { code: "PT429" });
    assert.deepEqual((await db.query("select id from public.tasks where id = any($1::uuid[])", [[first.id, second.id]])).rows, []);
    assert.deepEqual(await createTasks([second]), [second.id]);
    assert.deepEqual(await createTasks([second]), [second.id]);
    await assert.rejects(write("create", first.id, null, first.title, 4), { code: "PT429" });
    await actAs(other);
    assert.deepEqual(await createTasks([first]), [first.id]);
  });
});
