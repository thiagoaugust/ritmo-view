import { supabase } from "../supabase";

export async function readAll<Row>(table: "library_achievements" | "library_covers" | "library_books" | "library_cycles" | "library_sessions" | "library_goals", signal: AbortSignal, year?: number) {
  const rows: Row[] = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const query = supabase!.from(table).select("*").order(table === "library_goals" ? "year" : "id");
    if (year) query.eq("year", year);
    const response = await query.range(offset, offset + pageSize - 1).abortSignal(signal);
    if (response.error) throw response.error;
    rows.push(...response.data as Row[]);
    if (response.data.length < pageSize) return rows;
  }
}
