import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { completionLabel, completionOrder, completionYear, groupReadings, readingCounts, readingYear } from
  "../app/(workspace)/biblioteca/library-model.ts";

test("Biblioteca grava o primeiro ciclo atomicamente e protege dados entre duas contas", async (t) => {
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
