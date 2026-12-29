import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { appearanceBootstrap, appearanceStoragePrefix } from "../app/appearance-preferences.ts";

function restore(getItem) {
  const dataset = {};
  runInNewContext(appearanceBootstrap, { document: { documentElement: { dataset } }, localStorage: { getItem } });
  return dataset;
}

test("restaura tema, densidade e fonte separadamente antes da hidratação", () => {
  const preferences = { theme: "dark", density: "compact", fontSize: "extraLarge" };
  assert.deepEqual(restore((key) => preferences[key.slice(appearanceStoragePrefix.length)]), preferences);
  assert.deepEqual(restore((key) => key.endsWith("theme") ? "light" : null), { theme: "light" });
});

test("preserva os padrões da folha de estilos quando a preferência é inválida ou o armazenamento falha", () => {
  assert.deepEqual(restore(() => "__proto__"), {});
  assert.deepEqual(restore(() => { throw new Error("storage indisponível"); }), {});
});
