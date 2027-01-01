import { useState } from "react";
import { firstDate, lastDate } from "../../agenda.mjs";
import { formats, statuses, type BookFields, type CycleFields, type Status } from "./library-model";

const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim() || null;
const number = (data: FormData, name: string) => text(data, name) === null ? null : Number(data.get(name));
const lines = (data: FormData, name: string) => [...new Set((text(data, name) ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean))];

export function readBook(data: FormData): BookFields {
  return {
    title: String(data.get("title") ?? "").trim(), subtitle: text(data, "subtitle"), authors: lines(data, "authors"),
    cover_url: text(data, "cover_url"), isbn: text(data, "isbn"), publisher: text(data, "publisher"),
    publication_year: number(data, "publication_year"), pages: number(data, "pages"), category: text(data, "category"),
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
    position: number(data, "position"), rating: number(data, "rating"), notes: text(data, "notes"),
  };
}

export function BookForm({ book }: { book?: BookFields }) {
  return <>
    <label>Título<input name="title" required maxLength={240} defaultValue={book?.title} /></label>
    <details className="library-fields" open={book ? true : undefined}>
      <summary>Dados da obra</summary>
      <label>Subtítulo<input name="subtitle" maxLength={240} defaultValue={book?.subtitle ?? ""} /></label>
      <label>Autoria (um nome por linha)<textarea name="authors" rows={2} maxLength={2000} defaultValue={book?.authors.join("\n")} /></label>
      <label>URL HTTPS da capa<input name="cover_url" type="url" pattern="https://.+" maxLength={2048} defaultValue={book?.cover_url ?? ""} /></label>
      <div className="form-row">
        <label>ISBN<input name="isbn" maxLength={32} defaultValue={book?.isbn ?? ""} /></label>
        <label>Editora<input name="publisher" maxLength={160} defaultValue={book?.publisher ?? ""} /></label>
        <label>Ano de publicação<input name="publication_year" type="number" min={1} max={9999} defaultValue={book?.publication_year ?? ""} /></label>
        <label>Páginas<input name="pages" type="number" min={1} max={1000000} defaultValue={book?.pages ?? ""} /></label>
        <label>Categoria<input name="category" maxLength={120} defaultValue={book?.category ?? ""} /></label>
        <label>Idioma<input name="language" maxLength={80} defaultValue={book?.language ?? ""} /></label>
      </div>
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

export function CycleForm({ cycle, target, today, historical }: {
  cycle?: CycleFields; target?: Status; today: string; historical?: boolean;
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
        <PositionField current={cycle?.position} />
        <label>Avaliação<select name="rating" defaultValue={cycle?.rating ?? ""}>
          <option value="">Sem avaliação</option>
          {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating} {rating === 1 ? "estrela" : "estrelas"}</option>)}
        </select></label>
      </div>
      <label>Anotações<textarea name="notes" rows={3} maxLength={4000} defaultValue={cycle?.notes ?? ""} /></label>
    </details>
  </>;
}
