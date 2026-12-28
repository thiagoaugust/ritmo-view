import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../app/api/tasks/route.ts";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";

const makeRequest = (body) => new Request("https://example.invalid/api/tasks", {
  method: "POST",
  headers: { Authorization: "Bearer test.session.token", "Content-Type": "application/json" },
  body,
});

function rpcError(status, code, details = null) {
  return Response.json({ code, details, hint: null, message: "Erro do Supabase" }, { status });
}

test("rejeita sessão e cota de importação antes de ler o corpo", async (t) => {
  for (const [status, code, retry] of [[401, "PGRST301", null], [429, "PT429", "25"]]) {
    await t.test(`responde ${status} antes da leitura`, async (t) => {
      const fetch = t.mock.method(globalThis, "fetch", async (url) => {
        assert.equal(new URL(url).pathname, "/rest/v1/rpc/ritmo_reserve_task_import");
        return rpcError(status, code, retry);
      });
      const request = makeRequest("{");
      const response = await POST(request);
      assert.equal(response.status, status);
      assert.equal(response.headers.get("Retry-After"), retry);
      assert.equal(request.bodyUsed, false);
      assert.equal(fetch.mock.callCount(), 1);
    });
  }
});

test("reserva a importação antes de pedir a gravação e retorna a cota do banco", async (t) => {
  const tasks = [{ title: "Nova tarefa" }];
  const request = makeRequest(JSON.stringify({ tasks }));
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = new URL(url).pathname;
    assert.equal(new Headers(options.headers).get("Authorization"), "Bearer test.session.token");
    if (path.endsWith("/ritmo_reserve_task_import")) {
      assert.equal(request.bodyUsed, false);
      return new Response(null, { status: 204 });
    }
    assert.equal(path, "/rest/v1/rpc/ritmo_create_tasks");
    assert.equal(request.bodyUsed, true);
    assert.deepEqual(JSON.parse(options.body), { tasks });
    return rpcError(429, "PT429", "3600");
  });
  const response = await POST(request);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "3600");
  assert.equal(fetch.mock.callCount(), 2);
});

test("importa um lote no limite de 256 KiB e devolve os IDs na ordem", async (t) => {
  const ids = ["a4d26d0a-2a6b-4a2a-b863-38559cd7c4fd", "4b633f59-0819-472a-9cb8-f536b292c435"];
  const tasks = [{ id: ids[0], title: "Nova tarefa", effort_level: 8 }, { id: ids[1], title: "Outra tarefa" }];
  const request = makeRequest(JSON.stringify({ tasks }).padEnd(256 * 1024));
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const rpc = new URL(url).pathname.split("/").at(-1);
    calls.push(rpc);
    if (rpc === "ritmo_reserve_task_import") return new Response(null, { status: 204 });
    assert.deepEqual(JSON.parse(options.body), { tasks });
    return Response.json(ids);
  });
  const response = await POST(request);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ids });
  assert.deepEqual(calls, ["ritmo_reserve_task_import", "ritmo_create_tasks"]);
});

test("rejeita cabeçalhos inválidos antes de consultar o Supabase", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => assert.fail("RPC inesperada"));
  const missingToken = makeRequest("{}");
  missingToken.headers.delete("Authorization");
  const unauthorized = await POST(missingToken);
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get("WWW-Authenticate"), "Bearer");
  assert.equal(missingToken.bodyUsed, false);

  const wrongMediaType = makeRequest("{}");
  wrongMediaType.headers.set("Content-Type", "text/plain");
  assert.equal((await POST(wrongMediaType)).status, 415);
  assert.equal(wrongMediaType.bodyUsed, false);
  assert.equal(fetch.mock.callCount(), 0);
});

test("rejeita corpos inválidos sem chamar a função de gravação", async (t) => {
  const cases = [
    { name: "JSON incompleto", body: "{", status: 400 },
    { name: "corpo acima de 256 KiB", body: " ".repeat(256 * 1024 + 1), status: 413 },
    { name: "lote vazio", body: '{"tasks":[]}', status: 422 },
    { name: "mais de 100 tarefas", body: JSON.stringify({ tasks: Array(101).fill({ title: "Tarefa" }) }), status: 422 },
  ];
  for (const { name, body, status } of cases) {
    await t.test(name, async (t) => {
      const fetch = t.mock.method(globalThis, "fetch", async (url) => {
        assert.equal(new URL(url).pathname, "/rest/v1/rpc/ritmo_reserve_task_import");
        return new Response(null, { status: 204 });
      });
      assert.equal((await POST(makeRequest(body))).status, status);
      assert.equal(fetch.mock.callCount(), 1);
    });
  }
});

test("traduz as falhas do Supabase em respostas HTTP", async (t) => {
  for (const [code, rpcStatus, status] of [
    ["42501", 403, 403],
    ["22023", 400, 422],
    ["22P05", 400, 422],
    ["PGRST202", 404, 503],
    ["XX000", 500, 503],
  ]) {
    await t.test(`${code} responde ${status}`, async (t) => {
      t.mock.method(globalThis, "fetch", async (url) => {
        if (new URL(url).pathname.endsWith("/ritmo_reserve_task_import")) return new Response(null, { status: 204 });
        return rpcError(rpcStatus, code);
      });
      const response = await POST(makeRequest('{"tasks":[{"title":"Tarefa"}]}'));
      assert.equal(response.status, status);
      const body = await response.json();
      assert.equal(typeof body.error, "string");
      if (status === 503) assert.notEqual(body.error, "Erro do Supabase");
    });
  }
});
