import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const missing = [];
if (!url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
if (!key) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
if (missing.length && process.env.NODE_ENV !== "production") {
  console.error("[supabase] Configuração ausente:", missing);
}

export const supabase = url && key ? createClient(url, key) : null;
