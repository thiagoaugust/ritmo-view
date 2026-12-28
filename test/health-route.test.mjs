import assert from "node:assert/strict";
import { test } from "node:test";
import packageJson from "../package.json" with { type: "json" };
import { GET } from "../app/api/health/route.ts";
import { validateDeploy } from "../.github/scripts/validate-deploy.mjs";

test("health expõe o status e a versão do aplicativo sem cache", async () => {
  const response = GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { status: "ok", version: packageJson.version });
});

test("valida a versão no endpoint do deploy", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.href, "https://deploy.example/api/health");
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.has("x-vercel-protection-bypass"), false);
    return GET();
  });
  assert.equal(await validateDeploy("https://deploy.example"), packageJson.version);
});

test("rejeita redirects, erros HTTP, JSON inválido, status e versão incorretos", async (t) => {
  const cases = [
    [new Response(null, { status: 302, headers: { Location: "https://deploy.example/login" } }), /HTTP 302/],
    [new Response(null, { status: 503 }), /HTTP 503/],
    [new Response("<html>"), /JSON válido/],
    [Response.json({ status: "unavailable", version: packageJson.version }), /status "ok"/],
    [Response.json({ status: "ok", version: "0.0.0" }), /versão esperada/],
  ];

  const fetch = t.mock.method(globalThis, "fetch");
  for (const [response, expectedError] of cases) {
    fetch.mock.mockImplementationOnce(async () => response, fetch.mock.callCount());
    await assert.rejects(validateDeploy("https://deploy.example"), expectedError);
  }
});
