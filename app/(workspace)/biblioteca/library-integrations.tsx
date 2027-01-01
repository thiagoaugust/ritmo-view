import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { readAll } from "./library-data";
import { ProgressFields, readSession } from "./library-forms";
import { dateLabel, localToday, type Book, type Reading } from "./library-model";

type Achievement = { id: string; title: string; cycle_number: number; completed_on: string | null };

export function ReadingAchievements({ year }: { year: number }) {
  const [items, setItems] = useState<Achievement[] | null>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void readAll<Achievement>("library_achievements", controller.signal, year).then(rows => {
      if (!controller.signal.aborted) setItems(rows.sort((a, b) => (b.completed_on ?? "").localeCompare(a.completed_on ?? "")));
    }, () => { if (!controller.signal.aborted) setItems(null); });
    return () => controller.abort();
  }, [year, revision]);
  return <section className="section">
    <h2>Leituras concluídas em {year}</h2>
    {items === undefined ? <p role="status">Carregando leituras…</p> : !items
      ? <p role="alert">Falha ao consultar leituras. <button className="text-button" onClick={() => {
        setItems(undefined);
        setRevision(revision + 1);
      }}>Tentar novamente</button></p>
      : items.length ? <ul className="tasks">{items.map(item => <li className="task" key={item.id}>
        <div className="task-main">{item.title}<span className="task-details">Leitura {item.cycle_number} · {item.completed_on
          ? dateLabel(item.completed_on) : year}</span></div>
      </li>)}</ul> : <p className="empty">Nenhuma leitura concluída neste ano.</p>}
  </section>;
}

export type ReadingTask = { id: string; title: string; completed: boolean };

export function TaskReading({ task, close }: { task: ReadingTask; close: (message?: string) => void }) {
  const [books, setBooks] = useState<Book[]>();
  const [linked, setLinked] = useState("");
  const [reading, setReading] = useState<Reading>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      const link = await supabase!.from("library_task_links").select("book_id").eq("task_id", task.id).abortSignal(signal);
      if (link.error) throw link.error;
      const id = link.data[0]?.book_id;
      if (!task.completed) {
        const options = await readAll<Book>("library_books", signal);
        if (signal.aborted) return;
        setLinked(id ?? "");
        setBooks(options.filter(b => !b.archived_at || b.id === id).sort((a,b) => a.title.localeCompare(b.title)));
      } else if (!id) {
        if (!signal.aborted) close();
      } else {
        const [book, cycle, session] = await Promise.all([
          supabase!.from("library_books").select("*").eq("id", id).abortSignal(signal),
          supabase!.from("library_cycles").select("*").eq("book_id", id).order("cycle_number", { ascending: false }).limit(1).abortSignal(signal),
          supabase!.from("library_sessions").select("id").eq("task_id", task.id).abortSignal(signal),
        ]);
        if (signal.aborted) return;
        if (book.error || cycle.error || session.error) throw new Error();
        if (session.data.length || !book.data[0] || book.data[0].archived_at || !cycle.data[0]) return close();
        setReading({ book: book.data[0], cycle: cycle.data[0] });
      }
    }
    void load().catch(() => { if (!signal.aborted) setError("Não foi possível consultar a Biblioteca."); });
    return () => controller.abort();
  }, [task, revision, close]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const bookId = String(fields.get("book") ?? "");
    if (!reading && linked === bookId) return close();
    if (!reading && !bookId && !window.confirm("Desvincular a obra desta tarefa?")) return;
    setBusy(true);
    setError("");
    try {
      const links = supabase!.from("library_task_links");
      const result = reading ? await supabase!.rpc("ritmo_task_reading", {
        source_task: task.id, book_id: reading.book.id, cycle_id: reading.cycle.id,
        expected_version: reading.cycle.version, entry: readSession(fields),
      }) : !linked ? await links.insert({ task_id: task.id, book_id: bookId }).select("task_id")
        : await (bookId ? links.update({ book_id: bookId }) : links.delete())
          .eq("task_id", task.id).eq("book_id", linked).select("task_id");
      if (result.error || !result.data?.length) throw new Error();
      close(reading ? "Sessão registrada." : bookId ? "Obra vinculada." : "Vínculo removido.");
    } catch {
      setError("Não foi possível confirmar a gravação. Confira os dados e tente novamente.");
      setBusy(false);
    }
  }

  if (task.completed && !reading && !error) return <span className="sr-only" role="status">Consultando vínculo de leitura…</span>;
  return <Modal title={task.completed ? "Registrar leitura da tarefa concluída" : "Vincular livro"} busy={busy} close={() => close()}>
    <p>{task.title}</p>
    {error && <p role="alert">{error}</p>}
    {!books && !reading ? error ? <button className="secondary" onClick={() => {
      setError("");
      setRevision(revision + 1);
    }}>Tentar novamente</button> : <p role="status">Carregando obras…</p>
      : <form className="library-form" onSubmit={save}>
        {reading ? <>
          <strong>{reading.book.title} · Leitura {reading.cycle.cycle_number}</strong>
          <ProgressFields reading={reading} sessionDate={localToday()} />
        </> : books?.length ? <label>Obra<select name="book" defaultValue={linked}>
          <option value="">Sem vínculo</option>
          {books.map(book => <option key={book.id} value={book.id}>{book.title} {book.authors.join(", ")}</option>)}
        </select></label> : <p>Nenhuma obra ativa na Biblioteca.</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" disabled={busy} onClick={() => close()}>{reading ? "Pular" : "Cancelar"}</button>
          {(reading || !!books?.length) && <button className="primary" disabled={busy}>{reading ? "Registrar sessão" : "Salvar"}</button>}
        </div>
      </form>}
  </Modal>;
}
