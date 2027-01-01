"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { ActionMenu, Loading, ProgressBar } from "../ui";
import { Icon } from "../ui-icon";
import { BookForm, CycleForm, PositionField, readBook, readCycle } from "./library-forms";
import {
  completionLabel, completionOrder, completionYear, dateLabel, formats, groupReadings,
  localToday, readingCounts, readingYear, searchText, statuses,
  type Book, type Cycle, type GroupBy, type Reading, type Status,
} from "./library-model";

const areas = { shelf: "Minha estante", annual: "Histórico anual", lifetime: "Minha vida em livros" };
const shelves = {
  reading: "Leitura atual", want: "Próximas leituras", paused: "Pausados", completed: "Concluídos",
  favorite: "Favoritos", abandoned: "Abandonados",
} as const;
const groupLabels = { year: "Ano", decade: "Década", category: "Categoria", author: "Autoria", rating: "Avaliação" };
const orderLabels = {
  title: "Título", author: "Autoria", category: "Categoria", rating: "Avaliação atual",
  added: "Cadastro recente", completed: "Conclusão recente",
};

type Data = { books: Book[]; cycles: Cycle[] };
type Editor =
  | { mode: "new"; bookId: string; cycleId: string }
  | { mode: "detail" | "book" | "delete"; book: Book }
  | { mode: "cycle" | "position"; book: Book; cycle: Cycle; target?: Status }
  | { mode: "reread"; book: Book; cycle: Cycle; cycleId: string };
type Result = { data: unknown; error: { code: string; message: string } | null };

async function readAll<Row>(table: "library_books" | "library_cycles", signal: AbortSignal) {
  const rows: Row[] = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const response = await supabase!.from(table).select("*").order("id").range(offset, offset + pageSize - 1).abortSignal(signal);
    if (response.error) throw response.error;
    rows.push(...response.data as Row[]);
    if (response.data.length < pageSize) return rows;
  }
}

function Cover({ book }: { book: Book }) {
  const [broken, setBroken] = useState(false);
  return <span className="library-cover" aria-hidden="true">
    {book.cover_url && !broken
      ? <img src={book.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      : <><Icon name="book" /><span>{book.title}</span></>}
  </span>;
}

function Rating({ value }: { value: number }) {
  return <span className="library-rating" role="img" aria-label={`${value} de 5 estrelas`}>
    {"★".repeat(value)}{"☆".repeat(5 - value)}
  </span>;
}

function Position({ book, cycle }: Reading) {
  if (cycle.position === null) return null;
  return <div className="library-position">
    {book.pages ? <>
      <span>Página {cycle.position} de {book.pages}</span>
      <ProgressBar value={cycle.position} total={book.pages} label="Progresso em páginas" />
    </> : <span>Página {cycle.position}</span>}
  </div>;
}

function Counts({ readings }: { readings: Reading[] }) {
  const totals = readingCounts(readings);
  return <p className="library-counts">
    <span><strong>{totals.books}</strong> {totals.books === 1 ? "obra distinta" : "obras distintas"}</span>
    <span><strong>{totals.cycles}</strong> {totals.cycles === 1 ? "ciclo concluído" : "ciclos concluídos"}</span>
  </p>;
}

function BookDetails({ book, cycles, open, archive, disabled }: {
  book: Book; cycles: Cycle[]; open: (editor: Editor) => void; archive: () => void; disabled: boolean;
}) {
  const current = cycles[0];
  const fields = [
    ["Autoria", book.authors.join(", ")], ["ISBN", book.isbn], ["Editora", book.publisher],
    ["Ano de publicação", book.publication_year], ["Páginas", book.pages], ["Categoria", book.category], ["Tags", book.tags.join(", ")],
    ["Idioma", book.language], ["Formato", book.format && formats[book.format]], ["Acervo pessoal", book.owned ? "Sim" : "Não"],
    ["Favorito", book.favorite ? "Sim" : "Não"], ["Cadastro", dateLabel(book.created_at.slice(0, 10))],
  ];
  return <>
    <div className="library-book-overview">
      <Cover key={book.cover_url} book={book} />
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
      <button className="text-button" disabled={disabled} onClick={() => open({ mode: "delete", book })}>Excluir definitivamente</button>
    </div>
    <section className="section">
      <h3>Ciclos de leitura</h3>
      <ol className="library-cycles">
        {cycles.map((cycle) => <li key={cycle.id}>
          <h4>Leitura {cycle.cycle_number} · {statuses[cycle.status]}</h4>
          {cycle.started_on && <p>Início <time dateTime={cycle.started_on}>{dateLabel(cycle.started_on)}</time></p>}
          {cycle.status === "completed" && <p>Conclusão · {completionLabel(cycle)}</p>}
          <Position book={book} cycle={cycle} />
          {cycle.rating && <Rating value={cycle.rating} />}
          {cycle.notes && <p className="library-notes">{cycle.notes}</p>}
          <button className="text-button" disabled={disabled} onClick={() => open({ mode: "cycle", book, cycle })}>
            Editar leitura {cycle.cycle_number}
          </button>
        </li>)}
      </ol>
    </section>
  </>;
}

export function Library() {
  const today = localToday();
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
  const [year, setYear] = useState(Number(today.slice(0, 4)));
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
    ]).then(([books, cycles]) => {
      if (controller.signal.aborted) return;
      setData({ books, cycles });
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
  const period = readings.filter(({ cycle }) => completionYear(cycle) === year);
  const known = readings.filter(({ cycle }) => completionYear(cycle) !== null);
  const unknown = readings.filter(({ cycle }) => completionYear(cycle) === null);
  const years = [...new Set([year, Number(today.slice(0, 4)), ...known.map(({ cycle }) => completionYear(cycle)!)])].sort((a, b) => b - a);
  const shelfYears = [...new Set((data?.cycles ?? []).map(readingYear).filter((value) => value !== null))].sort((a, b) => b - a);
  const latestCompletion = new Map<string, number>();
  for (const reading of known) {
    if (!latestCompletion.has(reading.book.id)) {
      const { cycle } = reading;
      latestCompletion.set(reading.book.id, Number((cycle.completed_on ?? `${cycle.completed_year}0000`).replaceAll("-", "")));
    }
  }
  const shelfBooks = (data?.books ?? []).filter((book) => Boolean(book.archived_at) === archived);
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
        setError(!result.error || code === "40001" || code === "P0002"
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

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || editor.mode === "detail") return;
    const fields = new FormData(event.currentTarget);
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
    } else if (editor.mode === "cycle" || editor.mode === "position") {
      const position = fields.get("position");
      const changes = editor.mode === "position" ? { position: position === "" ? null : Number(position) } : readCycle(fields);
      const cycleId = editor.cycle.id;
      void write(() => supabase!.from("library_cycles").update(changes).eq("id", cycleId).eq("version", editor.cycle.version).select("id"),
        editor.mode === "position" ? "Progresso atualizado." : "Leitura atualizada.");
    }
  }

  function cards(items: Reading[], shelf = false, asList = compact) {
    return <ul className={asList ? "library-grid library-grid-list" : "library-grid"}>
      {items.map(({ book, cycle }) => <li className="library-card" key={cycle.id}>
        <button className="library-card-main" type="button" onClick={() => open({ mode: "detail", book })}>
          <Cover key={book.cover_url} book={book} />
          <span className="library-card-info">
            <strong>{book.title}</strong>
            {book.authors.length > 0 && <span>{book.authors.join(", ")}</span>}
            <span>{shelf ? statuses[cycle.status] : `${completionLabel(cycle)} · Leitura ${cycle.cycle_number}`}</span>
            {book.favorite && <span className="library-favorite">♥ Favorito</span>}
          </span>
        </button>
        <div className="library-card-footer">
          <div><Position book={book} cycle={cycle} />{cycle.rating && <Rating value={cycle.rating} />}</div>
          {shelf && <ActionMenu disabled={disabled} label={`Ações de ${book.title}`}>
            <button type="button" onClick={() => open({ mode: "detail", book })}>Detalhes</button>
            {!book.archived_at && <>
              {(cycle.status === "want" || cycle.status === "paused" || cycle.status === "reading") &&
                <button type="button" onClick={() => open({ mode: "cycle", book, cycle, target: cycle.status === "reading" ? "paused" : "reading" })}>
                  {cycle.status === "want" ? "Iniciar leitura" : cycle.status === "paused" ? "Retomar" : "Pausar"}
                </button>}
              {(cycle.status === "reading" || cycle.status === "paused") && <>
                <button type="button" onClick={() => open({ mode: "position", book, cycle })}>Avanço rápido</button>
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
  }[editor.mode];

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
      {!shelfReadings.length ? <p className="empty">Nenhuma obra encontrada na estante.</p> : archived || compact
        ? cards(shelfReadings, true)
        : Object.entries(shelves).map(([key, label]) => {
          const items = shelfReadings.filter(({ book, cycle }) => key === "favorite" ? book.favorite : cycle.status === key);
          return items.length > 0 && <section className="section" key={key}>
            <h3 className="section-heading">{label}</h3>{cards(items, true)}
          </section>;
        })}
    </section>}
    {data && area === "annual" && <section className="section">
      <div className="page-heading">
        <h2>Histórico anual</h2>
        <label>Ano do histórico<select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((value) => <option key={value}>{value}</option>)}
        </select></label>
      </div>
      <Counts readings={period} />
      {period.length ? cards(period, false, false) : <p className="empty">Nenhuma conclusão registrada neste ano.</p>}
    </section>}
    {data && area === "lifetime" && <section className="section">
      <div className="page-heading">
        <h2>Minha vida em livros</h2>
        <label>Agrupar por<select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}>
          {Object.entries(groupLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
      </div>
      <Counts readings={readings} />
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
        ? <BookDetails book={selectedBook} cycles={selectedCycles} open={open} disabled={disabled} archive={() => archive(selectedBook)} />
        : <form className="library-form" key={editor.mode} onSubmit={save} onInvalid={(event) => {
          const details = (event.target as HTMLElement).closest("details");
          if (details) details.open = true;
        }}>
          {(editor.mode === "new" || editor.mode === "book") && <BookForm book={editor.mode === "book" ? editor.book : undefined} />}
          {(editor.mode === "new" || editor.mode === "cycle" || editor.mode === "reread") && <CycleForm today={today}
            cycle={editor.mode === "cycle" ? editor.cycle : undefined}
            target={editor.mode === "reread" ? "reading" : editor.mode === "cycle" ? editor.target : undefined}
            historical={editor.mode === "cycle" && selectedCycles[0]?.id !== editor.cycle.id} />}
          {editor.mode === "position" && <PositionField current={editor.cycle.position} />}
          {editor.mode === "delete" && <p>Excluir <strong>{editor.book.title}</strong> e todos os seus ciclos, avaliações e anotações? Essa ação é permanente.</p>}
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
