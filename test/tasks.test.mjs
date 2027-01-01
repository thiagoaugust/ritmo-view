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
  await db.exec(await readFile(new URL("../supabase/migrations/20261223000013_ritmo_archive_projects.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261227000000_ritmo_project_milestones.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261227232257_ritmo_habits.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000000_ritmo_task_effort.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000001_ritmo_training.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000002_ritmo_training_planning.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000003_ritmo_running.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000004_ritmo_strength.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000005_ritmo_running_strength.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000006_ritmo_training_assessments.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000007_ritmo_training_metrics.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261228000008_ritmo_training_integrations.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261229000000_ritmo_task_scoring.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20270101000000_ritmo_library.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20270101000001_ritmo_library_sessions.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./storage.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20270101000002_ritmo_library_integrations.sql", import.meta.url), "utf8"));

  await t.test("mantém a ordem das prioridades mesmo com esforço máximo e antecipação", async () => {
    const { rows } = await db.query(`
      select ritmo_private.task_completion_half_points(priority, null, false) as minimum,
        ritmo_private.task_completion_half_points(priority, 8, true) as maximum
      from generate_series(0, 4) as priorities(priority)
      order by priority
    `);
    assert.deepEqual(rows, [
      { minimum: 100, maximum: 118 },
      { minimum: 80, maximum: 98 },
      { minimum: 60, maximum: 78 },
      { minimum: 40, maximum: 58 },
      { minimum: 20, maximum: 38 },
    ]);
  });

  const overdueWithEffort = randomUUID();
  await db.query("insert into public.tasks (id, user_id, title, scheduled_on, effort_level) values ($1, $2, 'Atrasada com esforço', $3, 7)",
    [overdueWithEffort, owner, yesterday]);
  const habit = randomUUID();
  const [{ older }] = (await db.query("select ($1::date - 8)::text as older", [today])).rows;
  await db.query("insert into public.habits (user_id, id, title, started_on) values ($1, $2, 'Dormir 8 horas', $3)",
    [owner, habit, yesterday]);
  await db.exec("set role authenticated");
  const actAs = (user) => db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  const write = (action, id, version = null, title = null, priority = null, date = null, time = null) =>
    db.query("select public.ritmo_task($1, $2, $3, $4, $5, $6, $7)", [action, id, version, title, priority, date, time]);
  const read = async () => (await db.query("select public.ritmo_snapshot() as data")).rows[0].data;
  await actAs(owner);

  await t.test("refina e adianta uma P2 por 32 pontos, sem duplicação", async () => {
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
      [kind, half_points, early]), [["refined", 2, false], ["completed", 62, true]]);
  });

  await t.test("marca hábitos por dia, compara notas e preserva a pontuação das tarefas", async () => {
    const tasksBefore = await read();
    const mark = (date, done, todayOnly = false) =>
      db.query("select public.ritmo_set_habit_done($1, $2, $3, $4)", [habit, date, done, todayOnly]);
    const rate = (date, rating, todayOnly = false) =>
      db.query("select public.ritmo_set_day_rating($1, $2, $3)", [date, rating, todayOnly]);
    const history = async (date, dashboard = true) => (await db.query(
      "select public.ritmo_habit_snapshot($1, $2, $3) as data", [today, date, dashboard],
    )).rows[0].data;
    const added = randomUUID();
    for (let attempt = 0; attempt < 2; attempt++) {
      await db.query("insert into public.habits (id, title) values ($1, 'Fazer atividade física') on conflict do nothing", [added]);
    }
    assert.deepEqual((await history(today)).habits.map(({ id, started_on }) => [id, started_on]),
      [[habit, yesterday], [added, today]]);
    await assert.rejects(mark(older, true), /indisponível/);
    await assert.rejects(mark(tomorrow, true), /indisponível/);
    await assert.rejects(mark(yesterday, true, true), /O dia mudou/);
    await assert.rejects(rate(yesterday, 3, true), /O dia mudou/);
    await assert.rejects(rate(tomorrow, 3), /Data inválida/);
    await assert.rejects(rate(today, 6), /check constraint/);
    await rate(older, 1);
    await rate(yesterday, 2);
    await rate(today, 4, true);
    await rate(today, 5, true);
    await mark(today, true, true);
    await mark(today, true, true);
    assert.deepEqual((await history(today, false)).done, [{ habit_id: habit, day: today }]);
    assert.equal((await history(older)).rating, 1);
    assert.deepEqual((await history(yesterday)).comparison[habit],
      { done_days: 1, done_average: 5, missed_days: 1, missed_average: 2 });
    await mark(yesterday, true);
    assert.deepEqual((await history(today)).comparison[habit],
      { done_days: 2, done_average: 3.5, missed_days: 0, missed_average: null });
    await mark(yesterday, false);
    await rate(yesterday, null);
    assert.deepEqual((await history(today)).done, [{ habit_id: habit, day: today }]);
    assert.deepEqual((await history(today)).comparison[habit],
      { done_days: 1, done_average: 5, missed_days: 0, missed_average: null });
    assert.deepEqual(await read(), tasksBefore);

    await actAs(other);
    try {
      assert.deepEqual(await history(today), { habits: [], done: [], rating: null, comparison: {} });
      await rate(today, 1);
      await assert.rejects(mark(today, true), /indisponível/);
      await assert.rejects(db.query("insert into public.habit_completions (habit_id, day) values ($1, $2)", [habit, today]),
        /row-level security/);
    } finally {
      await actAs(owner);
    }
    assert.equal((await history(today)).rating, 5);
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
    assert.equal(rescheduled.effort_level, null);
    assert.equal(rescheduled.scheduled_on, today);
    assert.equal(rescheduled.scheduled_time, "10:00:00");
    await write("complete", overdue, 2);
    assert.equal((await read()).scores.find((event) => event.task_id === overdue).half_points, 100);
  });

  await t.test("salva e limpa esforço, preserva no reagendamento e soma o bônus à conclusão", async () => {
    const id = randomUUID();
    const writeEffort = (action, version, date, effort) =>
      db.query("select public.ritmo_task($1, $2, $3, 'Relatório', 2, $4, task_effort_level => $5)",
        [action, id, version, date, effort]);
    const currentTask = async () => (await read()).tasks.find((task) => task.id === id);

    await assert.rejects(writeEffort("create", null, today, 9), /Escolha um esforço/);
    await writeEffort("create", null, today, 1);
    assert.equal((await currentTask()).effort_level, 1);
    await write("edit", id, 1, "Relatório", 2, today);
    assert.equal((await currentTask()).effort_level, 1);
    await writeEffort("edit", 2, today, 0);
    assert.equal((await currentTask()).effort_level, null);
    await assert.rejects(writeEffort("edit", 2, today, 8), /foi alterada/);
    await writeEffort("edit", 3, tomorrow, 8);
    assert.equal((await currentTask()).effort_level, 8);
    await write("complete", id, 4);
    await write("complete", id, 4);
    const completed = (await read()).scores.filter((event) => event.task_id === id);
    assert.deepEqual(completed.map(({ half_points, early }) => [half_points, early]), [[78, true]]);

    await write("reschedule", overdueWithEffort, 1, null, null, today);
    const rescheduled = (await read()).tasks.find((task) => task.id === overdueWithEffort);
    assert.deepEqual([rescheduled.priority, rescheduled.effort_level], [0, 7]);
    await write("complete", overdueWithEffort, 2);
    assert.equal((await read()).scores.find((event) => event.task_id === overdueWithEffort).half_points, 114);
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
    const completedWithEffort = randomUUID();
    const [scheduledId, inboxId, importedId, importedWithEffort] = await createTasks([
      { id, title: " Planejar a semana ", priority: 2, effort_level: 8, scheduled_on: tomorrow, scheduled_time: "09:00" },
      { title: "Revisar anotações", effort_level: null },
      { id: completedId, title: " Organizar arquivos ", priority: 2, scheduled_on: yesterday, scheduled_time: "10:30", status: "completed" },
      { id: completedWithEffort, title: "Revisar agenda", priority: 2, effort_level: 1, scheduled_on: yesterday, status: "completed" },
    ]);
    assert.equal(scheduledId, id);
    assert.equal(importedId, completedId);
    assert.equal(importedWithEffort, completedWithEffort);
    assert.deepEqual(await createTasks([{ id, title: "Reenvio", scheduled_on: yesterday }, { id: inboxId, title: "Reenvio" }]), [id, inboxId]);
    assert.deepEqual(await createTasks([{ id: completedId, title: "Reenvio", scheduled_on: today, status: "completed" }]), [completedId]);
    assert.deepEqual(await createTasks([
      { id: completedWithEffort, title: "Revisar agenda", priority: 2, effort_level: 1, scheduled_on: yesterday, status: "completed" },
    ]), [completedWithEffort]);
    const { tasks, scores } = await read();
    assert.equal(tasks.some((task) => task.id === completedId), false);
    assert.equal(scores.some((score) => score.task_id === completedId), false);
    assert.deepEqual(tasks.filter((task) => [id, inboxId].includes(task.id)).map((task) =>
      [task.title, task.priority, task.scheduled_on, task.scheduled_time, task.effort_level]).sort(), [
      ["Planejar a semana", 2, tomorrow, "09:00:00", 8], ["Revisar anotações", 4, null, null, null],
    ]);
    assert.deepEqual((await db.query(
      "select status, scheduled_on::text, scheduled_time::text from public.tasks where id = $1", [completedId],
    )).rows, [{ status: "completed", scheduled_on: yesterday, scheduled_time: "10:30:00" }]);
    assert.deepEqual((await db.query(
      "select kind, day::text, title, half_points, early from public.score_events where task_id = $1", [completedId],
    )).rows, [{ kind: "completed", day: yesterday, title: "Organizar arquivos", half_points: 60, early: false }]);
    assert.deepEqual((await db.query(
      "select t.effort_level, e.half_points, e.day::text from public.tasks t join public.score_events e on e.task_id = t.id where t.id = $1",
      [completedWithEffort],
    )).rows, [{ effort_level: 1, half_points: 62, day: yesterday }]);

    for (const scheduled_on of [null, tomorrow]) {
      await assert.rejects(createTasks([{ title: "Concluída", scheduled_on, status: "completed" }]), /data de hoje ou anterior/);
    }
    await assert.rejects(createTasks([{ title: "Status inválido", status: "canceled" }]), /campos inválidos/);
    await assert.rejects(createTasks([
      { id: rollbackId, title: "Conclusão a reverter", scheduled_on: yesterday, status: "completed" },
      { title: "Prioridade inválida", priority: 0, scheduled_on: today, status: "completed" },
    ]), /prioridade entre P1 e P4/);
    for (const effort_level of [0, 9, 1.5, "4"]) {
      await assert.rejects(createTasks([
        { id: rollbackId, title: "Conclusão a reverter", scheduled_on: yesterday, status: "completed" },
        { title: "Esforço inválido", effort_level },
      ]), { code: "22023", message: /tarefa 2/i });
    }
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
    const projectTask = (id) => db.query(
      "select public.ritmo_task('create', $1, task_title => 'Tarefa do projeto', task_project_id => $2, task_effort_level => 2)", [id, project]);
    const detail = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data;

    await db.query("select public.ritmo_category('create', $1, ' Curso ')", [category]);
    await assert.rejects(db.query("select public.ritmo_create_project($1, 'Inglês', null)", [project]), /Escolha uma categoria/);
    await db.query("select public.ritmo_create_project($1, 'Inglês', $2)", [project, category]);
    assert.deepEqual((await detail()).projects.find((item) => item.id === project), {
      id: project, title: "Inglês", category_id: category, expected_on: null, completed_on: null, archived_at: null, status: "not_started",
    });
    await projectTask(first);
    await write("cancel", first, 1);
    assert.equal((await detail()).projects.find((item) => item.id === project).status, "not_started");
    await projectTask(second);
    await projectTask(second);
    assert.deepEqual((await detail()).tasks.filter((task) => task.project_id === project).map((task) =>
      [task.id, task.scheduled_on, task.priority, task.category_id, task.effort_level]), [[second, null, null, null, 2]]);
    await assert.rejects(write("edit", second, 1, "Sem data", 1), /Informe uma data/);
    await assert.rejects(db.query("select public.ritmo_task('categorize', $1, 1, task_category_id => $2)", [second, category]), /categoria do projeto/);
    await db.query("select public.ritmo_task('edit', $1, 1, 'Refinada', 1, $2, task_effort_level => 6)", [second, tomorrow]);
    const scheduled = await detail();
    assert.equal(scheduled.projects.find((item) => item.id === project).status, "in_progress");
    assert.deepEqual(scheduled.project_history.map(({ status }) => status), ["canceled"]);
    const refined = scheduled.tasks.find((task) => task.id === second);
    assert.deepEqual([refined.project_id, refined.scheduled_on, refined.priority, refined.effort_level], [project, tomorrow, 1, 6]);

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
    assert.deepEqual(finished.scores.filter((event) => event.task_id === second).map(({ kind, half_points }) =>
      [kind, half_points]), [["refined", 2], ["completed", 94]]);
    assert.equal(finished.categories.find((item) => item.id === category).in_use, true);
    assert.deepEqual((await read()).project_history, []);
    await assert.rejects(db.query("select public.ritmo_category('delete', $1)", [category]), /vinculada/);
    await projectTask(second);
    await assert.rejects(projectTask(randomUUID()), /projeto já foi concluído/);
    await assert.rejects(db.query("select public.ritmo_cancel_project($1)", [project]), /projeto já foi concluído/);
    await assert.rejects(db.query("select public.ritmo_archive_project($1, true)", [project]), /projeto já foi concluído/);

    await actAs(other);
    assert.deepEqual((await detail()).categories, []);
    assert.deepEqual((await detail()).projects, []);
    assert.deepEqual((await detail()).project_history, []);
    await assert.rejects(projectTask(randomUUID()), /Projeto indisponível/);
    await assert.rejects(db.query("select public.ritmo_create_project($1, 'Outro projeto', $2)", [randomUUID(), category]), /Categoria indisponível/);
  });

  await t.test("move pendências entre marcos e fecha o projeto depois da última pendência geral", async () => {
    await actAs(owner);
    const [category, project, anotherProject, first, second, foreignMilestone, generalTask, milestoneTask] =
      Array.from({ length: 8 }, () => randomUUID());
    const detail = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data;
    const getProject = async () => (await detail()).projects.find((item) => item.id === project);
    const milestone = (action, id, projectId = project) => db.query(
      "select public.ritmo_project_milestone($1, $2, $3, 'Etapa')", [action, projectId, id],
    );
    const add = (id, target = null) => db.query(`select public.ritmo_task('create', $1, task_title => 'Tarefa',
      task_project_id => $2, task_project_milestone_id => $3)`, [id, project, target]);
    const move = (id, version, target) => db.query("select public.ritmo_task('move', $1, $2, task_project_milestone_id => $3)", [id, version, target]);

    await db.query("select public.ritmo_category('create', $1, 'Site')", [category]);
    await db.query("select public.ritmo_create_project($1, 'Site', $2)", [project, category]);
    await db.query("select public.ritmo_create_project($1, 'Outro site', $2)", [anotherProject, category]);
    await add(generalTask);
    await milestone("create", first);
    await milestone("create", first);
    await milestone("create", second);
    await milestone("create", foreignMilestone, anotherProject);
    await assert.rejects(add(randomUUID(), foreignMilestone), /marco aberto deste projeto/);
    await add(milestoneTask, first);
    assert.equal((await detail()).tasks.find((item) => item.id === generalTask).project_milestone_id, null);
    await assert.rejects(milestone("close", first), /tarefas pendentes/);
    await assert.rejects(move(milestoneTask, 1, foreignMilestone), /marco aberto deste projeto/);
    await move(milestoneTask, 1, second);
    await move(milestoneTask, 1, second);
    await assert.rejects(milestone("close", second), /tarefas pendentes/);
    await milestone("close", first);
    await milestone("close", first);
    await assert.rejects(add(randomUUID(), first), /marco aberto deste projeto/);
    await assert.rejects(move(generalTask, 1, first), /marco aberto deste projeto/);
    await move(milestoneTask, 2, null);
    await move(milestoneTask, 3, second);
    await write("edit", milestoneTask, 4, "Publicar", 2, today);
    await write("complete", milestoneTask, 5);
    assert.equal((await getProject()).status, "in_progress");

    await db.query("select public.ritmo_archive_project($1, true)", [project]);
    await assert.rejects(milestone("close", second), /Desengavete/);
    await assert.rejects(move(generalTask, 1, second), /Desengavete/);
    await db.query("select public.ritmo_archive_project($1, false)", [project]);
    await milestone("close", second);
    assert.equal((await getProject()).completed_on, null);
    await write("cancel", generalTask, 1);
    const complete = await getProject();
    assert.deepEqual([complete.status, complete.completed_on], ["completed", today]);
    const closed = await detail();
    assert.deepEqual(closed.project_milestones.map((item) => item.closed_on), [today, today]);
    assert.equal(closed.project_history.find((item) => item.id === milestoneTask).project_milestone_id, second);
    await assert.rejects(milestone("create", randomUUID()), /projeto já foi concluído/);
    await assert.rejects(add(randomUUID()), /projeto já foi concluído/);
    await assert.rejects(db.query("select public.ritmo_archive_project($1, true)", [project]), /projeto já foi concluído/);

    await actAs(other);
    assert.deepEqual((await detail()).project_milestones, []);
    assert.deepEqual((await db.query("select id from public.ritmo_project_state where id = $1", [project])).rows, []);
    await assert.rejects(milestone("close", second), /Projeto indisponível/);
    await actAs(owner);
    await db.query("select public.ritmo_delete_project($1)", [project]);
    assert.deepEqual((await detail()).project_milestones, []);
    assert.deepEqual((await detail()).project_history, []);

    await milestone("close", foreignMilestone, anotherProject);
    const closedByMilestone = (await detail()).projects.find((item) => item.id === anotherProject);
    assert.deepEqual([closedByMilestone.status, closedByMilestone.completed_on], ["completed", today]);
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

  await t.test("engaveta somente projetos ativos e preserva suas tarefas, histórico e pontos", async () => {
    await actAs(owner);
    const category = randomUUID();
    const project = randomUUID();
    const completed = randomUUID();
    const pending = randomUUID();
    const milestone = randomUUID();
    const addTask = (id) => db.query("select public.ritmo_task('create', $1, task_title => 'Tarefa', task_project_id => $2)", [id, project]);
    const changeMilestone = (action, id) => db.query("select public.ritmo_project_milestone($1, $2, $3, 'Marco')", [action, project, id]);
    const archive = (value) => db.query("select public.ritmo_archive_project($1, $2)", [project, value]);
    const detail = async () => (await db.query("select public.ritmo_snapshot($1) as data", [project])).rows[0].data;
    const getProject = (snapshot) => snapshot.projects.find((item) => item.id === project);

    await db.query("select public.ritmo_category('create', $1, 'Arquivamento')", [category]);
    await db.query("select public.ritmo_create_project($1, 'Projeto para engavetar', $2)", [project, category]);
    await archive(true);
    assert.equal(getProject(await detail()).status, "not_started");
    assert.ok(getProject(await detail()).archived_at);
    await archive(false);
    await changeMilestone("create", milestone);
    await addTask(completed);
    await addTask(pending);
    await write("edit", completed, 1, "Concluída", 2, today);
    await write("complete", completed, 2);
    await write("edit", pending, 1, "Pendente", 3, tomorrow, "09:00");
    const before = await detail();

    await actAs(other);
    await assert.rejects(archive(true), /Projeto indisponível/);
    await actAs(owner);
    await archive(true);
    const archived = await detail();
    assert.equal(getProject(archived).status, "in_progress");
    assert.ok(getProject(archived).archived_at);
    await archive(true);
    assert.deepEqual(await detail(), archived);
    assert.deepEqual(archived.tasks, before.tasks);
    assert.deepEqual(archived.project_history, before.project_history);
    assert.deepEqual(archived.project_milestones, before.project_milestones);
    assert.deepEqual(archived.scores, before.scores);

    await assert.rejects(addTask(randomUUID()), /Desengavete/);
    await assert.rejects(write("edit", pending, 2, "Remarcada", 3, today), /Desengavete/);
    await assert.rejects(write("complete", pending, 2), /Desengavete/);
    await assert.rejects(write("cancel", pending, 2), /Desengavete/);
    await assert.rejects(db.query("select public.ritmo_task('move', $1, 2, task_project_milestone_id => $2)", [pending, milestone]), /Desengavete/);
    await assert.rejects(changeMilestone("create", randomUUID()), /Desengavete/);
    await assert.rejects(changeMilestone("close", milestone), /Desengavete/);
    await assert.rejects(db.query("select public.ritmo_delete_completed_task($1)", [completed]), /Desengavete/);
    await assert.rejects(db.query("select public.ritmo_cancel_project($1)", [project]), /Desengavete/);
    await assert.rejects(db.query("select public.ritmo_delete_project($1)", [project]), /Desengavete/);
    await actAs(other);
    await assert.rejects(archive(false), /Projeto indisponível/);
    await db.exec("set role anon");
    await assert.rejects(archive(false), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);

    await archive(false);
    await archive(false);
    assert.deepEqual(await detail(), before);
    await write("complete", pending, 2);
    await changeMilestone("close", milestone);
    assert.equal(getProject(await detail()).status, "completed");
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
    await assert.rejects(db.query("select public.ritmo_archive_project($1, true)", [project]), /projeto foi cancelado/);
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

  await t.test("prescreve, reagenda e registra execução com versões e reenvios", async () => {
    await actAs(owner);
    const run = randomUUID();
    const strength = randomUUID();
    const writeTraining = async (action, session, version, data = {}, operation = randomUUID(), undo = null, reason = null) =>
      (await db.query("select public.ritmo_training($1, $2, $3, 'codex', $4, $5, $6, $7) as result",
        [action, session, operation, version, data, reason, undo])).rows[0].result;
    const history = async (session) => (await db.query(`
      select coalesce(jsonb_agg(event order by version_after), '[]') as events
      from public.ritmo_training_history($1) event
    `, [session])).rows[0].events;
    const prescription = { modality: "running", name: "Rodagem leve", scheduled_on: today, scheduled_time: "08:00",
      planned_duration_minutes: 40, planned_pse: 5.5, objective: "Base", notes: "Nota fictícia" };
    const created = await writeTraining("create", run, null, prescription);
    await writeTraining("create", strength, null, { modality: "strength", name: "Musculação", scheduled_on: today });
    assert.equal((await db.query("select id from public.training_sessions where scheduled_on = $1", [today])).rows.length, 2);

    const reschedule = randomUUID();
    const changeDate = (date) => writeTraining("reschedule", run, 1, { scheduled_on: date }, reschedule, null, "Motivo fictício");
    const result = await changeDate(tomorrow);
    assert.deepEqual(result, { session_id: run, operation_id: reschedule, version: 2 });
    assert.deepEqual(await changeDate(tomorrow), result);
    assert.equal((await history(run))[1].is_effective_reschedule, true);
    await assert.rejects(changeDate(future), { code: "22023" });
    await assert.rejects(writeTraining("edit", run, 1, { name: "Edição antiga" }), { code: "PT409" });
    await assert.rejects(writeTraining("undo", run, 2, {}, randomUUID(), created.operation_id), { code: "PT409" });

    const reversal = randomUUID();
    const reverseDate = () => writeTraining("undo", run, 2, {}, reversal, reschedule);
    assert.equal((await reverseDate()).version, 3);
    assert.equal((await reverseDate()).version, 3);
    assert.deepEqual(await changeDate(tomorrow), result);
    const events = await history(run);
    assert.equal(events[1].is_effective_reschedule, false);
    assert.deepEqual(events.map((event) => [event.action, event.version_before, event.version_after,
      event.scheduled_on_before, event.scheduled_on_after, event.undoes_operation_id]), [
      ["create", null, 1, null, today, null], ["reschedule", 1, 2, today, tomorrow, null],
      ["undo", 2, 3, tomorrow, today, reschedule],
    ]);
    assert.equal(events[2].scheduled_time_after, "08:00:00");
    assert.equal(events[1].origin, "codex");
    assert.ok(events[1].occurred_at);
    for (const field of ["reason", "previous_values", "previous_execution", "request_digest"]) assert.ok(!(field in events[1]));

    const execution = { status: "partially_completed", performed_on: yesterday, performed_time: "07:15",
      duration_minutes: 0, pse: 0, notes: "Resultado fictício" };
    await writeTraining("start", run, 3);
    await assert.rejects(writeTraining("record_execution", run, 4, { ...execution, performed_on: tomorrow }), { code: "22023" });
    const recorded = await writeTraining("record_execution", run, 4, execution);
    assert.equal(recorded.version, 5);
    const detail = async () => (await db.query(`
      select s.id, s.scheduled_on::text, s.scheduled_time::text, s.planned_duration_minutes, s.planned_pse, s.status,
        x.performed_on::text, x.performed_time::text, x.duration_minutes, x.pse, x.notes
      from public.training_sessions s join public.training_executions x on x.user_id = s.user_id and x.session_id = s.id
      where s.id = $1
    `, [run])).rows[0];
    assert.deepEqual(await detail(), { id: run, scheduled_on: today, scheduled_time: "08:00:00", planned_duration_minutes: 40,
      planned_pse: "5.5", status: "partially_completed", performed_on: yesterday, performed_time: "07:15:00",
      duration_minutes: 0, pse: "0", notes: "Resultado fictício" });
    await assert.rejects(writeTraining("undo", run, 5, {}, randomUUID(), recorded.operation_id), /execução registrada/);
    await writeTraining("record_execution", run, 5, { status: "completed", performed_on: yesterday, duration_minutes: 35 });
    const corrected = await detail();
    assert.deepEqual([corrected.status, corrected.duration_minutes, corrected.pse], ["completed", 35, null]);

    const missed = await writeTraining("miss", strength, 1);
    const status = async (session) => (await db.query("select status from public.training_sessions where id = $1", [session])).rows[0]?.status;
    assert.equal(await status(strength), "not_done");
    await writeTraining("undo", strength, 2, {}, randomUUID(), missed.operation_id);
    const canceled = await writeTraining("cancel", strength, 3);
    assert.equal(await status(strength), "canceled");
    await writeTraining("undo", strength, 4, {}, randomUUID(), canceled.operation_id);
    const edited = await writeTraining("edit", strength, 5, { objective: "Estabilidade", notes: null });
    await writeTraining("undo", strength, 6, {}, randomUUID(), edited.operation_id);
    assert.deepEqual((await db.query("select status, objective from public.training_sessions where id = $1", [strength])).rows,
      [{ status: "planned", objective: null }]);

    await actAs(other);
    assert.deepEqual(await db.query("select id from public.training_sessions").then(({ rows }) => rows), []);
    assert.deepEqual(await db.query("select session_id from public.training_executions").then(({ rows }) => rows), []);
    assert.deepEqual(await history(run), []);
    await assert.rejects(writeTraining("record_execution", run, 6, execution), /indisponível/);
    await assert.rejects(writeTraining("create", run, null, prescription), /indisponível/);
    const otherSession = randomUUID();
    assert.equal((await writeTraining("create", otherSession, null, prescription, reschedule)).version, 1);

    await db.exec("set role anon");
    await assert.rejects(db.query("select id from public.training_sessions"), { code: "42501" });
    await assert.rejects(db.query("select session_id from public.training_executions"), { code: "42501" });
    await assert.rejects(history(run), { code: "42501" });
    await assert.rejects(writeTraining("create", randomUUID(), null, prescription), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs("");
    await assert.rejects(writeTraining("create", randomUUID(), null, prescription), { code: "28000" });
    await actAs(owner);
    await assert.rejects(db.query("select * from ritmo_private.training_events"), { code: "42501" });
    await assert.rejects(db.query("update public.training_sessions set status = 'completed' where id = $1", [strength]), { code: "42501" });
    await assert.rejects(db.query("insert into public.training_executions (user_id, session_id, performed_on) values ($1, $2, $3)",
      [owner, strength, today]), { code: "42501" });

    const withdrawn = randomUUID();
    const createdToUndo = await writeTraining("create", withdrawn, null, prescription);
    await db.exec("reset role");
    await assert.rejects(db.query("insert into public.training_executions (user_id, session_id, performed_on) values ($1, $2, $3)",
      [other, strength, today]), { code: "23503" });
    await db.exec(`
      create table training_test_dependency (
        user_id uuid, session_id uuid,
        foreign key (user_id, session_id) references public.training_sessions (user_id, active_id)
      );
      alter table ritmo_private.training_events add check (reason is distinct from 'Falha simulada');
    `);
    await db.query("insert into training_test_dependency values ($1, $2)", [owner, withdrawn]);
    await db.exec("set role authenticated");
    const undoCreate = () => writeTraining("undo", withdrawn, 1, {}, randomUUID(), createdToUndo.operation_id);
    await assert.rejects(undoCreate(), { code: "23503" });
    assert.equal(await status(withdrawn), "planned");
    assert.equal((await history(withdrawn)).length, 1);
    await db.exec("reset role");
    await db.exec("drop table training_test_dependency");
    await db.exec("set role authenticated");
    assert.equal((await undoCreate()).version, 2);
    assert.equal(await status(withdrawn), undefined);
    assert.deepEqual((await history(withdrawn)).map((event) => event.action), ["create", "undo"]);
    await assert.rejects(writeTraining("create", withdrawn, null, prescription), /indisponível/);

    const rolledBack = randomUUID();
    await assert.rejects(writeTraining("record_execution", strength, 7, execution, rolledBack, null, "Falha simulada"), { code: "23514" });
    assert.equal(await status(strength), "planned");
    assert.deepEqual((await db.query("select session_id from public.training_executions where session_id = $1", [strength])).rows, []);
    assert.equal((await history(strength)).at(-1).version_after, 7);
    assert.equal((await writeTraining("record_execution", strength, 7, execution, rolledBack)).version, 8);

    for (const invalid of [{ planned_pse: 11 }, { planned_duration_minutes: -1 }, { scheduled_time: "24:00" },
      { scheduled_on: "infinity" }, { name: " " }, { user_id: other }]) {
      await assert.rejects(writeTraining("create", randomUUID(), null, { ...prescription, ...invalid }),
        (error) => ["22023", "23514"].includes(error.code));
    }
  });

  await t.test("mantém versões vigentes do perfil e restringe os dados à conta", async () => {
    const readProfile = async (version = null) => (await db.query("select public.ritmo_training_profile($1) as result", [version])).rows[0].result;
    const saveProfile = async (version, data, id = randomUUID()) => (await db.query(
      "select public.ritmo_save_training_profile($1, $2, 'codex', $3) as result", [version, id, data],
    )).rows[0].result;
    const initial = { effective_on: yesterday, weight_kg: 70, usual_weekly_km: 0, birth_on: "1990-01-01",
      zones: [{ name: "Zona fictícia", unit: "bpm", min: 120, max: 135 }],
      reference_loads: [{ exercise: "Agachamento", kg: 0, reps: 12 }], records: [{ distance_m: 5000, time_seconds: 1800 }] };
    const operation = randomUUID();
    assert.deepEqual(await saveProfile(0, initial, operation), { version: 1, operation_id: operation });
    await saveProfile(1, { ...initial, effective_on: today, weight_kg: 71 });
    await saveProfile(2, { ...initial, effective_on: tomorrow, weight_kg: 72 });
    assert.equal((await saveProfile(0, initial, operation)).version, 1);
    assert.equal((await readProfile()).latest_version, 3);
    assert.equal((await readProfile()).profile.weight_kg, 71);
    assert.equal((await readProfile(1)).profile.usual_weekly_km, 0);
    assert.equal((await readProfile(1)).profile.reference_loads[0].kg, 0);
    assert.equal((await readProfile(3)).profile.weight_kg, 72);
    await assert.rejects(saveProfile(1, initial), { code: "PT409" });
    await assert.rejects(saveProfile(0, { ...initial, weight_kg: 69 }, operation), { code: "22023" });
    await assert.rejects(saveProfile(3, { ...initial, effective_on: "tomorrow" }), { code: "22023" });
    await assert.rejects(saveProfile(3, { ...initial, max_hr: 150, resting_hr: 170 }), { code: "22023" });
    await assert.rejects(saveProfile(3, { ...initial, zones: [{ name: "Inválida", unit: "bpm", min: 130, max: 129 }] }), { code: "22023" });
    await actAs(other);
    assert.equal((await readProfile(1)).profile, null);
    assert.equal((await readProfile()).latest_version, 0);
    await db.exec("set role anon");
    await assert.rejects(readProfile(), { code: "42501" });
    await assert.rejects(saveProfile(0, initial), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);
    await assert.rejects(db.query("select * from ritmo_private.training_profiles"), { code: "42501" });
  });

  await t.test("planeja ciclos e sessões em lote com rollback, isolamento e reversão", async () => {
    const readPlan = async () => (await db.query("select public.ritmo_training_plan() as result")).rows[0].result;
    const savePlan = async (version, data, id = randomUUID(), undo = null) => (await db.query(
      "select public.ritmo_save_training_plan($1, $2, 'codex', $3, $4) as result", [version, id, data, undo],
    )).rows[0].result;
    const train = async (action, id, version, data, undo = null) => (await db.query(
      "select public.ritmo_training($1, $2, $3, 'codex', $4, $5, null, $6) as result", [action, id, randomUUID(), version, data, undo],
    )).rows[0].result;
    const session = randomUUID();
    const created = await train("create", session, null, { scheduled_on: today, name: "Treino de teste", modality: "running" });
    const goal = { id: randomUUID(), name: "Completar prova fictícia", modality: "running", priority: 1 };
    const race = { id: randomUUID(), name: "Prova fictícia", race_on: tomorrow, distance_m: 5000, target_seconds: 1800, ascent_m: 0, priority: 1 };
    const macro = { id: randomUUID(), name: "Temporada fictícia", level: "macro", phase: "specific",
      starts_on: today, ends_on: tomorrow, goal_id: goal.id, race_id: race.id };
    const meso = { ...macro, id: randomUUID(), name: "Bloco fictício", level: "meso", phase: "taper", parent_id: macro.id };
    const micro = { ...meso, id: randomUUID(), name: "Semana fictícia", level: "micro", parent_id: meso.id };
    const weekly = { weekday: 1, starts_at: "08:00", ends_at: "10:00", max_minutes: 90,
      allow_two: true, unavailable: false, prefer_rest: false, modality: "running" };
    const exception = { on_date: tomorrow, allow_two: false, unavailable: true, prefer_rest: true };
    const data = { availability: [weekly, exception], goals: [goal], races: [race], cycles: [micro, meso, macro],
      links: [{ session_id: session, cycle_id: micro.id }] };
    const before = await readPlan();
    assert.equal(before.version, 0);
    await assert.rejects(savePlan(0, { ...data, cycles: [macro, meso, { ...micro, ends_on: future }] }), { code: "22023" });
    await assert.rejects(savePlan(0, { ...data, availability: [{ ...weekly, max_minutes: 121 }] }), { code: "23514" });
    await assert.rejects(savePlan(0, { ...data, links: [{ session_id: randomUUID(), cycle_id: micro.id }] }), { code: "23503" });
    assert.deepEqual(await readPlan(), before);

    const operation = randomUUID();
    assert.equal((await savePlan(0, data, operation)).version, 1);
    const stored = await readPlan();
    assert.deepEqual(stored.goals, [{ ...goal, project_id: null }]);
    assert.deepEqual(stored.races, [race]);
    assert.equal(stored.availability.find(({ on_date }) => on_date === tomorrow).unavailable, true);
    assert.deepEqual(stored.links, data.links);
    assert.equal((await savePlan(0, data, operation)).version, 1);
    await assert.rejects(savePlan(0, data), { code: "PT409" });
    await assert.rejects(savePlan(0, { ...data, links: [] }, operation), { code: "22023" });
    await assert.rejects(train("reschedule", session, 1, { scheduled_on: future }), { code: "PT409" });
    await assert.rejects(train("undo", session, 1, {}, created.operation_id), { code: "PT409" });

    await actAs(other);
    assert.deepEqual(await readPlan(), before);
    await assert.rejects(savePlan(0, data), { code: "23503" });
    await db.exec("set role anon");
    await assert.rejects(readPlan(), { code: "42501" });
    await assert.rejects(savePlan(0, data), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);

    const update = await savePlan(1, { ...data, availability: [weekly] });
    const undo = randomUUID();
    assert.equal((await savePlan(2, null, undo, update.operation_id)).version, 3);
    assert.equal((await savePlan(2, null, undo, update.operation_id)).version, 3);
    assert.deepEqual((await readPlan()).availability, stored.availability);
    await assert.rejects(savePlan(3, null, randomUUID(), operation), { code: "PT409" });
    const unlink = await savePlan(3, { ...data, links: [] });
    await train("reschedule", session, 1, { scheduled_on: future });
    await assert.rejects(savePlan(4, null, randomUUID(), unlink.operation_id), { code: "PT409" });
    assert.deepEqual((await readPlan()).links, []);
  });

  await t.test("preserva a prescrição de um intervalado ao registrar parte das repetições", async () => {
    const session = randomUUID();
    const train = async (action, version, data, operation = randomUUID(), undo = null) => (await db.query(
      "select public.ritmo_training($1, $2, $3, 'codex', $4, $5, null, $6) as result",
      [action, session, operation, version, data, undo],
    )).rows[0].result;
    const planned = { modality: "running", name: "Intervalado fictício", scheduled_on: today, running_type: "interval",
      running_blocks: [
        { kind: "warmup", duration_seconds: 600 },
        { kind: "work", distance_m: 400, repetitions: 5, pace_min_seconds: 235, pace_max_seconds: 245,
          target_hr: 160, zone: "Z4", recovery_seconds: 90, pse: 7, instructions: "Manter o ritmo" },
        { kind: "cooldown", duration_seconds: 600 },
      ] };
    await assert.rejects(train("create", null, { ...planned, modality: "strength" }), { code: "23514" });
    await assert.rejects(train("create", null, { ...planned, running_blocks: [{ kind: "work", repetitions: 1.5 }] }), { code: "23514" });
    assert.equal((await train("create", null, planned)).version, 1);
    const edit = await train("edit", 1, { running_blocks: [{ kind: "work", repetitions: 3 }] });
    await train("undo", 2, {}, randomUUID(), edit.operation_id);

    const race = { id: randomUUID(), name: "Prova fictícia de 5 km", race_on: tomorrow, distance_m: 5000, priority: 1 };
    const goal = { id: randomUUID(), name: "Completar a prova", modality: "running", priority: 1 };
    const cycle = { id: randomUUID(), name: "Ciclo específico", level: "macro", phase: "specific",
      starts_on: today, ends_on: tomorrow, goal_id: goal.id, race_id: race.id };
    const plan = { availability: [], goals: [goal], races: [race], cycles: [cycle],
      links: [{ session_id: session, cycle_id: cycle.id }] };
    const version = (await db.query("select public.ritmo_training_plan()->>'version' as version")).rows[0].version;
    await db.query("select public.ritmo_save_training_plan($1, $2, 'codex', $3)", [Number(version), randomUUID(), plan]);
    const storedPlan = (await db.query("select public.ritmo_training_plan() as result")).rows[0].result;
    assert.deepEqual(storedPlan.links, plan.links);
    assert.equal(storedPlan.cycles[0].race_id, race.id);
    assert.equal(storedPlan.goals[0].priority, 1);

    const results = { overall: { distance_m: 2200, time_seconds: 1200, ascent_m: 0, zone_seconds: { Z1: 600, Z4: 180 } },
      blocks: [{ block: 2, metrics: { distance_m: 800 }, repetitions: [
        { repetition: 1, metrics: { time_seconds: 96, pace_seconds: 240, hr: 158, cadence_spm: 172, power_w: 230, descent_m: 0 } },
        { repetition: 3 },
      ] }] };
    const execution = { status: "partially_completed", performed_on: today, running_results: results };
    await assert.rejects(train("record_execution", 2, execution), { code: "PT409" });
    for (const invalid of [
      { blocks: [{ block: 4 }] },
      { blocks: [{ block: 2, repetitions: [{ repetition: 6 }] }] },
      { blocks: [{ block: 2, repetitions: [{ repetition: 1 }, { repetition: 1 }] }] },
      { overall: { zone_seconds: { Z1: "600" } } },
    ]) {
      await assert.rejects(train("record_execution", 3, { ...execution, running_results: invalid }), { code: "22023" });
    }
    assert.deepEqual((await db.query("select session_id from public.training_executions where session_id = $1", [session])).rows, []);
    const operation = randomUUID();
    assert.equal((await train("record_execution", 3, execution, operation)).version, 4);
    assert.equal((await train("record_execution", 3, execution, operation)).version, 4);
    await assert.rejects(train("record_execution", 3, { ...execution, running_results: {} }, operation), { code: "22023" });
    await assert.rejects(train("edit", 4, { running_blocks: [] }));
    await train("record_execution", 4, { status: execution.status, performed_on: today, notes: "Correção fictícia" });
    const read = async () => (await db.query(`select s.status, s.running_type, s.running_blocks, x.running_results, x.running_prescription_version
      from public.training_sessions s join public.training_executions x on (s.user_id, s.id) = (x.user_id, x.session_id)
      where s.id = $1`, [session])).rows;
    assert.deepEqual(await read(), [{ status: "partially_completed", running_type: "interval",
      running_blocks: planned.running_blocks, running_results: results, running_prescription_version: 3 }]);
    await actAs(other);
    assert.deepEqual(await read(), []);
    await assert.rejects(train("record_execution", 5, execution));
    await actAs(owner);
  });

  await t.test("reutiliza ficha sem alterar a prescrição histórica e registra séries com cargas distintas", async () => {
    const exercise = randomUUID();
    const template = randomUUID();
    const session = randomUUID();
    const save = async (kind, id, version, data, operation = randomUUID()) => (await db.query(
      "select public.ritmo_save_strength_catalog($1, $2, $3, $4, 'codex', $5) as result",
      [kind, id, version, operation, data],
    )).rows[0].result;
    const train = async (action, version, data, operation = randomUUID(), undo = null) => (await db.query(
      "select public.ritmo_training($1, $2, $3, 'interface', $4, $5, null, $6) as result",
      [action, session, operation, version, data, undo],
    )).rows[0].result;
    const history = async () => (await db.query("select * from public.ritmo_strength_history($1)", [exercise])).rows;
    const exerciseData = { name: "Remada fictícia", modalities: ["strength", "running_strength"],
      categories: "Puxada", muscle_groups: "Costas", equipment: "Polia", technique: "Controlar o retorno",
      media_url: "https://example.com/remada", alternatives: "Remada sentada" };
    const item = { exercise_id: exercise, primary_group: "Costas", secondary_groups: "Bíceps", set_count: 3,
      reps_min: 8, reps_max: 10, load_mode: "machine", load_amount: 20, load_unit: "kg", rir: 1 };
    const sheet = { name: "Ficha fictícia", items: [item] };
    const planned = { modality: "strength", name: "Treino fictício", scheduled_on: today,
      strength_template: { id: template, version: 1 } };
    await assert.rejects(save("exercise", exercise, 0, { ...exerciseData, media_url: "javascript:alert(1)" }), { code: "23514" });
    await save("exercise", exercise, 0, exerciseData);
    const catalogOperation = randomUUID();
    assert.equal((await save("template", template, 0, sheet, catalogOperation)).version, 1);
    assert.equal((await save("template", template, 0, sheet, catalogOperation)).version, 1);
    await assert.rejects(save("template", template, 1, { ...sheet, items: [{ ...item, exercise_id: randomUUID() }] }),
      { code: "22023" });
    assert.equal((await train("create", null, planned)).version, 1);
    const edit = await train("edit", 1, { strength_items: [{ ...item, set_count: 2 }] });
    await train("undo", 2, {}, randomUUID(), edit.operation_id);
    await save("template", template, 1, { ...sheet, items: [{ ...item, load_amount: 25 }] });
    await save("exercise", exercise, 1, { ...exerciseData, name: "Remada revisada" });
    await assert.rejects(train("edit", 3, { strength_template: planned.strength_template }), { code: "PT409" });
    const sets = [
      { position: 1, set_number: 1, kind: "warmup", load_mode: "assistance", load_amount: 0, load_unit: "kg",
        reps: 10, completed: true },
      { position: 1, set_number: 2, kind: "work", load_mode: "band", load_amount: 2, load_unit: "level",
        reps: 8, rir: 0, rest_seconds: 90, completed: false, notes: "Série fictícia" },
      { position: 1, set_number: 3, kind: "work", load_mode: "bodyweight", reps: 0, completed: false },
    ];
    const data = { status: "partially_completed", performed_on: today, strength_sets: sets };
    for (const invalid of [
      { ...sets[0], position: 2 }, { ...sets[0], load_mode: "bodyweight" },
      { ...sets[0], load_unit: "level", load_mode: "machine" },
    ]) {
      await assert.rejects(train("record_execution", 3, { ...data, strength_sets: [sets[0], invalid] }));
      assert.deepEqual(await history(), []);
    }
    assert.equal((await db.query("select version from public.training_sessions where id = $1", [session])).rows[0].version, 3);
    const operation = randomUUID();
    assert.equal((await train("record_execution", 3, data, operation)).version, 4);
    assert.equal((await train("record_execution", 3, data, operation)).version, 4);
    await assert.rejects(train("record_execution", 3, { ...data, strength_sets: [] }, operation), { code: "22023" });
    await train("record_execution", 4, { status: data.status, performed_on: today, notes: "Correção fictícia" });
    const rows = await history();
    assert.deepEqual(rows.map((row) => [row.set_number, row.kind, row.load_mode, Number(row.load_amount ?? NaN),
      row.load_unit, row.reps, row.completed]), [
      [1, "warmup", "assistance", 0, "kg", 10, true],
      [2, "work", "band", 2, "level", 8, false],
      [3, "work", "bodyweight", NaN, null, 0, false],
    ]);
    assert.ok(rows.every((row) => row.session_id === session && row.prescription_version === 1
      && row.prescription.exercise_id === exercise && row.prescription.exercise_name === exerciseData.name
      && row.prescription.load_mode === "machine" && row.prescription.load_amount === 20 && row.prescription.set_count === 3));
    await assert.rejects(db.query("delete from public.training_strength_sets"), { code: "42501" });
    await actAs(other);
    assert.deepEqual(await history(), []);
    for (const table of ["training_exercises", "training_strength_templates", "training_strength_prescriptions",
      "training_strength_items", "training_strength_sets"]) {
      assert.deepEqual((await db.query(`select * from public.${table}`)).rows, []);
    }
    await assert.rejects(save("template", randomUUID(), 0, sheet), { code: "22023" });
    await db.exec("set role anon");
    await assert.rejects(history(), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);
  });

  await t.test("compartilha o exercício entre modalidades e preserva resultados e prescrição por lado", async () => {
    const exercise = randomUUID();
    const template = randomUUID();
    const strengthening = randomUUID();
    const strength = randomUUID();
    const save = (kind, id, version, data) => db.query(
      "select public.ritmo_save_strength_catalog($1, $2, $3, $4, 'codex', $5)",
      [kind, id, version, randomUUID(), data],
    );
    const train = (action, id, version, data, operation = randomUUID()) => db.query(
      "select public.ritmo_training($1, $2, $3, 'interface', $4, $5) as result",
      [action, id, operation, version, data],
    );
    const history = async () => (await db.query("select * from public.ritmo_strength_history($1)", [exercise])).rows;
    const modalities = ["strength", "running_strength"];
    const categories = ["calves", "soleus", "unilateral_stability", "isometrics", "plyometrics"];
    const exerciseData = { name: "Exercício fictício", modalities, strengthening_categories: categories };
    await assert.rejects(save("exercise", exercise, 0, { ...exerciseData, strengthening_categories: ["inexistente"] }), { code: "23514" });
    await save("exercise", exercise, 0, exerciseData);

    const sharedItem = { exercise_id: exercise, set_count: 2, reps_min: 8, reps_max: 10, rest_seconds: 60 };
    const strengtheningItem = { ...sharedItem, functional_goal: "Estabilidade", body_region: "Tornozelo",
      laterality: "per_side", duration_seconds: 40, isometric_seconds: 20, difficulty: 6, technique: "Controle",
      load_mode: "band", load_amount: 2, load_unit: "level" };
    const sheet = { name: "Ficha fictícia", modality: "running_strength", items: [strengtheningItem] };
    await save("template", template, 0, sheet);
    const scheduled = { name: "Treino fictício", scheduled_on: today };
    const fromTemplate = { ...scheduled, modality: "running_strength", strength_template: { id: template, version: 1 } };
    await assert.rejects(train("create", strength, null, { ...fromTemplate, modality: "strength" }), { code: "22023" });
    await assert.rejects(train("create", strengthening, null, { ...scheduled, modality: "running_strength",
      strength_items: [{ ...strengtheningItem, laterality: "invalid" }] }), { code: "23514" });
    await train("create", strengthening, null, fromTemplate);
    await train("create", strength, null, { ...scheduled, modality: "strength", strength_items: [sharedItem] });
    await assert.rejects(train("edit", strengthening, 1, { modality: "strength" }), { code: "22023" });
    await save("template", template, 1, { ...sheet, items: [{ ...strengtheningItem, isometric_seconds: 30 }] });
    await save("exercise", exercise, 1, { name: "Nome revisado", modalities });
    assert.deepEqual((await db.query("select id, strengthening_categories from public.training_exercises where id = $1",
      [exercise])).rows, [{ id: exercise, strengthening_categories: categories }]);

    const baseSet = { position: 1, set_number: 1, kind: "work", completed: true };
    const left = { ...baseSet, side: "left", duration_seconds: 32, isometric_seconds: 18, plyometric_contacts: 0,
      load_mode: "band", load_amount: 1, load_unit: "level" };
    const right = { ...baseSet, side: "right", isometric_seconds: 23, plyometric_contacts: 9,
      load_mode: "band", load_amount: 3, load_unit: "level" };
    const execution = { status: "partially_completed", performed_on: today };
    await assert.rejects(train("record_execution", strength, 1, { ...execution, strength_sets: [left] }), { code: "22023" });
    await train("record_execution", strength, 1, { ...execution, strength_sets: [baseSet] });
    const data = { ...execution, strength_sets: [left, right] };
    const operation = randomUUID();
    assert.equal((await train("record_execution", strengthening, 1, data, operation)).rows[0].result.version, 2);
    assert.equal((await train("record_execution", strengthening, 1, data, operation)).rows[0].result.version, 2);
    for (const [invalid, code] of [[left, "23505"], [{ ...right, plyometric_contacts: -1 }, "23514"],
      [{ ...right, isometric_seconds: "23" }, "22023"], [{ ...right, side: "invalid" }, "23514"]]) {
      await assert.rejects(train("record_execution", strengthening, 2, { ...data, strength_sets: [left, invalid] }), { code });
    }
    await train("record_execution", strengthening, 2, execution);
    const rows = await history();
    assert.equal(rows.length, 3);
    assert.equal(rows.find((row) => row.modality === "strength").side, "unspecified");
    const split = rows.filter((row) => row.modality === "running_strength");
    assert.deepEqual(split.map((row) => [row.side, row.duration_seconds, row.isometric_seconds, row.plyometric_contacts, Number(row.load_amount)]),
      [["left", 32, 18, 0, 1], ["right", null, 23, 9, 3]]);
    assert.ok(split.every((row) => row.prescription_version === 1 && row.prescription.exercise_name === exerciseData.name
      && Object.entries(strengtheningItem).every(([key, value]) => row.prescription[key] === value)));
    assert.deepEqual((await db.query("select template_id, template_version from public.training_strength_prescriptions where session_id = $1",
      [strengthening])).rows, [{ template_id: template, template_version: 1 }]);
    await actAs(other);
    assert.deepEqual(await history(), []);
    await actAs(owner);
  });

  await t.test("versiona recuperação e entrevistas e vincula decisões a alterações reversíveis", async () => {
    const interview = randomUUID();
    const save = async (kind, version, data, { id = null, sessions = [], changes = [], operation = randomUUID() } = {}) =>
      (await db.query(`select public.ritmo_save_training_assessment($1,$2,'codex',$3,$4,$5,$6,$7) as result`,
        [kind, operation, version, JSON.stringify(data), id, sessions, JSON.stringify(changes)])).rows[0].result;
    const train = (id, on, modality) => db.query("select public.ritmo_training('create',$1,$2,'codex',null,$3)",
      [id, randomUUID(), { name: "Treino fictício", modality, scheduled_on: on }]);
    const context = async (start, end, offset = 0) =>
      (await db.query("select public.ritmo_training_context($1,$2,$3) as result", [start, end, offset])).rows[0].result;
    const day = "2020-08-05";
    const recovery = { day, sleep_hours: 6.5, physical_fatigue: 0, localized_pain: [{ region: "Joelho", intensity: 0 }], hrv_ms: 42 };
    const operation = randomUUID();
    assert.equal((await context(day, day)).sessions.length, 0);
    const first = await save("recovery", 0, recovery, { operation });
    assert.deepEqual(await save("recovery", 0, recovery, { operation }), first);
    await assert.rejects(save("recovery", 0, { ...recovery, sleep_hours: 7 }, { operation }), { code: "22023" });
    await assert.rejects(save("recovery", 0, recovery), { code: "PT409" });
    await assert.rejects(save("recovery", 1, { day, muscle_fatigue: [{ region: "Quadril", intensity: 11 }] }), { code: "23514" });
    await save("recovery", 1, { ...recovery, sleep_hours: 7 });
    const recovered = (await context(day, day)).recovery[0];
    assert.equal(recovered.version, 2);
    assert.equal(recovered.physical_fatigue, 0);
    assert.equal(recovered.readiness, null);
    assert.deepEqual(recovered.localized_pain, recovery.localized_pain);
    assert.equal((await db.query("select count(*)::int as n from public.training_recovery where day = $1", [day])).rows[0].n, 2);

    const [run, strength, strengthening, foreign] = Array.from({ length: 4 }, () => randomUUID());
    await train(run, tomorrow, "running");
    await train(strength, tomorrow, "strength");
    await train(strengthening, tomorrow, "running_strength");
    await actAs(other);
    await train(foreign, tomorrow, "running");
    await actAs(owner);
    const data = { kind: "weekly_review", day: today, interviewed_at: "12:30:00", answers: [{ question: "Como foi?", answer: "Leve" }],
      structured_data: { readiness: 0 }, summary: "Sem intercorrências" };
    await assert.rejects(save("interview", 0, data, { id: interview, sessions: [run, foreign] }), { code: "23503" });
    await save("interview", 0, data, { id: interview, sessions: [run, strength] });
    const edited = { ...data, answers: [...data.answers, { question: "E o sono?", answer: "Regular" }] };
    await save("interview", 1, edited, { id: interview, sessions: [run, strength] });
    assert.deepEqual((await db.query("select answers from public.training_interviews_current where id = $1", [interview])).rows[0].answers, edited.answers);
    assert.equal((await db.query("select count(*)::int as n from public.training_interview_sessions where interview_id = $1 and interview_version = 2",
      [interview])).rows[0].n, 2);
    const justification = { justification: "A avaliação indicou manter o plano." };
    await assert.rejects(save("decision", 1, justification, { id: interview }), { code: "PT409" });
    const kept = await save("decision", 2, justification, { id: interview });
    assert.deepEqual(kept.operations, []);
    const change = { action: "reschedule", session_id: run, expected_version: 1, operation_id: randomUUID(), data: { scheduled_on: future } };
    await assert.rejects(save("decision", 2, justification, { id: interview, changes: [change, { ...change,
      session_id: strength, expected_version: 5, operation_id: randomUUID() }] }), { code: "PT409" });
    assert.equal((await db.query("select count(*)::int as n from public.training_decisions where interview_id = $1", [interview])).rows[0].n, 1);
    const adjust = { id: interview, changes: [change], operation: randomUUID() };
    const changed = await save("decision", 2, { justification: "Ajustar o horário do estímulo." }, adjust);
    assert.deepEqual(await save("decision", 2, { justification: "Ajustar o horário do estímulo." }, adjust), changed);
    assert.deepEqual((await db.query("select session_id, version_before, version_after from public.training_decision_changes where decision_id = $1",
      [changed.decision_id])).rows, [{ session_id: run, version_before: 1, version_after: 2 }]);
    await save("decision", 2, { justification: "Restaurar o dia planejado." }, { id: interview, changes: [{ action: "undo",
      session_id: run, expected_version: 2, operation_id: randomUUID(), undo_operation_id: change.operation_id }] });
    const window = await context(tomorrow, tomorrow);
    assert.ok([run, strength, strengthening].every((id) => window.sessions.some((session) => session.id === id)));
    assert.equal(window.sessions.find(({ id }) => id === run).version, 3);
    assert.equal((await context(tomorrow, tomorrow, 50)).sessions.length, 0);
    await assert.rejects(context(tomorrow, today), { code: "22023" });
    await actAs(other);
    assert.deepEqual((await db.query("select * from public.training_interviews_current where id = $1", [interview])).rows, []);
    assert.deepEqual((await db.query("select * from public.training_decision_changes where decision_id = $1", [changed.decision_id])).rows, []);
    assert.deepEqual((await context(day, day)).recovery, []);
    assert.ok((await context(tomorrow, tomorrow)).sessions.every((session) => session.id === foreign));
    await db.exec("set role anon");
    await assert.rejects(context(day, day), { code: "42501" });
    await assert.rejects(save("recovery", 0, recovery), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);
  });
  await t.test("consolida as três modalidades por semana, com agenda vigente e cobertura explícita", async () => {
    const week = "2018-10-29";
    const saturday = "2018-11-03";
    const sunday = "2018-11-04";
    const monday = "2018-11-05";
    const run = randomUUID();
    const lift = randomUUID();
    const strengthening = randomUUID();
    const exercise = randomUUID();
    const train = (action, id, version, data = {}) => db.query(
      "select public.ritmo_training($1, $2, $3, 'codex', $4, $5)", [action, id, randomUUID(), version, data]);
    const metrics = async (date = week, modality = null) => (await db.query(
      "select public.ritmo_training_context(metrics_week => $1, metrics_modality => $2) as result", [date, modality])).rows[0].result;
    await db.query("select public.ritmo_save_strength_catalog('exercise', $1, 0, $2, 'codex', $3)", [exercise, randomUUID(), {
      name: "Exercício fictício", modalities: ["strength", "running_strength"],
    }]);
    const item = { exercise_id: exercise, set_count: 4 };
    await train("create", run, null, { name: "Longão fictício", modality: "running", scheduled_on: "2018-10-28",
      running_type: "long", running_blocks: [{ kind: "work", repetitions: 2, pace_min_seconds: 330, pace_max_seconds: 390 }] });
    await train("reschedule", run, 1, { scheduled_on: saturday });
    await train("create", lift, null, { name: "Musculação fictícia", modality: "strength", scheduled_on: sunday,
      strength_items: [{ ...item, primary_group: "Quadríceps", secondary_groups: "quadríceps, Glúteos" }] });
    await train("create", strengthening, null, { name: "Fortalecimento fictício", modality: "running_strength", scheduled_on: monday,
      strength_items: [{ ...item, body_region: "Tornozelo", difficulty: 6, laterality: "per_side" }] });
    const cancelled = randomUUID();
    const missed = randomUUID();
    for (const id of [cancelled, missed]) {
      await train("create", id, null, { name: "Corrida fictícia", modality: "running", scheduled_on: week });
    }
    await train("cancel", cancelled, 1);
    await train("miss", missed, 1);
    const runResult = { status: "completed", performed_on: saturday, performed_time: "23:00", duration_minutes: 40, pse: 8,
      running_results: { overall: { distance_m: 5000, time_seconds: 1800, hr: 150, ascent_m: 15, zone_seconds: { Z2: 900 } },
        blocks: [{ block: 1, metrics: { pace_seconds: 365, zone_seconds: { Z2: 600 } },
          repetitions: [{ repetition: 1, metrics: { pace_seconds: 360, zone_seconds: { Z2: 300 } } }] }] } };
    await train("record_execution", run, 2, runResult);
    const prior = randomUUID();
    await train("create", prior, null, { name: "Longão anterior fictício", modality: "running", scheduled_on: "2018-10-27",
      running_type: "long" });
    await train("record_execution", prior, 1, { status: "completed", performed_on: "2018-10-27",
      running_results: { overall: { distance_m: 5000, time_seconds: 1840, hr: 155, ascent_m: 25 } } });
    const set = { position: 1, kind: "work", completed: true };
    const liftResult = { status: "partially_completed", performed_on: sunday, performed_time: "03:00", duration_minutes: 30, pse: 7,
      strength_sets: [
        { ...set, set_number: 1, load_mode: "free_weight", load_amount: 20, load_unit: "kg", reps: 6, rir: 0 },
        { ...set, set_number: 2, completed: false, load_mode: "machine", load_amount: 40, load_unit: "lb", reps: 5, rir: 0 },
        { ...set, set_number: 3, kind: "warmup", load_mode: "free_weight", load_amount: 5, load_unit: "kg", reps: 10, rir: 0 },
        { ...set, set_number: 4, load_mode: "bodyweight", reps: 0 },
      ] };
    await train("record_execution", lift, 1, liftResult);
    const strengtheningResult = { status: "completed", performed_on: sunday, pse: 7, strength_sets: [
      { ...set, set_number: 1, side: "left", load_mode: "band", load_amount: 2, load_unit: "level", isometric_seconds: 20, plyometric_contacts: 0 },
      { ...set, set_number: 1, side: "right", completed: false, load_mode: "band", load_amount: 3, load_unit: "level", isometric_seconds: 30, plyometric_contacts: 8 },
    ] };
    await train("record_execution", strengthening, 1, strengtheningResult);
    await db.query("select public.ritmo_save_training_assessment('recovery', $1, 'codex', 0, $2)", [randomUUID(), {
      day: sunday, physical_fatigue: 0, muscle_soreness: [{ region: "Tornozelo", intensity: 2 }],
    }]);

    const current = await metrics(sunday);
    assert.equal(current.week_start, week);
    assert.equal(current.week_end, sunday);
    assert.deepEqual(current.total, { frequency: 3, minutes: 70, duration_count: 2, average_pse: 7.33, pse_count: 3,
      load: 530, load_count: 2, eligible: 3, completed: 1, partial: 1, adherence: 33.3 });
    assert.deepEqual(current.sessions.map(({ load }) => load), [320, 210, null]);
    assert.deepEqual(current.intensity.intervals.map(({ gap, unit, lower_limbs }) => [gap, unit, lower_limbs]),
      [[3, "hours", true], [0, "days", true]]);
    assert.equal(current.recovery_summary.average_fatigue, 0);
    assert.deepEqual(current.strength.volume.map(({ load_unit, volume }) => [load_unit, volume]), [["kg", 120], ["lb", 200]]);
    assert.deepEqual(current.strength.groups, [{ muscle_group: "glúteos", sessions: 1, work_sets: 3 },
      { muscle_group: "quadríceps", sessions: 1, work_sets: 3 }]);
    assert.equal(current.series.find(({ estimated_1rm }) => estimated_1rm !== null).estimated_1rm, 24);
    assert.deepEqual(current.strengthening.regions, [{ body_region: "tornozelo", sessions: 1, sets: 2, reps: null, reps_count: 0,
      duration_seconds: null, duration_count: 0, isometric_seconds: 50, isometric_count: 2, contacts: 8, contacts_count: 2 }]);
    assert.deepEqual(current.series.filter(({ modality }) => modality === "running_strength").map(({ side, load_amount }) => [side, load_amount]),
      [["left", 2], ["right", 3]]);
    assert.equal(current.running.distance_km, 5);
    assert.equal(current.running.average_pace_seconds, 360);
    assert.equal(current.running.average_hr, 150);
    assert.deepEqual(current.running.zones, [{ zone: "Z2", seconds: 900, sessions: 1 }]);
    assert.deepEqual(current.running.pace_comparison.map(({ pace_seconds }) => pace_seconds), [365, 360]);
    assert.equal(current.running.efficiency[0].sample, 2);
    assert.equal(current.running.long_runs.length, 2);
    assert.equal(current.running.records.find(({ category }) => category === "fastest").id, run);

    const filtered = await metrics(week, "strength");
    assert.deepEqual(filtered.total, current.total);
    assert.deepEqual(filtered.by_modality, current.by_modality);
    assert.deepEqual(filtered.sessions.map(({ id }) => id), [lift]);
    assert.deepEqual(filtered.running.records, []);
    assert.equal((await metrics("2018-10-28")).total.eligible, 1);
    assert.equal((await metrics(monday)).total.completed, 1);
    await train("record_execution", strengthening, 2, { ...strengtheningResult, duration_minutes: 0, performed_on: monday });
    assert.equal((await metrics()).total.frequency, 2);
    assert.deepEqual((await metrics(monday)).sessions.map(({ id, load }) => [id, load]), [[strengthening, 0]]);
    await train("record_execution", run, 3, { ...runResult, duration_minutes: 45,
      running_results: { ...runResult.running_results, overall: { distance_m: 5100, time_seconds: 1850 } } });
    const corrected = await metrics();
    assert.equal(corrected.total.load, 570);
    assert.equal(corrected.running.distance_km, 5.1);
    assert.deepEqual(corrected.running.zones, [{ zone: "Z2", seconds: 600, sessions: 1 }]);
    await assert.rejects(metrics(week, "unknown"), { code: "22023" });
    await assert.rejects(metrics(null), { code: "22023" });
    const futureOnly = randomUUID();
    await train("create", futureOnly, null, { name: "Treino futuro fictício", modality: "strength", scheduled_on: "9998-01-01" });
    assert.equal((await metrics("9998-01-01")).total.eligible, 0);
    await actAs(other);
    const empty = await metrics();
    assert.equal(empty.total.frequency, 0);
    assert.equal(empty.total.load, null);
    assert.deepEqual(empty.series, []);
    assert.deepEqual(empty.recovery, []);
    await db.exec("set role anon");
    await assert.rejects(metrics(), { code: "42501" });
    await db.exec("set role authenticated");
    await actAs(owner);
  });

  await t.test("remove o projeto vinculado de todas as versões e preserva o histórico esportivo", async () => {
    const [project, foreignProject, category, goal, race, session] = Array.from({ length: 6 }, () => randomUUID());
    for (const [user, id] of [[owner, project], [other, foreignProject]]) {
      await actAs(user);
      await db.query("select public.ritmo_category('create', $1, 'Esporte fictício')", [category]);
      await db.query("select public.ritmo_create_project($1, 'Projeto fictício', $2)", [id, category]);
    }
    await actAs(owner);
    const readPlan = async () => (await db.query("select public.ritmo_training_plan() as plan")).rows[0].plan;
    const savePlan = (version, data, id, undo = null) => db.query(
      "select public.ritmo_save_training_plan($1, $2, 'codex', $3, $4)", [version, id, data, undo]);
    const train = (action, version, data) => db.query("select public.ritmo_training($1, $2, $3, 'codex', $4, $5)",
      [action, session, randomUUID(), version, data]);
    await train("create", null, { name: "Corrida fictícia", modality: "running", scheduled_on: today });
    await train("record_execution", 1, { status: "completed", performed_on: today, duration_minutes: 30 });
    const plan = await readPlan();
    const objective = { id: goal, name: "Objetivo fictício", modality: "running", priority: 1 };
    const data = { availability: [], cycles: [], links: [], goals: [{ ...objective, project_id: project }],
      races: [{ id: race, name: "Prova fictícia", race_on: today, distance_m: 5000, priority: 1 }] };
    await assert.rejects(savePlan(plan.version, { ...data, goals: [{ ...objective, project_id: foreignProject }] }, randomUUID()),
      { code: "23503" });
    assert.equal((await readPlan()).version, plan.version);
    await savePlan(plan.version, data, randomUUID());
    assert.equal((await readPlan()).goals[0].project_id, project);
    const latest = randomUUID();
    await savePlan(plan.version + 1, { ...data, goals: [objective] }, latest);
    assert.equal((await readPlan()).goals[0].project_id, project);
    await db.query("select public.ritmo_delete_project($1)", [project]);
    assert.deepEqual((await readPlan()).goals, [{ ...objective, project_id: null }]);
    await savePlan(plan.version + 2, null, randomUUID(), latest);
    assert.deepEqual((await readPlan()).goals, [{ ...objective, project_id: null }]);
    assert.equal((await readPlan()).races[0].id, race);
    assert.deepEqual((await db.query("select id, status from public.training_sessions where id = $1", [session])).rows,
      [{ id: session, status: "completed" }]);
    assert.deepEqual((await db.query("select duration_minutes from public.training_executions where session_id = $1", [session])).rows,
      [{ duration_minutes: 30 }]);
  });

  await t.test("lê hábitos vinculados na data da recuperação e protege vínculos entre contas", async () => {
    const [hydration, foreignHabit] = Array.from({ length: 2 }, () => randomUUID());
    await actAs(other);
    await db.query("insert into public.habits (id, title) values ($1, 'Hábito de outra conta')", [foreignHabit]);
    await actAs(owner);
    await db.query("insert into public.habits (id, title) values ($1, 'Beber água')", [hydration]);
    await db.query("select public.ritmo_set_habit_done($1, $2, true, false)", [habit, yesterday]);
    const save = (version, data, operation = randomUUID()) => db.query(
      "select public.ritmo_save_training_assessment('recovery', $1, 'codex', $2, $3) as result", [operation, version, data]);
    const recover = async () => (await db.query("select public.ritmo_training_context($1::date, $1::date) as result", [yesterday])).rows[0].result.recovery[0];
    const data = { day: yesterday, sleep_hours: 7, sleep_habit_id: habit, hydration_habit_id: hydration };
    const result = await recover();
    const version = result?.version ?? 0;
    await assert.rejects(save(version, { ...data, sleep_habit_id: foreignHabit }), { code: "23503" });
    const operation = randomUUID();
    assert.deepEqual((await save(version, data, operation)).rows, (await save(version, data, operation)).rows);
    await save(version + 1, { day: yesterday, sleep_hours: 8 });
    assert.deepEqual((await recover()).habit_context, {
      sleep: { id: habit, title: "Dormir 8 horas", done: true },
      hydration: { id: hydration, title: "Beber água", done: null },
    });
    assert.equal((await recover()).sleep_hours, 8);
    await db.query("select public.ritmo_set_habit_done($1, $2, false, false)", [habit, yesterday]);
    assert.equal((await recover()).habit_context.sleep.done, false);
    await save(version + 2, { day: yesterday, sleep_hours: 8, hydration_habit_id: null });
    assert.equal((await recover()).habit_context.hydration, undefined);
    await actAs(other);
    assert.equal(await recover(), undefined);
    await actAs(owner);
  });

  await t.test("Biblioteca isola capas, preserva tarefas e registra uma sessão por conclusão", async () => {
    const reader = randomUUID();
    await db.exec("reset role");
    await db.query("insert into auth.users values ($1)", [reader]);
    await db.exec("set role authenticated");
    await actAs(reader);
    const book = randomUUID(), cycle = randomUUID(), task = randomUUID();
    await db.query("select ritmo_add_library_cycle($1,$2,$3,$4)", [book, cycle,
      { status: "completed", completed_year: 2010, completion_precision: "year", notes: "Memória" }, { title: "Ilha" }]);
    await db.query("update library_cycles set page_refs='p. 10', summary='Ação' where id=$1", [cycle]);
    assert.deepEqual((await db.query("select year, completed_on from library_achievements where id=$1", [cycle])).rows,
      [{ year: 2010, completed_on: null }]);
    await db.query("select ritmo_add_library_cycle($1,$2,$3,$4)", [randomUUID(), randomUUID(),
      { status: "completed", completion_precision: "unknown" }, { title: "Sem ano" }]);
    assert.equal((await db.query("select * from library_achievements")).rows.length, 1);
    const path = reader + "/" + book;
    const upload = () => db.query("insert into storage.objects(bucket_id,name) values ('library-covers',$1)", [path]);
    const replace = () => db.query("update storage.objects set updated_at=now() where name=$1 returning id", [path]);
    const remove = () => db.query("delete from storage.objects where name=$1 returning id", [path]);
    const erase = () => db.query("delete from library_books where id=$1 returning id", [book]);
    await upload();
    assert.equal((await erase()).rows.length, 0);
    await db.query("select ritmo_task('create',$1,task_title=>'Ler',task_priority=>2,task_date=>$2,task_effort_level=>3)", [task, today]);
    const link = () => db.query("insert into library_task_links(task_id,book_id) values ($1,$2)", [task, book]);
    await actAs(other);
    await assert.rejects(link(), { code: "42501" });
    await actAs(reader);
    await link();
    await db.query("delete from library_task_links where task_id=$1", [task]);
    await link();
    const session = () => db.query("select ritmo_task_reading($1,$2,$3,2,$4)", [task, book, cycle,
      { read_on: today, unit: "pages", start_position: 0, end_position: 10, duration_minutes: 15 }]);
    await assert.rejects(session(), { code: "P0002" });
    await write("complete", task, 1);
    const scores = (await read()).scores;
    assert.equal((await db.query("select effort_level from tasks where id=$1", [task])).rows[0].effort_level, 3);
    await actAs(other);
    assert.equal((await db.query("select * from library_covers")).rows.length, 0);
    assert.equal((await db.query("select * from library_task_links")).rows.length, 0);
    assert.equal((await db.query("select * from library_achievements")).rows.length, 0);
    await assert.rejects(upload(), { code: "42501" });
    assert.equal((await replace()).rows.length, 0);
    assert.equal((await remove()).rows.length, 0);
    await assert.rejects(session(), { code: "P0002" });
    await actAs(reader);
    assert.equal((await replace()).rows.length, 1);
    assert.equal((await remove()).rows.length, 1);
    await session();
    await session();
    assert.deepEqual((await db.query("select duration_minutes from library_sessions where task_id=$1", [task])).rows, [{ duration_minutes: 15 }]);
    assert.deepEqual((await read()).scores, scores);
    const second = randomUUID();
    await write("create", second, null, "Revisar", 2, today);
    await db.query("insert into library_task_links(task_id,book_id) values ($1,$2)", [second, book]);
    await write("complete", second, 1);
    await db.query("select ritmo_delete_completed_task($1)", [task]);
    assert.deepEqual((await db.query("select task_id, duration_minutes from library_sessions where id=$1", [task])).rows,
      [{ task_id: null, duration_minutes: 15 }]);
    assert.equal((await erase()).rows.length, 1);
    assert.deepEqual((await db.query("select status from tasks where id=$1", [second])).rows, [{ status: "completed" }]);
    assert.equal((await db.query("select * from library_task_links")).rows.length, 0);
  });
});
