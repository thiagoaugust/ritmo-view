import { createClient } from "@supabase/supabase-js";

const maxBodyBytes = 256 * 1024;

function unauthorized() {
  return Response.json({ error: "Informe um token de sessão válido." }, {
    status: 401,
    headers: { "WWW-Authenticate": "Bearer" },
  });
}

export async function POST(request: Request) {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return unauthorized();

  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ error: "Envie o corpo como application/json." }, { status: 415 });
  }

  let bytes = 0;
  let payload: { tasks?: unknown } | null;
  try {
    const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > maxBodyBytes) controller.error(new RangeError("Limite de 256 KiB."));
        else controller.enqueue(chunk);
      },
    }));
    payload = await new Response(body).json();
  } catch {
    if (bytes > maxBodyBytes) {
      return Response.json({ error: "O corpo excede o limite de 256 KiB." }, { status: 413 });
    }
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  if (!Array.isArray(payload?.tasks) || payload.tasks.length < 1 || payload.tasks.length > 100) {
    return Response.json({ error: "Envie de 1 a 100 tarefas no campo tasks." }, { status: 422 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const missing: string[] = [];
  if (!url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!key) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

  if (missing.length > 0) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[supabase] Configuração ausente:", missing);
    }
  }
  if (!url || !key) return Response.json({ error: "API de tarefas indisponível." }, { status: 503 });

  const supabase = createClient(url, key, { accessToken: async () => token });
  const { data, error, status } = await supabase.rpc("ritmo_create_tasks", { tasks: payload.tasks });
  if (error) {
    if (status === 401 || error.code === "28000") return unauthorized();
    if (status === 403) return Response.json({ error: "A conta não pode criar tarefas." }, { status: 403 });
    if (error.code === "22023") return Response.json({ error: error.message }, { status: 422 });
    if (error.code === "22P05") return Response.json({ error: "O lote tem caracteres inválidos." }, { status: 422 });
    if (error.code === "PGRST202") {
      return Response.json({ error: "A função de lotes está indisponível. Aplique a migração da API no Supabase ou recarregue o cache do esquema." }, { status: 503 });
    }
    return Response.json({ error: "Não foi possível salvar o lote. Tente novamente." }, { status: 503 });
  }

  return Response.json({ ids: data });
}
