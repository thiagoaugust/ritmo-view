"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { readAll } from "./library-data";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { ActionMenu, Loading, ProgressBar } from "../ui";
import { Icon } from "../ui-icon";
import { BookForm, CycleForm, GoalForm, ProgressFields, readBook, readCycle, readGoal, readPosition, readSession } from "./library-forms";
import {
  annualStats, completionLabel, completionOrder, completionYear, cycleProgress, dateLabel, formats, groupReadings,
  libraryTotals, localToday, noteKeys, noteLabels, readingMarkdown, positionOf, readingYear, searchText, sessionTotals, statuses, unitLabels,
  type Book, type Cycle, type Goal, type GroupBy, type Reading, type Session, type Status,
} from "./library-model";
import { AnnualComparison, CategoryStats, Goals, LifetimeHighlights, metricNumber, MonthlyStats, TotalMetrics } from "./library-stats";

const areas = { shelf: "Minha estante", overview: "Visão geral", annual: "Histórico anual", stats: "Estatísticas", lifetime: "Minha vida em livros" };
const shelves = {
  reading: "Leitura atual", want: "Próximas leituras", paused: "Pausados", completed: "Concluídos",
  favorite: "Favoritos", abandoned: "Abandonados",
} as const;
const groupLabels = { year: "Ano", decade: "Década", category: "Categoria", author: "Autoria", rating: "Avaliação" };
const orderLabels = {
  title: "Título", author: "Autoria", category: "Categoria", rating: "Avaliação atual",
  added: "Cadastro recente", completed: "Conclusão recente",
};

type Data = { books: Book[]; cycles: Cycle[]; sessions: Session[]; goals: Goal[] };
type Editor =
  | { mode: "new"; bookId: string; cycleId: string }
  | { mode: "goal"; year: number; goal?: Goal }
  | { mode: "detail" | "book" | "delete"; book: Book }
  | { mode: "cycle" | "position"; book: Book; cycle: Cycle; target?: Status }
  | { mode: "reread"; book: Book; cycle: Cycle; cycleId: string }
  | { mode: "session"; book: Book; cycle: Cycle; sessionId: string };
type Result = { data: unknown; error: { code: string; message: string } | null };

function exportReading(reading: Reading) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([readingMarkdown(reading)], { type: "text/markdown;charset=utf-8" }));
  link.download = reading.book.title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 90) + " - leitura " + reading.cycle.cycle_number + ".md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Cover({ book }: { book: Book }) {
  const [broken, setBroken] = useState(false);
  const [local, setLocal] = useState("");
  const cover = book.cover;
  useEffect(() => {
    if (!cover) return;
    let url = "";
    const controller = new AbortController();
    void supabase!.storage.from("library-covers").download(cover.name, { cacheNonce: cover.updated_at },
      { signal: controller.signal }).then(({ data }) => {
      if (data && !controller.signal.aborted) {
        url = URL.createObjectURL(data);
        setLocal(url);
      }
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [cover]);
  const src = local || book.cover_url;
  return <span className="library-cover" aria-hidden="true">
    {src && !broken
      ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      : <><Icon name="book" /><span>{book.title}</span></>}
  </span>;
}

function Rating({ value }: { value: number }) {
  return <span className="library-rating" role="img" aria-label={`${value} de 5 estrelas`}>
    {"★".repeat(value)}{"☆".repeat(5 - value)}
  </span>;
}

function Position({ book, cycle }: Reading) {
  const { unit, position, total, percent } = positionOf({ book, cycle });
  if (position === null) return unit === "pages" && total !== null
    ? <span className="library-position">{total} {total === 1 ? "página" : "páginas"}</span> : null;
  const label = unit === "pages" ? `Página ${position}` : unit === "percent" ? `${position}% do áudio` : `${position} min de áudio`;
  return <div className="library-position">
    <span>{label}{total !== null && unit !== "percent" ? ` de ${total}` : ""}
      {unit === "pages" && percent !== null && ` · ${metricNumber(percent)}%`}</span>
    {total !== null && <ProgressBar value={Math.min(position, total)} total={total}
      label={unit === "pages" ? "Progresso em páginas" : "Progresso no audiolivro"} />}
  </div>;
}

function CycleSessions({ reading, sessions, today }: { reading: Reading; sessions: Session[]; today: string }) {
  const { unit, percent, remaining, average, speed, estimate } = cycleProgress(reading, sessions, today);
  const totals = sessionTotals(sessions);
  return <>
    <dl className="library-highlights">
      {unit !== "pages" && percent !== null && <div><dt>Percentual concluído</dt><dd>{metricNumber(percent)}%</dd></div>}
      {remaining !== null && <div><dt>Avanço restante</dt><dd>{metricNumber(remaining)} {unitLabels[unit]}</dd></div>}
      {average !== null && <div><dt>Média por sessão</dt><dd>{metricNumber(average)} {unitLabels[unit]}</dd></div>}
      {speed !== null && <div><dt>Velocidade média</dt><dd>{metricNumber(speed)} {unitLabels[unit]} por hora</dd></div>}
      {reading.cycle.status === "reading" && <div><dt>Estimativa de conclusão</dt>
        <dd>{estimate ? <time dateTime={estimate}>{dateLabel(estimate)}</time> : "Dados insuficientes para estimar."}</dd></div>}
    </dl>
    <h5>Sessões de leitura</h5>
    {sessions.length ? <>
      <p>{metricNumber(totals.pages)} páginas registradas · {metricNumber(totals.minutes)} min efetivos</p>
      <ul className="library-sessions">
        {sessions.map((session) => <li key={session.id}>
          <time dateTime={session.read_on}>{dateLabel(session.read_on)}</time>
          {" · "}{session.start_position} → {session.end_position} {session.unit === "percent" ? "%" : unitLabels[session.unit]}
          {" · "}{session.duration_minutes} min efetivos
          {session.notes && <p className="library-notes">{session.notes}</p>}
        </li>)}
      </ul>
    </> : <p className="empty">Nenhuma sessão registrada para esta leitura.</p>}
  </>;
}

function BookDetails({ book, cycles, sessionsByCycle, today, open, addSession, archive, changeCover, disabled }: {
  changeCover: (file: File | null) => void;
  book: Book; cycles: Cycle[]; sessionsByCycle: Map<string, Session[]>; today: string; open: (editor: Editor) => void;
  addSession: (reading: Reading) => void; archive: () => void; disabled: boolean;
}) {
  const current = cycles[0];
  const fields = [
    ["Autoria", book.authors.join(", ")], ["ISBN", book.isbn], ["Editora", book.publisher],
    ["Ano de publicação", book.publication_year], ["Páginas", book.pages], ["Duração total (min)", book.audio_minutes],
    ["Categoria", book.category], ["Tags", book.tags.join(", ")],
    ["Idioma", book.language], ["Formato", book.format && formats[book.format]], ["Acervo pessoal", book.owned ? "Sim" : "Não"],
    ["Favorito", book.favorite ? "Sim" : "Não"], ["Cadastro", dateLabel(book.created_at.slice(0, 10))],
  ];
  return <>
    <div className="library-book-overview">
      <Cover key={book.cover?.updated_at ?? book.cover_url} book={book} />
      <div>
        {book.subtitle && <p>{book.subtitle}</p>}
        {book.archived_at && <p>Obra arquivada</p>}
        <dl>{fields.filter(([, value]) => value).map(([label, value]) =>
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {book.cover_url && <p><a href={book.cover_url} target="_blank" rel="noreferrer">Abrir capa original</a></p>}
      </div>
    </div>
    <div className="page-actions">
      <button className="secondary" disabled={disabled} onClick={() => open({ mode: "book", book })}>Editar obra</button>
      {!book.archived_at && current && (current.status === "completed" || current.status === "abandoned") &&
        <button className="primary" disabled={disabled} onClick={() => open({ mode: "reread", book, cycle: current, cycleId: crypto.randomUUID() })}>Iniciar releitura</button>}
      <button className="secondary" disabled={disabled} onClick={archive}>{book.archived_at ? "Restaurar à estante" : "Arquivar"}</button>
      {!book.cover && <button className="text-button" disabled={disabled} onClick={() => open({ mode: "delete", book })}>Excluir definitivamente</button>}
    </div>
    <form key={book.cover?.updated_at ?? "upload"} className="library-form" onSubmit={event => {
      event.preventDefault();
      const file = new FormData(event.currentTarget).get("cover");
      if (file instanceof File) changeCover(file);
    }}>
      <label>Capa privada (JPEG, PNG ou WebP até 2 MiB)
        <input type="file" name="cover" required accept="image/jpeg,image/png,image/webp" />
      </label>
      <div className="page-actions">
        <button className="secondary" disabled={disabled}>{book.cover ? "Substituir capa" : "Enviar capa"}</button>
        {book.cover && <button type="button" className="text-button" disabled={disabled}
          onClick={() => { if (window.confirm("Remover a capa privada desta obra?")) changeCover(null); }}>Remover capa</button>}
      </div>
      {book.cover && <p>A capa privada tem preferência sobre a URL. Remova o arquivo antes de excluir a obra.</p>}
    </form>
    <section className="section">
      <h3>Ciclos de leitura</h3>
      <ol className="library-cycles">
        {cycles.map((cycle) => <li key={cycle.id}>
          <h4>Leitura {cycle.cycle_number} · {statuses[cycle.status]}</h4>
          {cycle.started_on && <p>Início <time dateTime={cycle.started_on}>{dateLabel(cycle.started_on)}</time></p>}
          {cycle.status === "completed" && <p>Conclusão · {completionLabel(cycle)}</p>}
          <Position book={book} cycle={cycle} />
          {cycle.rating && <Rating value={cycle.rating} />}
          {noteKeys.map(key => cycle[key] && <div key={key}><strong>{noteLabels[key]}</strong>
            <p className="library-notes">{cycle[key]}</p></div>)}
          {cycle.notes && <p className="library-notes">{cycle.notes}</p>}
          <div className="page-actions">
            <button className="text-button" disabled={disabled} onClick={() => open({ mode: "cycle", book, cycle })}>
              Editar leitura {cycle.cycle_number}
            </button>
            <button className="text-button" onClick={() => exportReading({ book, cycle })}>Exportar Markdown da leitura {cycle.cycle_number}</button>
            {!book.archived_at && <button className="secondary" disabled={disabled}
              onClick={() => addSession({ book, cycle })}>Registrar sessão</button>}
          </div>
          <CycleSessions reading={{ book, cycle }} sessions={sessionsByCycle.get(cycle.id) ?? []} today={today} />
        </li>)}
      </ol>
    </section>
  </>;
}

export function Library() {
  const today = localToday();
  const currentYear = Number(today.slice(0, 4));
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const [area, setArea] = useState<keyof typeof areas>("shelf");
  const [compact, setCompact] = useState(false);
  const [archived, setArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [rating, setRating] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [filterYear, setFilterYear] = useState("");
  const [order, setOrder] = useState<keyof typeof orderLabels>("title");
  const [year, setYear] = useState(currentYear);
  const [compareYear, setCompareYear] = useState(currentYear - 1);
  const [groupBy, setGroupBy] = useState<GroupBy>("year");

  function reload() {
    setLoading(true);
    setLoadError(false);
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      readAll<Book>("library_books", controller.signal), readAll<Cycle>("library_cycles", controller.signal),
      readAll<Session>("library_sessions", controller.signal), readAll<Goal>("library_goals", controller.signal),
      readAll<NonNullable<Book["cover"]>>("library_covers", controller.signal),
    ]).then(([books, cycles, sessions, goals, covers]) => {
      const files = new Map(covers.map(file => [file.name, file]));
      for (const book of books) book.cover = files.get(book.user_id + "/" + book.id);
      if (controller.signal.aborted) return;
      setData({ books, cycles, sessions, goals });
      setLoading(false);
    }, () => {
      if (controller.signal.aborted) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);

  const disabled = busy || loading || loadError;
  const cyclesByBook = new Map<string, Cycle[]>();
  for (const cycle of data?.cycles ?? []) {
    const cycles = cyclesByBook.get(cycle.book_id) ?? [];
    cycles.push(cycle);
    cyclesByBook.set(cycle.book_id, cycles);
  }
  for (const cycles of cyclesByBook.values()) cycles.sort((a, b) => b.cycle_number - a.cycle_number);
  const books = new Map(data?.books.map((book) => [book.id, book]));
  const readings = (data?.cycles ?? []).flatMap((cycle) => {
    const book = books.get(cycle.book_id);
    return book && cycle.status === "completed" ? [{ book, cycle }] : [];
  }).sort(completionOrder);
  const sessions = data?.sessions ?? [];
  const sessionsByCycle = new Map<string, Session[]>();
  for (const session of sessions) {
    const group = sessionsByCycle.get(session.cycle_id) ?? [];
    group.push(session);
    sessionsByCycle.set(session.cycle_id, group);
  }
  for (const group of sessionsByCycle.values()) group.sort((a, b) => b.read_on.localeCompare(a.read_on));
  const annual = annualStats(year, readings, sessions);
  const known = readings.filter(({ cycle }) => completionYear(cycle) !== null);
  const unknown = readings.filter(({ cycle }) => completionYear(cycle) === null);
  const years = [...new Set([year, currentYear, currentYear - 1, ...known.map(({ cycle }) => completionYear(cycle)!),
    ...sessions.map(({ read_on }) => Number(read_on.slice(0, 4))), ...(data?.goals ?? []).map((goal) => goal.year)])].sort((a, b) => b - a);
  const comparison = year === compareYear ? years.find((value) => year !== value)! : compareYear;
  const shelfYears = [...new Set((data?.cycles ?? []).map(readingYear).filter((value) => value !== null))].sort((a, b) => b - a);
  const latestCompletion = new Map<string, number>();
  for (const reading of known) {
    if (!latestCompletion.has(reading.book.id)) {
      const { cycle } = reading;
      latestCompletion.set(reading.book.id, Number((cycle.completed_on ?? `${cycle.completed_year}0000`).replaceAll("-", "")));
    }
  }
  const shelfBooks = (data?.books ?? []).filter((book) => Boolean(book.archived_at) === archived);
  const activeReadings = (data?.books ?? []).flatMap((book) => {
    const cycle = cyclesByBook.get(book.id)?.[0];
    return !book.archived_at && cycle ? [{ book, cycle }] : [];
  });
  const goal = data?.goals.find((entry) => entry.year === year);
  const categories = [...new Set(shelfBooks.flatMap((book) => book.category ? [book.category] : []))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const isbnQuery = query.trim().replace(/[\s-]/g, "").toLowerCase();
  const search = searchText(query.trim());
  const shelfReadings = shelfBooks.flatMap((book) => {
    const cycles = cyclesByBook.get(book.id) ?? [];
    const cycle = cycles[0];
    if (!cycle || status && cycle.status !== status || category && book.category !== category ||
        rating && cycle.rating !== Number(rating) || favorites && !book.favorite ||
        filterYear && !cycles.some((entry) => readingYear(entry) === Number(filterYear))) return [];
    if (search && ![book.title, ...book.authors].some((value) => searchText(value).includes(search)) &&
        !(isbnQuery && book.isbn?.replace(/[\s-]/g, "").toLowerCase().includes(isbnQuery))) return [];
    return [{ book, cycle }];
  }).sort((a, b) => {
    const byTitle = () => a.book.title.localeCompare(b.book.title, "pt-BR");
    if (order === "added") return b.book.created_at.localeCompare(a.book.created_at) || byTitle();
    if (order === "completed") return (latestCompletion.get(b.book.id) ?? 0) - (latestCompletion.get(a.book.id) ?? 0) || byTitle();
    if (order === "rating") return (b.cycle.rating ?? 0) - (a.cycle.rating ?? 0) || byTitle();
    if (order === "author") return (a.book.authors[0] ?? "").localeCompare(b.book.authors[0] ?? "", "pt-BR") || byTitle();
    if (order === "category") return (a.book.category ?? "").localeCompare(b.book.category ?? "", "pt-BR") || byTitle();
    return byTitle();
  });

  function open(next: Editor | null) {
    setError("");
    setEditor(next);
  }

  function addSession({ book, cycle }: Reading) {
    open({ mode: "session", book, cycle, sessionId: crypto.randomUUID() });
  }

  async function write(request: () => PromiseLike<Result>, message: string, next: Editor | null = null) {
    if (writing.current || disabled) return;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request();
      if (result.error || result.data === null || Array.isArray(result.data) && result.data.length === 0) {
        const code = result.error?.code;
        setError(code === "storage" ? result.error!.message
          : !result.error || code === "40001" || code === "P0002" || code === "23505"
          ? "O registro mudou. Feche a edição, atualize a Biblioteca e tente novamente."
          : code === "23514" || code === "22023" ? "Confira os campos, os limites e a ordem das datas."
          : "Não foi possível salvar. Tente novamente.");
        return;
      }
      setEditor(next);
      setNotice(message);
      reload();
    } catch {
      setError("Não foi possível salvar. Tente novamente.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function archive(book: Book) {
    void write(() => supabase!.from("library_books").update({ archived_at: book.archived_at ? null : new Date().toISOString() })
      .eq("id", book.id).eq("version", book.version).select("id"),
    book.archived_at ? "Obra restaurada à estante." : "Obra arquivada.");
  }

  function changeCover(book: Book, file: File | null) {
    if (file && (!file.size || file.size > 2097152 || !["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      setError("Selecione uma imagem JPEG, PNG ou WebP de até 2 MiB.");
      return;
    }
    const path = book.user_id + "/" + book.id;
    const bucket = supabase!.storage.from("library-covers");
    void write(async () => {
      if (file) {
        try {
          (await createImageBitmap(file)).close();
        } catch {
          return { data: null, error: { code: "storage", message: "Não foi possível abrir a imagem. Escolha outro arquivo." } };
        }
      }
      const { data, error } = file
        ? await bucket.upload(path, file, { upsert: Boolean(book.cover), cacheControl: "0" })
        : await bucket.remove([path]);
      return { data, error: error && { code: "storage",
        message: "Não foi possível confirmar a alteração da capa. Atualize a Biblioteca antes de tentar novamente." } };
    }, file ? "Capa enviada." : "Capa removida.", { mode: "detail", book });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || editor.mode === "detail") return;
    const fields = new FormData(event.currentTarget);
    if (editor.mode === "goal") {
      const changes = readGoal(fields);
      const table = supabase!.from("library_goals");
      const { goal, year } = editor;
      void write(() => goal ? table.update(changes).eq("year", year).eq("version", goal.version).select("year")
        : table.insert({ year, ...changes }).select("year"), "Metas salvas.");
      return;
    }
    if (editor.mode === "new") {
      const book = readBook(fields);
      if (!book.title) {
        setError("Informe o título da obra.");
        return;
      }
      void write(() => supabase!.rpc("ritmo_add_library_cycle", {
        book_id: editor.bookId, cycle_id: editor.cycleId, book, cycle: readCycle(fields),
      }), "Obra cadastrada.");
      return;
    }
    const { book } = editor;
    const detail = { mode: "detail", book } as const;
    if (editor.mode === "delete") {
      void write(() => supabase!.from("library_books").delete().eq("id", book.id).eq("version", book.version).select("id"),
        "Obra excluída definitivamente.");
    } else if (editor.mode === "book") {
      const changes = readBook(fields);
      if (!changes.title) {
        setError("Informe o título da obra.");
        return;
      }
      void write(() => supabase!.from("library_books").update(changes).eq("id", book.id).eq("version", book.version).select("id"),
        "Obra atualizada.", detail);
    } else if (editor.mode === "reread") {
      void write(() => supabase!.rpc("ritmo_add_library_cycle", {
        book_id: book.id, cycle_id: editor.cycleId, previous_cycle_id: editor.cycle.id, cycle: readCycle(fields),
      }), "Novo ciclo registrado.", detail);
    } else if (editor.mode === "session") {
      const { cycle, sessionId } = editor;
      void write(() => supabase!.rpc("ritmo_add_library_session", {
        book_id: book.id, cycle_id: cycle.id, session_id: sessionId, expected_version: cycle.version, entry: readSession(fields),
      }), "Sessão registrada.", detail);
    } else if (editor.mode === "cycle" || editor.mode === "position") {
      const changes = editor.mode === "position" ? readPosition(fields) : readCycle(fields);
      const cycleId = editor.cycle.id;
      void write(() => supabase!.from("library_cycles").update(changes).eq("id", cycleId).eq("version", editor.cycle.version).select("id"),
        editor.mode === "position" ? "Progresso atualizado." : "Leitura atualizada.");
    }
  }

  function cards(items: Reading[], shelf = false, asList = compact, quick = false) {
    return <ul className={asList ? "library-grid library-grid-list" : "library-grid"}>
      {items.map(({ book, cycle }) => <li className="library-card" key={cycle.id}>
        <button className="library-card-main" type="button" onClick={() => open({ mode: "detail", book })}>
          <Cover key={book.cover?.updated_at ?? book.cover_url} book={book} />
          <span className="library-card-info">
            <strong>{book.title}</strong>
            {book.authors.length > 0 && <span>{book.authors.join(", ")}</span>}
            <span>{shelf ? statuses[cycle.status] : `${completionLabel(cycle)} · Leitura ${cycle.cycle_number}`}</span>
            {book.favorite && <span className="library-favorite">♥ Favorito</span>}
          </span>
        </button>
        <div className="library-card-footer">
          <div><Position book={book} cycle={cycle} />{cycle.rating && <Rating value={cycle.rating} />}</div>
          {quick && <button type="button" className="secondary" disabled={disabled}
            onClick={() => open({ mode: "position", book, cycle })}>Avanço rápido</button>}
          {shelf && <ActionMenu disabled={disabled} label={`Ações de ${book.title}`}>
            <button type="button" onClick={() => open({ mode: "detail", book })}>Detalhes</button>
            {!book.archived_at && <>
              {(cycle.status === "want" || cycle.status === "paused" || cycle.status === "reading") &&
                <button type="button" onClick={() => open({ mode: "cycle", book, cycle, target: cycle.status === "reading" ? "paused" : "reading" })}>
                  {cycle.status === "want" ? "Iniciar leitura" : cycle.status === "paused" ? "Retomar" : "Pausar"}
                </button>}
              {(cycle.status === "reading" || cycle.status === "paused") && <>
                {!quick && <button type="button" onClick={() => open({ mode: "position", book, cycle })}>Avanço rápido</button>}
                <button type="button" onClick={() => addSession({ book, cycle })}>Registrar sessão</button>
                <button type="button" onClick={() => open({ mode: "cycle", book, cycle, target: "completed" })}>Concluir</button>
              </>}
              {(cycle.status === "completed" || cycle.status === "abandoned") &&
                <button type="button" onClick={() => open({ mode: "reread", book, cycle, cycleId: crypto.randomUUID() })}>Iniciar releitura</button>}
              <button type="button" onClick={() => open({ mode: "cycle", book, cycle })}>Alterar status</button>
            </>}
            <button type="button" onClick={() => void write(() => supabase!.from("library_books").update({ favorite: !book.favorite })
              .eq("id", book.id).eq("version", book.version).select("id"),
            book.favorite ? "Obra removida dos favoritos." : "Obra adicionada aos favoritos.")}>
              {book.favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
            </button>
            <button type="button" onClick={() => archive(book)}>{book.archived_at ? "Restaurar à estante" : "Arquivar"}</button>
          </ActionMenu>}
        </div>
      </li>)}
    </ul>;
  }

  const selectedBook = editor && "book" in editor ? books.get(editor.book.id) ?? editor.book : null;
  const selectedCycles = selectedBook ? cyclesByBook.get(selectedBook.id) ?? [] : [];
  const editorTitle = editor && {
    new: "Cadastrar obra", detail: selectedBook?.title ?? "Detalhes da obra", book: "Editar obra",
    cycle: "Editar ciclo de leitura", position: "Avanço rápido", reread: "Iniciar releitura", delete: "Excluir obra definitivamente",
    goal: "Editar metas anuais", session: "Registrar sessão de leitura",
  }[editor.mode];
  const yearPicker = (label: string) => <label>{label}<select value={year} onChange={(event) => setYear(Number(event.target.value))}>
    {years.map((value) => <option key={value}>{value}</option>)}
  </select></label>;

  return <div className="library">
    <header className="page-heading">
      <h1>Biblioteca</h1>
      <div className="page-actions">
        <button className="secondary" disabled={busy || loading} onClick={reload}>Atualizar biblioteca</button>
        <button className="primary" disabled={disabled} onClick={() => open({
          mode: "new", bookId: crypto.randomUUID(), cycleId: crypto.randomUUID(),
        })}><Icon name="plus" /> Cadastrar obra</button>
      </div>
    </header>
    <div className="page-actions view-switch" role="group" aria-label="Área da Biblioteca">
      {Object.entries(areas).map(([value, label]) => <button key={value} type="button" className="secondary"
        aria-pressed={area === value} onClick={() => setArea(value as keyof typeof areas)}>{label}</button>)}
    </div>
    {loading && <Loading>Carregando Biblioteca…</Loading>}
    {loadError && <div className="load-error" role="alert">Não foi possível consultar a Biblioteca.{" "}
      <button className="text-button" onClick={reload}>Tentar novamente</button></div>}
    {notice && <p role="status" className="date-caption">{notice}</p>}
    {!editor && error && <p className="error" role="alert">{error}</p>}
    {data && area === "shelf" && <section className="section" aria-labelledby="library-shelf">
      <div className="page-heading">
        <h2 id="library-shelf">Minha estante</h2>
        <button className="secondary" type="button" aria-pressed={compact} onClick={() => setCompact(!compact)}>Lista compacta</button>
      </div>
      <details className="library-fields">
        <summary>Filtros</summary>
        <div className="library-filters">
          <label>Buscar na estante<input type="search" placeholder="Título, autoria ou ISBN" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
          <label>Ordenar por<select value={order} onChange={(e) => setOrder(e.target.value as keyof typeof orderLabels)}>
            {Object.entries(orderLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Categoria<select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categories.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Ano de leitura<select value={filterYear} onChange={(e) => setFilterYear(e.target.value)}>
            <option value="">Todos os anos</option>
            {shelfYears.map((value) => <option key={value}>{value}</option>)}
          </select></label>
          <label>Avaliação atual<select value={rating} onChange={(e) => setRating(e.target.value)}>
            <option value="">Todas as avaliações</option>
            {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} de 5 estrelas</option>)}
          </select></label>
          <label className="library-check"><input type="checkbox" checked={favorites} onChange={(e) => setFavorites(e.target.checked)} /> Só favoritos</label>
          <label className="library-check"><input type="checkbox" checked={archived} onChange={(e) => {
            setArchived(e.target.checked);
            setCategory("");
          }} /> Obras arquivadas</label>
        </div>
      </details>
      {!shelfReadings.length ? <p className="empty">Nenhuma obra encontrada na estante.</p> : archived || compact
        ? cards(shelfReadings, true)
        : Object.entries(shelves).map(([key, label]) => {
          const items = shelfReadings.filter(({ book, cycle }) => key === "favorite" ? book.favorite : cycle.status === key);
          return items.length > 0 && <section className="section" key={key}>
            <h3 className="section-heading">{label}</h3>{cards(items, true)}
          </section>;
        })}
    </section>}
    {data && area === "overview" && <section className="section">
      <div className="page-heading"><h2>Visão geral</h2>{yearPicker("Ano da visão geral")}</div>
      <TotalMetrics totals={annual.totals} />
      <Goals year={year} totals={annual.totals} goal={goal} today={today} disabled={disabled}
        edit={() => open({ mode: "goal", year, goal })} />
      <section className="section">
        <h3 className="section-heading">Leitura atual</h3>
        {activeReadings.some(({ cycle }) => cycle.status === "reading")
          ? cards(activeReadings.filter(({ cycle }) => cycle.status === "reading"), true, true, true)
          : <p className="empty">Nenhuma leitura em andamento.</p>}
      </section>
      <section className="section">
        <h3 className="section-heading">Últimas conclusões</h3>
        {known.length ? cards(known.slice(0, 5), false, false) : <p className="empty">Nenhuma conclusão com ano registrado.</p>}
      </section>
      <section className="section">
        <h3 className="section-heading">Próximas leituras</h3>
        {activeReadings.some(({ cycle }) => cycle.status === "want")
          ? cards(activeReadings.filter(({ cycle }) => cycle.status === "want"), true, false)
          : <p className="empty">Nenhuma obra na fila de leitura.</p>}
      </section>
      <MonthlyStats stats={annual} />
      <CategoryStats readings={annual.completed} by="category" />
    </section>}
    {data && area === "annual" && <section className="section">
      <div className="page-heading">
        <h2>Histórico anual</h2>
        {yearPicker("Ano do histórico")}
      </div>
      <TotalMetrics totals={annual.totals} annual />
      {annual.completed.length ? cards(annual.completed, false, false) : <p className="empty">Nenhuma conclusão registrada neste ano.</p>}
      <MonthlyStats stats={annual} />
      <CategoryStats readings={annual.completed} by="author" />
      <CategoryStats readings={annual.completed} by="category" />
    </section>}
    {data && area === "stats" && <section className="section">
      <div className="page-heading">
        <h2>Estatísticas</h2>
        <div className="page-actions">
          {yearPicker("Ano de referência")}
          <label>Comparar com<select value={comparison} onChange={(event) => setCompareYear(Number(event.target.value))}>
            {years.filter((value) => value !== year).map((value) => <option key={value}>{value}</option>)}
          </select></label>
        </div>
      </div>
      <AnnualComparison year={year} otherYear={comparison} stats={annual} other={annualStats(comparison, readings, sessions)} />
      <MonthlyStats stats={annual} />
      <CategoryStats readings={annual.completed} by="category" />
    </section>}
    {data && area === "lifetime" && <section className="section">
      <div className="page-heading">
        <h2>Minha vida em livros</h2>
        <label>Agrupar por<select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
          {Object.entries(groupLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      <TotalMetrics totals={libraryTotals(readings, sessions)} />
      <LifetimeHighlights readings={readings} />
      {readings.length ? <>
        {groupReadings(groupBy === "year" || groupBy === "decade" ? known : readings, groupBy).map(([label, items]) =>
          <section className="section" key={label}><h3 className="section-heading">{label}</h3>{cards(items, false, false)}</section>)}
        {known.length > 0 && <section className="section library-timeline">
          <h3 className="section-heading">Linha do tempo</h3>
          <ol>{known.map(({ book, cycle }) => <li key={cycle.id}>
            <span>{completionLabel(cycle)}</span>
            <button className="text-button" onClick={() => open({ mode: "detail", book })}>{book.title} · Leitura {cycle.cycle_number}</button>
          </li>)}</ol>
        </section>}
        {unknown.length > 0 && <section className="section">
          <h3 className="section-heading">Ano desconhecido</h3>{cards(unknown, false, false)}
        </section>}
      </> : <p className="empty">Suas leituras concluídas aparecem aqui.</p>}
    </section>}
    {editor && editorTitle && <Modal title={editorTitle} busy={busy} close={() => open(null)}>
      {error && <p className="error" role="alert">{error}</p>}
      {editor.mode === "detail" && selectedBook
        ? <BookDetails book={selectedBook} cycles={selectedCycles} sessionsByCycle={sessionsByCycle} today={today}
          open={open} changeCover={file => changeCover(selectedBook, file)} addSession={addSession} disabled={disabled} archive={() => archive(selectedBook)} />
        : <form className="library-form" key={editor.mode} onSubmit={save} onInvalid={(event) => {
          const details = (event.target as HTMLElement).closest("details");
          if (details) details.open = true;
        }}>
          {(editor.mode === "new" || editor.mode === "book") && <BookForm book={editor.mode === "book" ? editor.book : undefined} />}
          {(editor.mode === "new" || editor.mode === "cycle" || editor.mode === "reread") && <CycleForm today={today}
            cycle={editor.mode === "cycle" ? editor.cycle : undefined}
            target={editor.mode === "reread" ? "reading" : editor.mode === "cycle" ? editor.target : undefined}
            historical={editor.mode === "cycle" && selectedCycles[0]?.id !== editor.cycle.id}
            audio={selectedBook?.format === "audiobook"} />}
          {(editor.mode === "position" || editor.mode === "session") &&
            <ProgressFields reading={editor} sessionDate={editor.mode === "session" ? today : undefined} />}
          {editor.mode === "goal" && <GoalForm goal={editor.goal} year={editor.year} />}
          {editor.mode === "delete" && <p>Excluir <strong>{editor.book.title}</strong> e todos os seus ciclos, sessões, avaliações e anotações? Essa ação é permanente.</p>}
          <div className="dialog-actions">
            <button className="secondary" type="button" disabled={busy} onClick={() => open(selectedBook ? { mode: "detail", book: selectedBook } : null)}>Cancelar</button>
            <button className={editor.mode === "delete" ? "danger-button" : "primary"} type="submit" disabled={disabled}>
              {editor.mode === "delete" ? "Confirmar exclusão" : "Salvar"}
            </button>
          </div>
        </form>}
    </Modal>}
  </div>;
}
