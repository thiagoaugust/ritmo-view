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
