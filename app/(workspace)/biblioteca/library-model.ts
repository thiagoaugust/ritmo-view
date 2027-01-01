export const statuses = {
  want: "Quero ler", reading: "Lendo", paused: "Pausado", completed: "Concluído", abandoned: "Abandonado",
};
export const formats = { physical: "Físico", ebook: "E-book", audiobook: "Audiolivro", comic: "HQ ou mangá" };
export type Status = keyof typeof statuses;
export type BookFields = {
  title: string; subtitle: string | null; authors: string[]; cover_url: string | null; isbn: string | null;
  publisher: string | null; publication_year: number | null; pages: number | null; audio_minutes: number | null; category: string | null;
  tags: string[]; language: string | null; format: keyof typeof formats | null; favorite: boolean; owned: boolean;
};
export type Book = BookFields & { user_id: string; cover?: { name: string; updated_at: string }; id: string; created_at: string; archived_at: string | null; version: number };
export type CycleFields = {
  status: Status; started_on: string | null; completion_precision: "day" | "year" | "unknown" | null;
  completed_on: string | null; completed_year: number | null; position: number | null;
  rating: number | null; notes: string | null;
};
export const noteLabels = {
  summary: "Resumo", lessons: "Aprendizados", excerpts: "Trechos", reflections: "Reflexões",
  ideas: "Ideias para aplicar", page_refs: "Referências de página",
};
export const noteKeys = Object.keys(noteLabels) as (keyof typeof noteLabels)[];
export type Cycle = CycleFields & Record<keyof typeof noteLabels, string | null> & {
  id: string; book_id: string; cycle_number: number; version: number;
  audio_unit: "minutes" | "percent" | null; audio_position: number | null;
};
export type Reading = { book: Book; cycle: Cycle };
export type GroupBy = "year" | "decade" | "category" | "author" | "rating";
export const unitLabels = { pages: "páginas", minutes: "min de áudio", percent: "pontos percentuais" };
export type Unit = keyof typeof unitLabels;
export type SessionEntry = {
  read_on: string; unit: Unit; start_position: number; end_position: number; duration_minutes: number; notes: string | null;
};
export type Session = SessionEntry & { id: string; book_id: string; cycle_id: string };
export const goalLabels = { books: "Obras distintas", pages: "Páginas registradas", hours: "Horas de leitura", days: "Dias de leitura" };
export type GoalFields = Record<keyof typeof goalLabels, number | null>;
export type Goal = GoalFields & { year: number; version: number };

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

export function readingMarkdown({ book, cycle }: Reading) {
  const metadata = [
    ["Autoria", book.authors.join(", ")], ["ISBN", book.isbn], ["Editora", book.publisher],
    ["Publicação", book.publication_year], ["Formato", book.format && formats[book.format]],
    ["Páginas", book.pages], ["Categoria", book.category], ["Tags", book.tags.join(", ")],
    ["Leitura", cycle.cycle_number], ["Status", statuses[cycle.status]], ["Início", cycle.started_on],
    ["Conclusão", cycle.status === "completed" && completionLabel(cycle)],
    ["Avaliação", cycle.rating && cycle.rating + "/5"],
  ];
  return [
    "# " + [book.title, book.subtitle].filter(Boolean).join(" — "),
    metadata.filter(([, value]) => value).map(([label, value]) => "- **" + label + "** · " + value).join("\n"),
    cycle.notes && "## Anotações\n\n" + cycle.notes,
    ...noteKeys.map(key => cycle[key] && "## " + noteLabels[key] + "\n\n" + cycle[key]),
  ].filter(Boolean).join("\n\n") + "\n";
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

export function positionOf({ book, cycle }: Reading, unit: Unit = book.format === "audiobook" ? cycle.audio_unit ?? "minutes" : "pages") {
  const total = unit === "pages" ? book.pages : unit === "percent" ? 100 : book.audio_minutes;
  const source = unit === "pages" ? cycle.position : cycle.audio_position;
  const position = unit === "pages" || cycle.audio_unit === unit ? source
    : source !== null && book.audio_minutes ? Math.round(source * (unit === "percent" ? 100 / book.audio_minutes : book.audio_minutes / 100)) : null;
  const percent = total === null || position === null ? null : Math.min(100, 100 * position / total);
  return { unit, position, total, percent };
}

const dayMillis = 86_400_000;
const wholeDays = (from: string, through: string) => (Date.parse(through) - Date.parse(from)) / dayMillis + 1;
const yearText = (year: number) => String(year).padStart(4, "0");
export const daysInYear = (year: number) => wholeDays(`${yearText(year)}-01-01`, `${yearText(year)}-12-31`);
export const advance = (session: SessionEntry) => session.end_position - session.start_position;

export function sessionTotals(sessions: Session[]) {
  let pages = 0;
  let minutes = 0;
  for (const session of sessions) {
    if (session.unit === "pages") pages += advance(session);
    minutes += session.duration_minutes;
  }
  return { pages, minutes, days: new Set(sessions.map(({ read_on }) => read_on)).size };
}

export function cycleProgress(reading: Reading, sessions: Session[], today: string) {
  const { unit, position, total, percent } = positionOf(reading);
  const remaining = total === null || position === null ? null : Math.max(0, total - position);
  const comparable = sessions.filter((session) => session.unit === unit);
  const moved = comparable.reduce((sum, session) => sum + advance(session), 0);
  const minutes = sessionTotals(comparable).minutes;
  const activeDates = [...new Set(comparable.filter((session) => advance(session) > 0).map(({ read_on }) => read_on))].sort();
  let estimate: string | null = null;
  if (reading.cycle.status === "reading" && remaining && activeDates.length >= 2) {
    const days = wholeDays(activeDates[0], activeDates.at(-1)!);
    const projected = Date.parse(today) + Math.ceil(remaining * days / moved) * dayMillis;
    if (projected <= Date.parse("9999-12-31")) estimate = new Date(projected).toISOString().slice(0, 10);
  }
  return { remaining, percent, average: comparable.length ? moved / comparable.length : null,
    speed: minutes ? 60 * moved / minutes : null, estimate, unit };
}

export function libraryTotals(readings: Reading[], sessions: Session[]) {
  const counts = readingCounts(readings);
  const favorites = new Set<string>();
  const authors = new Set<string>();
  const categories = new Set<string>();
  let workPages = 0;
  let topRating = 0;
  for (const { book, cycle } of readings) {
    workPages += book.pages ?? 0;
    topRating = Math.max(topRating, cycle.rating ?? 0);
    if (book.favorite) favorites.add(book.id);
    for (const author of book.authors) authors.add(author);
    if (book.category) categories.add(book.category);
  }
  return { ...counts, ...sessionTotals(sessions), workPages, topRating, authors: authors.size,
    categories: categories.size, favorites: favorites.size };
}

export function annualStats(year: number, readings: Reading[], sessions: Session[]) {
  const completed = readings.filter(({ cycle }) => completionYear(cycle) === year);
  const recorded = sessions.filter(({ read_on }) => read_on.startsWith(yearText(year) + "-"));
  const monthly = Array.from({ length: 12 }, (_, index) => {
    const month = String(index + 1).padStart(2, "0");
    return libraryTotals(completed.filter(({ cycle }) => cycle.completed_on?.slice(5, 7) === month),
      recorded.filter(({ read_on }) => read_on.slice(5, 7) === month));
  });
  return { completed, totals: libraryTotals(completed, recorded), monthly,
    withoutMonth: completed.filter(({ cycle }) => !cycle.completed_on).length };
}

export function goalProgress(year: number, totals: ReturnType<typeof libraryTotals>, goal: Goal | undefined, today: string) {
  const last = `${yearText(year)}-12-31`;
  const daysLeft = today > last ? 0 : Math.min(daysInYear(year), wholeDays(today, last));
  const result = { books: totals.books, pages: totals.pages, hours: totals.minutes / 60, days: totals.days };
  return (Object.keys(goalLabels) as (keyof GoalFields)[]).flatMap((key) => {
    const target = goal?.[key];
    if (target == null) return [];
    const achieved = result[key];
    const remaining = Math.max(0, target - achieved);
    return [{ key, target, achieved, remaining, percent: 100 * achieved / target,
      pace: daysLeft && remaining ? remaining * 7 / daysLeft : null }];
  });
}
