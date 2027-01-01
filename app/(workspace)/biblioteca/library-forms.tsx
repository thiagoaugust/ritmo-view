import { useState } from "react";
import { firstDate, lastDate } from "../../agenda.mjs";
import {
  daysInYear, formats, noteKeys, noteLabels, type Cycle, goalLabels, positionOf, statuses, type BookFields, type CycleFields,
  type Goal, type GoalFields, type Reading, type SessionEntry, type Status, type Unit,
} from "./library-model";

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim() || null;
const number = (data: FormData, name: string) => text(data, name) === null ? null : Number(data.get(name));
const lines = (data: FormData, name: string) => [...new Set((text(data, name) ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];

export function readBook(data: FormData): BookFields {
  return {
    title: String(data.get("title") ?? "").trim(), subtitle: text(data, "subtitle"), authors: lines(data, "authors"),
    cover_url: text(data, "cover_url"), isbn: text(data, "isbn"), publisher: text(data, "publisher"),
    publication_year: number(data, "publication_year"), pages: number(data, "pages"),
    audio_minutes: number(data, "audio_minutes"), category: text(data, "category"),
    tags: lines(data, "tags"), language: text(data, "language"), format: text(data, "format") as BookFields["format"],
    favorite: data.has("favorite"), owned: data.has("owned"),
  };
}

export function readCycle(data: FormData): CycleFields {
  const status = data.get("status") as Status;
  const precision = status === "completed" ? data.get("completion_precision") as CycleFields["completion_precision"] : null;
  return {
    status, started_on: text(data, "started_on"), completion_precision: precision,
    completed_on: precision === "day" ? text(data, "completed_on") : null,
    completed_year: precision === "year" ? number(data, "completed_year") : null,
    ...Object.fromEntries(noteKeys.filter(key => data.has(key)).map(key => [key, text(data, key)])),
    position: number(data, "position"), rating: number(data, "rating"), notes: text(data, "notes"),
  };
}

function IsbnLookup() {
  const [result, setResult] = useState<{ isbn: string; title: string; authors: string; cover: string }>();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const isbnOf = (form: HTMLFormElement) => text(new FormData(form), "isbn")?.replace(/[\s-]/g, "");
  async function search(form: HTMLFormElement) {
    setResult(undefined);
    const isbn = isbnOf(form);
    if (!isbn || !/^(\d{9}[\dXx]|\d{13})$/.test(isbn)) return setMessage("Informe um ISBN de 10 ou 13 caracteres.");
    setLoading(true);
    setMessage("Buscando na Open Library…");
    try {
      const response = await fetch("https://openlibrary.org/search.json?isbn=" + isbn + "&fields=title,author_name,cover_i&limit=1",
        { signal: AbortSignal.timeout(10000), referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error();
      const item = (await response.json()).docs[0];
      if (!item) return setMessage("ISBN não encontrado.");
      const authors = (item.author_name ?? []).slice(0, 30).join("\n");
      if (typeof item.title !== "string" || !item.title.trim() || item.title.length > 240 || authors.length > 2000) throw new Error();
      const cover = Number.isSafeInteger(item.cover_i) ? "https://covers.openlibrary.org/b/id/" + item.cover_i + "-L.jpg" : "";
      setResult({ title: item.title, authors, isbn, cover });
      setMessage("");
    } catch {
      setMessage("Consulta indisponível. Tente novamente ou preencha manualmente.");
    } finally {
      setLoading(false);
    }
  }
  return <div>
    <button className="secondary" type="button" disabled={loading} onClick={e => void search(e.currentTarget.form!)}>
      Buscar por ISBN na Open Library
    </button>
    <p role="status">{message}</p>
    {result && <>
      <p>ISBN {result.isbn} · {result.title} · {result.authors.replaceAll("\n", ", ")}</p>
      {result.cover && <a href={result.cover} target="_blank" rel="noreferrer">Ver capa sugerida</a>}
      <button type="button" className="text-button" onClick={e => {
        const form = e.currentTarget.form!;
        if (isbnOf(form) !== result.isbn) return setMessage("O ISBN mudou. Repita a busca.");
        for (const [name, value] of Object.entries({ title: result.title, authors: result.authors, cover_url: result.cover })) {
          if (value) (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement).value = value;
        }
        setResult(undefined);
      }}>Aplicar dados sugeridos</button>
    </>}
  </div>;
}

export function BookForm({ book }: { book?: BookFields }) {
  return <>
    <label>Título<input name="title" required maxLength={240} defaultValue={book?.title} /></label>
    <label>Total de páginas<input name="pages" type="number" min={1} max={1000000} defaultValue={book?.pages ?? ""} /></label>
    <details className="library-fields" open={book ? true : undefined}>
      <summary>Dados da obra</summary>
      <label>Subtítulo<input name="subtitle" maxLength={240} defaultValue={book?.subtitle ?? ""} /></label>
      <label>Autoria (um nome por linha)<textarea name="authors" rows={2} maxLength={2000} defaultValue={book?.authors.join("\n")} /></label>
      <label>URL HTTPS da capa<input name="cover_url" type="url" pattern="https://.+" maxLength={2048} defaultValue={book?.cover_url ?? ""} /></label>
      <div className="form-row">
        <label>ISBN<input name="isbn" maxLength={32} defaultValue={book?.isbn ?? ""} /></label>
        <label>Editora<input name="publisher" maxLength={160} defaultValue={book?.publisher ?? ""} /></label>
        <label>Ano de publicação<input name="publication_year" type="number" min={1} max={9999} defaultValue={book?.publication_year ?? ""} /></label>
        <label>Duração total do audiolivro (min)<input name="audio_minutes" type="number" min={1} max={1000000} defaultValue={book?.audio_minutes ?? ""} /></label>
        <label>Categoria<input name="category" maxLength={120} defaultValue={book?.category ?? ""} /></label>
        <label>Idioma<input name="language" maxLength={80} defaultValue={book?.language ?? ""} /></label>
      </div>
      <IsbnLookup />
      <label>Tags (uma por linha)<textarea name="tags" rows={2} maxLength={1000} defaultValue={book?.tags.join("\n")} /></label>
      <label>Formato<select name="format" defaultValue={book?.format ?? ""}>
        <option value="">Sem informação</option>
        {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <div className="page-actions">
        <label className="library-check"><input name="favorite" type="checkbox" defaultChecked={book?.favorite} /> Favorito</label>
        <label className="library-check"><input name="owned" type="checkbox" defaultChecked={book?.owned} /> No meu acervo</label>
      </div>
    </details>
  </>;
}

export function PositionField({ current }: { current?: number | null }) {
  return <label>Página atual<input name="position" type="number" min={0} max={1000000} defaultValue={current ?? ""} /></label>;
}

export function CycleForm({ cycle, target, today, historical, audio }: {
  cycle?: Cycle; target?: Status; today: string; historical?: boolean; audio?: boolean;
}) {
  const initial = target ?? cycle?.status ?? "";
  const [status, setStatus] = useState<Status | "">(initial);
  const [start, setStart] = useState(cycle?.started_on ?? (initial === "reading" && cycle?.status !== "reading" ? today : ""));
  const [precision, setPrecision] = useState(cycle?.completion_precision ?? "day");
  const [day, setDay] = useState(cycle?.completed_on ?? today);
  const [year, setYear] = useState(String(cycle?.completed_year ?? cycle?.completed_on?.slice(0, 4) ?? today.slice(0, 4)));
  const [detailsOpen, setDetailsOpen] = useState(Boolean(cycle || target));
  return <>
    {historical ? <input type="hidden" name="status" value={status} /> : <label>Status<select
      name="status" required value={status} onChange={(event) => {
        const next = event.target.value as Status | "";
        setStatus(next);
        if (next === "reading" && !start) setStart(today);
        if (next === "reading" || next === "completed") setDetailsOpen(true);
      }}>
      <option value="" disabled>Selecione o status</option>
      {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>}
    <details className="library-fields" open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
      <summary>Dados da leitura</summary>
      <label>Início<input name="started_on" type="date" min={firstDate} max={lastDate} value={start}
        onChange={(event) => setStart(event.target.value)} /></label>
      {status === "completed" && <div className="form-row">
        <label>Precisão da conclusão<select name="completion_precision" value={precision} onChange={(event) => {
          const next = event.target.value as typeof precision;
          if (next === "year" && precision === "day" && day) setYear(day.slice(0, 4));
          setPrecision(next);
        }}>
          <option value="day">Dia exato</option><option value="year">Apenas o ano</option><option value="unknown">Ano desconhecido</option>
        </select></label>
        {precision === "day" && <label>Data de conclusão<input name="completed_on" type="date" required
          min={start || firstDate} max={lastDate} value={day} onChange={(event) => setDay(event.target.value)} /></label>}
        {precision === "year" && <label>Ano da conclusão<input name="completed_year" type="number" required
          min={start ? Number(start.slice(0, 4)) : 1} max={9999} value={year} onChange={(event) => setYear(event.target.value)} /></label>}
      </div>}
      <div className="form-row">
        {audio ? <input type="hidden" name="position" value={cycle?.position ?? ""} /> : <PositionField current={cycle?.position} />}
        <label>Avaliação<select name="rating" defaultValue={cycle?.rating ?? ""}>
          <option value="">Sem avaliação</option>
          {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} {rating === 1 ? "estrela" : "estrelas"}</option>)}
        </select></label>
      </div>
      {cycle && noteKeys.map(key => <label key={key}>{noteLabels[key]}
        <textarea name={key} rows={3} maxLength={4000} defaultValue={cycle[key] ?? ""} />
      </label>)}
      <label>Anotações<textarea name="notes" rows={3} maxLength={4000} defaultValue={cycle?.notes ?? ""} /></label>
    </details>
  </>;
}

export function readPosition(data: FormData) {
  const audioUnit = text(data, "unit");
  const audioPosition = number(data, "audio_position");
  return audioUnit
    ? { audio_unit: audioPosition === null ? null : audioUnit, audio_position: audioPosition }
    : { position: number(data, "position") };
}

export function readSession(data: FormData): SessionEntry {
  return {
    read_on: String(data.get("read_on")), unit: (text(data, "unit") ?? "pages") as Unit,
    start_position: Number(data.get("start_position")), end_position: Number(data.get("end_position")),
    duration_minutes: Number(data.get("duration_minutes")), notes: text(data, "notes"),
  };
}

export function ProgressFields({ reading, sessionDate }: { reading: Reading; sessionDate?: string }) {
  const [unit, setUnit] = useState(positionOf(reading).unit);
  const { position, total } = positionOf(reading, unit);
  const [start, setStart] = useState<number | null>(null);
  const max = unit === "pages" ? 1000000 : total ?? 1000000;
  const current = position === null ? "" : Math.min(position, max);
  const suffix = unit === "pages" ? "" : unit === "percent" ? " (%)" : " (min de áudio)";
  return <>
    {sessionDate && <label>Data da sessão<input name="read_on" type="date" min={firstDate} max={sessionDate} defaultValue={sessionDate} required /></label>}
    {reading.book.format === "audiobook" && <label>Unidade de progresso<select name="unit" value={unit} onChange={(event) => {
      setUnit(event.target.value as Unit);
      setStart(null);
    }}>
      <option value="minutes">Tempo no áudio (minutos)</option><option value="percent">Percentual</option>
    </select></label>}
    {sessionDate ? <>
      <div className="form-row">
        <label>{unit === "pages" ? "Página inicial" : `Posição inicial${suffix}`}<input key={unit} name="start_position" type="number"
          min={0} max={max} required defaultValue={current === "" ? 0 : current}
          onChange={(event) => setStart(event.target.valueAsNumber || 0)} /></label>
        <label>{unit === "pages" ? "Página final" : `Posição final${suffix}`}<input key={unit} name="end_position" type="number"
          min={start ?? (current || 0)} max={max} required /></label>
        <label>Tempo efetivo (min)<input name="duration_minutes" type="number" min={1} max={1440} required /></label>
      </div>
      <label>Observações<textarea name="notes" rows={3} maxLength={4000} /></label>
    </> : unit === "pages" ? <PositionField current={position} /> :
      <label>Posição atual{suffix}<input key={unit} name="audio_position" type="number" min={0} max={max} defaultValue={current} /></label>}
  </>;
}

export function readGoal(data: FormData): GoalFields {
  return { books: number(data, "books"), pages: number(data, "pages"), hours: number(data, "hours"), days: number(data, "days") };
}

export function GoalForm({ goal, year }: { goal?: Goal; year: number }) {
  return <>
    <p>Deixe em branco as metas que você não quer acompanhar em {year}.</p>
    <div className="form-row">
      {(Object.keys(goalLabels) as (keyof GoalFields)[]).map((key) => <label key={key}>{goalLabels[key]}
        <input name={key} type="number" min={key === "hours" ? 0.1 : 1} step={key === "hours" ? 0.1 : 1}
          max={key === "days" ? daysInYear(year) : key === "hours" ? daysInYear(year) * 24 : 1000000} defaultValue={goal?.[key] ?? ""} />
      </label>)}
    </div>
  </>;
}
