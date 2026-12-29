import assert from "node:assert/strict";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { applySupabaseMigrations } from "../.github/scripts/apply-supabase-migrations.mjs";

const ref = "abcdefghijklmnopqrst";
const token = "token-de-teste";
const baseline = { version: "20261229020801", name: "ritmo_training_assessments" };
const metrics = { version: "20261229130945", name: "ritmo_training_metrics" };
const integrations = { version: "20261229131015", name: "ritmo_training_integrations" };
const sql = "begin; select 1; commit;\n";

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), "ritmo-migrations-"));
  const files = ["20261228000008_ritmo_training_integrations.sql", "20261228000007_ritmo_training_metrics.sql", "20261223000000_ritmo.sql"];
  await Promise.all(files.map((file) => writeFile(join(directory, file), sql)));
  t.after(async () => {
    await Promise.all(files.map((file) => unlink(join(directory, file))));
    await rmdir(directory);
  });
  return pathToFileURL(directory + sep);
}

test("aplica em ordem e retoma pelo nome quando a versão remota é diferente", async (t) => {
  const directory = await fixture(t);
  const history = [baseline];
  const submitted = [];
  let fails = true;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, `https://api.supabase.com/v1/projects/${ref}/database/migrations`);
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    if (options.method === "GET") return Response.json(history.toReversed());
    const body = JSON.parse(options.body);
    submitted.push(body);
    if (body.name === metrics.name) history.push(metrics);
    else if (fails) return new Response(null, { status: 503 });
    else history.push(integrations);
    return Response.json({});
  });

  await assert.rejects(applySupabaseMigrations(ref, token, directory), /HTTP 503 em ritmo_training_integrations/);
  fails = false;
  assert.deepEqual(await applySupabaseMigrations(ref, token, directory), [integrations.name]);
  assert.deepEqual(await applySupabaseMigrations(ref, token, directory), []);
  assert.deepEqual(submitted, [metrics.name, integrations.name, integrations.name].map((name) => ({ name, query: sql })));
});

test("bloqueia implantação com configuração ausente, base ausente ou histórico divergente", async (t) => {
  const directory = await fixture(t);
  let history = [];
  const fetch = t.mock.method(globalThis, "fetch", async (_url, { method }) => {
    assert.equal(method, "GET");
    return Response.json(history);
  });

  await assert.rejects(applySupabaseMigrations(ref, "", directory), /Configure SUPABASE_PROJECT_REF/);
  assert.equal(fetch.mock.callCount(), 0);
  await assert.rejects(applySupabaseMigrations(ref, token, directory), /migração 4A de produção/);
  history = [baseline, integrations];
  await assert.rejects(applySupabaseMigrations(ref, token, directory), /histórico do Supabase diverge/);
});
