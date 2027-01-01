export const statuses = {
  want: "Quero ler", reading: "Lendo", paused: "Pausado", completed: "Concluído", abandoned: "Abandonado",
};
export const formats = { physical: "Físico", ebook: "E-book", audiobook: "Audiolivro", comic: "HQ ou mangá" };
export type Status = keyof typeof statuses;
export type BookFields = {
  title: string; subtitle: string | null; authors: string[]; cover_url: string | null; isbn: string | null;
  publisher: string | null; publication_year: number | null; pages: number | null; category: string | null;
  tags: string[]; language: string | null; format: keyof typeof formats | null; favorite: boolean; owned: boolean;
};
export type Book = BookFields & { id: string; created_at: string; archived_at: string | null; version: number };
export type CycleFields = {
  status: Status; started_on: string | null; completion_precision: "day" | "year" | "unknown" | null;
  completed_on: string | null; completed_year: number | null; position: number | null;
  rating: number | null; notes: string | null;
};
export type Cycle = CycleFields & { id: string; book_id: string; cycle_number: number; version: number };
export type Reading = { book: Book; cycle: Cycle };
export type GroupBy = "year" | "decade" | "category" | "author" | "rating";

const brazilDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
export const localToday = () => brazilDate.format(new Date());
const displayDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
export const dateLabel = (day: string) => displayDate.format(new Date(day));

export function completionYear(cycle?: CycleFields) {
  return cycle?.completed_on ? Number(cycle.completed_on.slice(0, 4)) : cycle?.completed_year ?? null;
}

export function readingYear(cycle: CycleFields) {
  return cycle.status === "completed" ? completionYear(cycle) : cycle.started_on ? Number(cycle.started_on.slice(0, 4)) : null;
}

export function completionLabel(cycle: CycleFields) {
  return cycle.completed_on ? dateLabel(cycle.completed_on) : String(cycle.completed_year ?? "Ano desconhecido");
}

export function completionOrder(a: Reading, b: Reading) {
  return (completionYear(b.cycle) ?? 0) - (completionYear(a.cycle) ?? 0)
    || (b.cycle.completed_on ?? "").localeCompare(a.cycle.completed_on ?? "");
}

export function readingCounts(readings: Reading[]) {
  return { books: new Set(readings.map(({ book }) => book.id)).size, cycles: readings.length };
}

export function groupReadings(readings: Reading[], groupBy: GroupBy) {
  const groups = new Map<string, Reading[]>();
  for (const reading of readings) {
    const { book, cycle } = reading;
    const year = completionYear(cycle);
    const labels = groupBy === "year" ? [String(year ?? "Ano desconhecido")]
      : groupBy === "decade" ? [year ? `Década de ${Math.floor(year / 10) * 10}` : "Ano desconhecido"]
      : groupBy === "category" ? [book.category || "Sem categoria"]
      : groupBy === "author" ? (book.authors.length ? book.authors : ["Sem autoria"])
      : [cycle.rating ? `${cycle.rating} de 5 estrelas` : "Sem avaliação"];
    for (const label of new Set(labels)) {
      const group = groups.get(label) ?? [];
      group.push(reading);
      groups.set(label, group);
    }
  }
  return [...groups].sort(([a], [b]) => {
    if (groupBy === "year" || groupBy === "decade") {
      if (a === "Ano desconhecido") return 1;
      if (b === "Ano desconhecido") return -1;
      return b.localeCompare(a, "pt-BR", { numeric: true });
    }
    if (groupBy === "rating") return (Number(b[0]) || 0) - (Number(a[0]) || 0);
    return a.localeCompare(b, "pt-BR");
  });
}

export function searchText(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}
