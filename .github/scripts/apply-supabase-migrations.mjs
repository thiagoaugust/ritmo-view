import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

// The migrations through 4A were deployed manually under different remote versions.
const baseline = { local: "20261228000006", version: "20261229020801", name: "ritmo_training_assessments" };

export async function applySupabaseMigrations(projectRef, token, directory = new URL("../../supabase/migrations/", import.meta.url)) {
  if (!/^[a-z0-9]{20}$/.test(projectRef ?? "") || !token?.trim()) {
    throw new Error("Configure SUPABASE_PROJECT_REF e SUPABASE_ACCESS_TOKEN no ambiente production.");
  }

  const migrations = [];
  const names = new Set();
  let lastVersion = "";
  for (const file of (await readdir(directory)).sort()) {
    if (!file.endsWith(".sql")) continue;
    const [, version, name] = file.match(/^(\d{14})_([a-z0-9_]+)\.sql$/) ?? [];
    if (!name || names.has(name) || version === lastVersion) throw new Error(`Arquivo de migração inválido ou duplicado: ${file}.`);
    lastVersion = version;
    names.add(name);
    if (version > baseline.local) migrations.push({ name, file });
  }

  const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/database/migrations`;
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  async function request(method, migration) {
    const response = await fetch(endpoint, {
      method, headers, body: migration && JSON.stringify(migration), redirect: "error", signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) throw new Error(`Supabase retornou HTTP ${response.status} em ${migration?.name ?? "consulta do histórico"}.`);
    return response;
  }

  async function appliedCount() {
    const history = await (await request("GET")).json();
    if (!Array.isArray(history) || !history.every((row) => typeof row?.name === "string" &&
      typeof row.version === "string" && /^\d{14}$/.test(row.version))) {
      throw new Error("O Supabase retornou um histórico inválido.");
    }
    if (!history.some(({ version, name }) => version === baseline.version && name === baseline.name)) {
      throw new Error("A migração 4A de produção não foi encontrada no histórico do Supabase.");
    }
    const applied = history.filter(({ version }) => version > baseline.version)
      .sort((a, b) => a.version.localeCompare(b.version));
    if (!applied.every(({ name }, index) => name === migrations[index]?.name)) {
      throw new Error("O histórico do Supabase diverge da ordem dos arquivos de migração.");
    }
    return applied.length;
  }

  const applied = [];
  const start = await appliedCount();
  for (const [offset, { name, file }] of migrations.slice(start).entries()) {
    const query = await readFile(new URL(file, directory), "utf8");
    await request("POST", { name, query });
    if (await appliedCount() !== start + offset + 1) throw new Error(`O Supabase não confirmou ${name} no histórico.`);
    applied.push(name);
  }
  return applied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const applied = await applySupabaseMigrations(process.env.SUPABASE_PROJECT_REF, process.env.SUPABASE_ACCESS_TOKEN);
    console.log(applied.length ? `Migrações aplicadas: ${applied.join(", ")}.` : "Nenhuma migração pendente no Supabase.");
  } catch (error) {
    console.error(`Falha ao aplicar migrações do Supabase. ${error.message}`);
    process.exitCode = 1;
  }
}
