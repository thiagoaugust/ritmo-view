import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { annualStats, completionLabel, completionOrder, completionYear, cycleProgress, goalProgress, groupReadings,
  libraryTotals, positionOf, readingCounts, readingMarkdown, readingYear } from
  "../app/(workspace)/biblioteca/library-model.ts";

test("Markdown preserva acentos e referências apenas da leitura escolhida", () => {
  const book = { title: "Memórias", authors: ["João"], tags: [] };
  const cycle = { cycle_number: 2, status: "completed", completed_year: 2010, notes: "Releitura",
    reflections: "Reflexão", page_refs: "p. 42–45" };
  const md = readingMarkdown({ book, cycle });
  for (const value of ["# Memórias", "João", "Leitura** · 2", "Conclusão** · 2010", "Releitura", "Reflexão", "p. 42–45"]) {
    assert.ok(md.includes(value));
  }
  assert.doesNotMatch(md, /undefined|null|01\/01\/2010/);
});

async function libraryDb(t) {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = randomUUID();
  const other = randomUUID();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema ritmo_private;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated;
  `);
  await db.query("insert into auth.users values ($1), ($2)", [owner, other]);
  await db.exec(await readFile(new URL("../supabase/migrations/20270101000000_ritmo_library.sql", import.meta.url), "utf8"));
  async function signIn(user) {
    await db.exec("set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  }
  const add = (bookId, cycleId, cycle, book = null, previous = null) => db.query(
    "select public.ritmo_add_library_cycle($1, $2, $3, $4, $5)", [bookId, cycleId, cycle, book, previous],
  );
  return { db, owner, other, signIn, add };
}

test("Biblioteca grava o primeiro ciclo atomicamente e protege dados entre duas contas", async (t) => {
  const { db, owner, other, signIn, add } = await libraryDb(t);
  const book = randomUUID();
  const first = randomUUID();
  const second = randomUUID();
  const unknownBook = randomUUID();
  const unknown = randomUUID();
  const want = { status: "want" };
  const metadata = { title: "Cartografia imaginária", favorite: true, authors: ["Autora fictícia"], pages: 120 };
  const reading = { status: "reading", started_on: "2009-12-20" };
  const completed = { status: "completed", completion_precision: "day", completed_on: "2010-01-02", rating: 4, notes: "Primeiro ciclo." };
  await signIn(owner);
  await assert.rejects(add(book, first, { status: "completed" }, metadata), { code: "23514" });
  assert.equal((await db.query("select id from public.library_books")).rows.length, 0);
  await add(book, first, want, metadata);
  await add(book, first, want, metadata);
  assert.equal((await db.query("select id from public.library_cycles")).rows.length, 1);
  assert.equal((await db.query("update public.library_cycles set status = $1, started_on = $2 where id = $3 and version = 1",
    [reading.status, reading.started_on, first])).affectedRows, 1);
  await db.query("update public.library_cycles set position = 75 where id = $1 and version = 2", [first]);
  await db.query("update public.library_cycles set status = 'paused' where id = $1 and version = 3", [first]);
  assert.equal((await db.query("update public.library_cycles set status = 'abandoned' where id = $1 and version = 3", [first])).affectedRows, 0);
  await db.query("update public.library_cycles set status = 'reading' where id = $1 and version = 4", [first]);
  await assert.rejects(add(book, second, reading, null, first), { code: "40001" });
  await db.query(`update public.library_cycles set status = $1, completion_precision = $2, completed_on = $3,
    rating = $4, notes = $5 where id = $6 and version = 5`, [...Object.values(completed), first]);
  await add(book, second, { status: "completed", completion_precision: "year", completed_year: 2010 }, null, first);
  await add(book, second, reading, null, first);
  await assert.rejects(add(book, randomUUID(), reading, null, first), { code: "40001" });
  await add(unknownBook, unknown, { status: "completed", completion_precision: "unknown" }, { title: "Registro sem data" });
  await db.query("update public.library_books set archived_at = now() where id = $1 and version = 1", [book]);
  const { rows: history } = await db.query(`
    select c.id, c.cycle_number, c.status, c.started_on::text, c.completed_on::text, c.completed_year, c.position, c.rating, c.notes
    from public.library_cycles c join public.library_books b on (b.user_id, b.id) = (c.user_id, c.book_id)
    where b.archived_at is not null order by c.cycle_number
  `);
  assert.deepEqual(history, [
    { id: first, cycle_number: 1, status: "completed", started_on: reading.started_on, completed_on: completed.completed_on,
      completed_year: null, position: 75, rating: 4, notes: "Primeiro ciclo." },
    { id: second, cycle_number: 2, status: "completed", started_on: null, completed_on: null,
      completed_year: 2010, position: null, rating: null, notes: null },
  ]);
  await assert.rejects(add(book, randomUUID(), reading, null, second), { code: "22023" });

  await signIn(other);
  const otherBook = randomUUID();
  await add(otherBook, randomUUID(), want, { title: "Minha obra fictícia" });
  assert.deepEqual((await db.query("select id from public.library_books")).rows, [{ id: otherBook }]);
  assert.equal((await db.query("select id from public.library_cycles")).rows.length, 1);
  assert.equal((await db.query("update public.library_books set title = 'Alterada' where id = $1", [book])).affectedRows, 0);
  assert.equal((await db.query("update public.library_cycles set position = 0 where id = $1", [first])).affectedRows, 0);
  assert.equal((await db.query("delete from public.library_books where id = $1", [book])).affectedRows, 0);
  await assert.rejects(add(book, randomUUID(), want, null, second), { code: "P0002" });
  await assert.rejects(db.query("update public.library_cycles set book_id = $1", [book]), { code: "42501" });
  await db.exec("reset role");
  await assert.rejects(db.query(`insert into public.library_cycles (user_id, id, book_id, cycle_number, status)
    values ($1, $2, $3, 1, 'want')`, [other, randomUUID(), book]), { code: "23503" });
  await db.exec("set role anon");
  await assert.rejects(db.query("select id from public.library_books"), { code: "42501" });
  await assert.rejects(add(randomUUID(), randomUUID(), want, metadata), { code: "42501" });
  await signIn(owner);
  await db.query("delete from public.library_books where id = $1 and version = 2", [book]);
  assert.deepEqual((await db.query("select id from public.library_cycles")).rows, [{ id: unknown }]);
});

test("sessões atualizam a posição atomicamente, preservam avanço rápido e isolam sessões e metas", async (t) => {
  const { db, owner, other, signIn, add } = await libraryDb(t);
  const book = randomUUID();
  const cycle = randomUUID();
  const audioBook = randomUUID();
  const audioCycle = randomUUID();
  const jan = randomUUID();
  const dec = randomUUID();
  const reading = { status: "reading", started_on: "2023-12-28" };
  await signIn(owner);
  await add(book, cycle, { ...reading, position: 20 }, { title: "Atlas fictício", pages: 120 });
  await db.exec("reset role");
  await db.exec(await readFile(new URL("../supabase/migrations/20270101000001_ritmo_library_sessions.sql", import.meta.url), "utf8"));
  await signIn(owner);
  await add(audioBook, audioCycle, reading, { title: "Áudio fictício", format: "audiobook", audio_minutes: 120 });
  const entry = { read_on: "2024-01-02", unit: "pages", start_position: 20, end_position: 50, duration_minutes: 30, notes: "Observação fictícia." };
  const addSession = (bookId, cycleId, sessionId, version, data) => db.query(
    "select public.ritmo_add_library_session($1, $2, $3, $4, $5) as id", [bookId, cycleId, sessionId, version, data],
  );
  const position = async (id) => (await db.query("select position, audio_unit, audio_position, version from public.library_cycles where id = $1", [id])).rows[0];
  await assert.rejects(addSession(book, cycle, jan, 1, { ...entry, end_position: 19 }), { code: "23514" });
  await assert.rejects(addSession(book, audioCycle, jan, 1, entry), { code: "P0002" });
  assert.equal((await db.query("select id from public.library_sessions")).rows.length, 0);
  assert.deepEqual(await position(cycle), { position: 20, audio_unit: null, audio_position: null, version: 1 });
  assert.deepEqual((await addSession(book, cycle, jan, 1, entry)).rows, [{ id: jan }]);
  await db.query("update public.library_cycles set position = 80 where id = $1 and version = 2", [cycle]);
  await addSession(book, cycle, jan, 1, entry);
  await assert.rejects(addSession(book, cycle, dec, 2, entry), { code: "40001" });
  await addSession(book, cycle, dec, 3, { ...entry, read_on: "2023-12-28", start_position: 0, end_position: 20 });
  assert.deepEqual(await position(cycle), { position: 80, audio_unit: null, audio_position: null, version: 3 });
  assert.equal((await db.query("select sum(end_position - start_position)::integer as pages from public.library_sessions")).rows[0].pages, 50);
  await assert.rejects(addSession(audioBook, audioCycle, jan, 1, entry), { code: "23505" });
  await assert.rejects(addSession(audioBook, audioCycle, randomUUID(), 1, entry), { code: "22023" });
  await assert.rejects(addSession(audioBook, audioCycle, randomUUID(), 1, { ...entry, unit: "minutes", end_position: 121 }), { code: "22023" });
  await assert.rejects(addSession(audioBook, audioCycle, randomUUID(), 1, { ...entry, unit: "percent", end_position: 101 }), { code: "23514" });
  await addSession(audioBook, audioCycle, randomUUID(), 1, { ...entry, unit: "minutes" });
  assert.deepEqual(await position(audioCycle), { position: null, audio_unit: "minutes", audio_position: 50, version: 2 });
  await addSession(audioBook, audioCycle, randomUUID(), 2, { ...entry, unit: "percent" });
  assert.deepEqual(await position(audioCycle), { position: null, audio_unit: "percent", audio_position: 50, version: 3 });
  await db.exec("insert into public.library_goals (year, books, pages, hours, days) values (2024, 12, 500, 50.5, 366)");
  await assert.rejects(db.exec("insert into public.library_goals (year, days) values (2023, 366)"), { code: "23514" });
  await db.exec("update public.library_goals set books = null where year = 2024 and version = 1");
  assert.deepEqual((await db.query("select books, version from public.library_goals")).rows, [{ books: null, version: 2 }]);

  await signIn(other);
  assert.equal((await db.query("select id from public.library_sessions")).rows.length, 0);
  assert.equal((await db.query("update public.library_goals set books = 1 where year = 2024")).affectedRows, 0);
  assert.equal((await db.query("select year from public.library_goals")).rows.length, 0);
  await db.exec("insert into public.library_goals (year, books) values (2024, 2)");
  await assert.rejects(addSession(book, cycle, randomUUID(), 3, entry), { code: "P0002" });
  await assert.rejects(db.exec("insert into public.library_sessions default values"), { code: "42501" });
  await assert.rejects(db.query("insert into public.library_goals (user_id, year) values ($1, 2025)", [owner]), { code: "42501" });
  await db.exec("reset role");
  await assert.rejects(db.query(`insert into public.library_sessions values
    ($1, $2, $3, $4, '2024-01-02', 'pages', 0, 1, 30, null)`, [other, randomUUID(), book, cycle]), { code: "23503" });
  await db.exec("set role anon");
  await assert.rejects(db.query("select id from public.library_sessions"), { code: "42501" });
  await assert.rejects(db.query("select year from public.library_goals"), { code: "42501" });
  await assert.rejects(addSession(book, cycle, randomUUID(), 3, entry), { code: "42501" });
  await signIn(owner);
  await db.query("update public.library_books set archived_at = now() where id = $1", [book]);
  assert.equal((await db.query("select id from public.library_sessions where book_id = $1", [book])).rows.length, 2);
  await db.query("delete from public.library_books where id = $1", [book]);
  assert.equal((await db.query("select id from public.library_sessions where book_id = $1", [book])).rows.length, 0);
});

test("metas e estatísticas usam datas de origem e excluem avanço rápido e áudio da soma de páginas", () => {
  const book = { id: "atlas", pages: 120, authors: ["Autora"], category: "Ficção", favorite: true, archived_at: "2024-08-01" };
  const cycle = { status: "completed", started_on: "2023-12-27", completed_on: "2024-01-04", position: 90, rating: 4 };
  const readings = [
    { book, cycle },
    { book, cycle: { status: "completed", completed_year: 2024, rating: 5 } },
    { book: { ...book, id: "outro", pages: 80 }, cycle: { status: "completed" } },
  ];
  const session = (read_on, start_position, end_position, duration_minutes, unit = "pages") =>
    ({ read_on, start_position, end_position, duration_minutes, unit });
  const december = session("2023-12-31", 0, 20, 40);
  const january = [session("2024-01-02", 20, 25, 30), session("2024-01-02", 25, 30, 15), session("2024-01-02", 0, 50, 15, "percent")];
  const sessions = [december, ...january];
  const previous = annualStats(2023, readings, sessions);
  const current = annualStats(2024, readings, sessions);
  assert.deepEqual(previous.totals, { books: 0, cycles: 0, pages: 20, minutes: 40, days: 1, workPages: 0, topRating: 0,
    authors: 0, categories: 0, favorites: 0 });
  assert.deepEqual(current.totals, { books: 1, cycles: 2, pages: 10, minutes: 60, days: 1, workPages: 240, topRating: 5,
    authors: 1, categories: 1, favorites: 1 });
  assert.equal(current.monthly[0].cycles, 1);
  assert.equal(current.monthly[0].pages, 10);
  assert.equal(previous.monthly[11].minutes, 40);
  assert.equal(current.withoutMonth, 1);
  assert.equal(libraryTotals(readings, sessions).workPages, 320);
  assert.equal(libraryTotals(readings, sessions).cycles, 3);
  const targets = { books: 2, pages: 20, hours: 2, days: 2 };
  assert.deepEqual(goalProgress(2024, current.totals, targets, "2024-12-25").map(
    ({ achieved, remaining, percent, pace }) => [achieved, remaining, percent, pace],
  ), [[1, 1, 50, 1], [10, 10, 50, 10], [1, 1, 50, 1], [1, 1, 50, 1]]);
  assert.equal(goalProgress(2024, current.totals, targets, "2025-01-01")[0].pace, null);

  const reading = { book, cycle: { ...cycle, status: "reading" } };
  for (const [position, percent] of [[null, null], [0, 0], [75, 62.5], [120, 100], [121, 100]]) {
    assert.equal(positionOf({ book, cycle: { position } }).percent, percent);
  }
  assert.equal(positionOf({ ...reading, book: { ...book, pages: null } }).percent, null);
  const partial = cycleProgress(reading, january, "2024-01-06");
  assert.deepEqual(partial, { unit: "pages", remaining: 30, percent: 75, average: 5, speed: 40 / 3, estimate: null });
  assert.equal(cycleProgress(reading, [december, ...january], "2024-01-06").estimate, "2024-01-09");
  const audio = { book: { format: "audiobook", audio_minutes: 120 }, cycle: { audio_unit: "minutes", audio_position: 30 } };
  assert.deepEqual(positionOf(audio, "percent"), { unit: "percent", position: 25, total: 100, percent: 25 });
  assert.equal(cycleProgress(audio, [session("2024-01-02", 0, 30, 15, "minutes")], "2024-01-06").speed, 120);
  assert.equal(cycleProgress({ ...audio, book: { format: "audiobook", audio_minutes: null } }, [], "2024-01-06").percent, null);
});

test("trajetória separa ano exato, ano aproximado e ano desconhecido sem duplicar a obra nos totais", () => {
  const book = { id: "obra", authors: ["Alguém", "Outra pessoa"], category: "Ficção" };
  const day = { status: "completed", started_on: "2009-12-20", completed_on: "2010-01-02", rating: 4 };
  const year = { status: "completed", completed_year: 2010 };
  const unknown = { status: "completed", started_on: "2009-12-20" };
  const readings = [unknown, year, day].map((cycle) => ({ book, cycle })).sort(completionOrder);
  assert.deepEqual(readings.map(({ cycle }) => cycle), [day, year, unknown]);
  assert.deepEqual(readings.map(({ cycle }) => completionYear(cycle)), [2010, 2010, null]);
  assert.deepEqual(readings.map(({ cycle }) => readingYear(cycle)), [2010, 2010, null]);
  assert.deepEqual(readings.map(({ cycle }) => completionLabel(cycle)), ["02/01/2010", "2010", "Ano desconhecido"]);
  assert.deepEqual(readingCounts(readings.slice(0, 2)), { books: 1, cycles: 2 });
  assert.deepEqual(readingCounts(readings), { books: 1, cycles: 3 });
  assert.deepEqual(groupReadings(readings, "year").map(([label]) => label), ["2010", "Ano desconhecido"]);
  assert.deepEqual(groupReadings(readings, "decade").map(([label]) => label), ["Década de 2010", "Ano desconhecido"]);
  assert.deepEqual(groupReadings(readings, "author").map(([label]) => label), ["Alguém", "Outra pessoa"]);
  assert.deepEqual(groupReadings(readings, "category").map(([label]) => label), ["Ficção"]);
  assert.deepEqual(groupReadings(readings, "rating").map(([label]) => label), ["4 de 5 estrelas", "Sem avaliação"]);
});
