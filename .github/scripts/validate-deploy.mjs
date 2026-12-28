import { pathToFileURL } from "node:url";
import packageJson from "../../package.json" with { type: "json" };

export async function validateDeploy(deployUrl) {
  const endpoint = new URL("/api/health", deployUrl);
  if (endpoint.protocol !== "https:" && endpoint.protocol !== "http:") {
    throw new Error("Informe uma URL HTTP ou HTTPS do deploy.");
  }

  const headers = new Headers({ Accept: "application/json" });
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (secret && endpoint.protocol === "https:" && endpoint.hostname.endsWith(".vercel.app")) {
    headers.set("x-vercel-protection-bypass", secret);
  }

  const response = await fetch(endpoint, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status !== 200) {
    throw new Error(`/api/health respondeu com HTTP ${response.status}.`);
  }

  const health = await response.json().catch(() => {
    throw new Error("/api/health não retornou JSON válido.");
  });
  if (health?.status !== "ok") {
    throw new Error('/api/health não retornou o status "ok".');
  }
  if (health.version !== packageJson.version) {
    throw new Error(`/api/health não retornou a versão esperada (${packageJson.version}).`);
  }
  return health.version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const deployUrl = process.argv[2];
    if (!deployUrl) throw new Error("Uso: npm run validate:deploy -- <url-do-deploy>");
    const version = await validateDeploy(deployUrl);
    console.log(`Deploy validado. Versão ${version}.`);
  } catch (error) {
    console.error(`Falha ao validar o deploy. ${error.message}`);
    process.exitCode = 1;
  }
}
