"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { agendaRange, asDate, firstDate, lastDate, reportDays, reportMonths, reportWeeks, scoreTotals, shiftDate } from "../agenda.mjs";
import { groupCategoryReport, type ReportTask } from "../category-report.mjs";
import type { ProjectMilestone } from "../project-progress";
import { effortMinutes, formatEffort } from "../task-effort.mjs";
import { AppearanceControls } from "./appearance-controls";
import { ReadingAchievements, TaskReading, type ReadingTask } from "./biblioteca/library-integrations";
import { Habits } from "./habits";
import { Icon, type IconName } from "./ui-icon";
import { Modal } from "./modal";
import { ProjectProgress } from "./project-progress";
import { supabase } from "./supabase";
import { ActionMenu, Loading, ProgressBar } from "./ui";
import { AgendaTrainings } from "./treinos/training-schedule";

type Task = {
  id: string;
  title: string;
  priority: number | null;
  effort_level: number | null;
  scheduled_on: string | null;
  scheduled_time: string | null;
  project_id: string | null;
  project_milestone_id: string | null;
  category_id: string | null;
  status: "open" | "completed" | "canceled";
  version: number;
};
type Category = { id: string; name: string; in_use: boolean };
type Project = {
  id: string;
  title: string;
  category_id: string;
  expected_on: string | null;
  completed_on: string | null;
  archived_at: string | null;
  status: "not_started" | "in_progress" | "completed" | "canceled";
};
type Score = {
  task_id: string;
  title: string;
  kind: "refined" | "completed";
  half_points: number;
  early: boolean;
};
type PeriodScore = Pick<Score, "task_id" | "kind" | "half_points"> & {
  day: string;
  tasks: { priority: number } | null;
};
type Snapshot = {
  today: string; tasks: Task[]; scores: Score[]; categories: Category[]; projects: Project[];
  history_project_id: string | null; project_history: Task[]; project_milestones?: ProjectMilestone[];
};
type CachedPeriodScores = { scores: PeriodScore[]; revision: string; expiresAt: number };
type PeriodScoreCache = Map<string, CachedPeriodScores>;
type Mutation = {
  action: "create" | "edit" | "reschedule" | "complete" | "cancel" | "categorize" | "move";
  task_id: string;
  expected_version?: number;
  task_title?: string;
  task_priority?: number;
  task_effort_level?: number;
  task_date?: string | null;
  task_time?: string | null;
  task_project_id?: string;
  task_project_milestone_id?: string | null;
  task_category_id?: string | null;
};
type Editor = { mode: "new" } | { mode: "edit" | "reschedule" | "categorize"; task: Task };
type Milestone = { id: string; title: string; occurred_on: string; sentiment: "good" | "bad" };
type MilestoneDetail = Milestone & { description: string | null; version: number };

const maxMilestoneDescription = 4000;
const effortLabels = effortMinutes.map((minutes, index) => `E${index + 1} · ${formatEffort(minutes)}`);
const points = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const longDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "UTC" });
const weekDay = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
const snapshotRefreshInterval = 60_000;
const periodCacheLifetime = 120_000;
const milestonesPath = "/marcos-e-feitos";
const trainingPath = "/treinos";
const libraryPath = "/biblioteca";
const MilestonePeriod = createContext<{ start: string; end: string; today: string } | null>(null);
const views = {
  inbox: { label: "Entrada", icon: "inbox" },
  today: { label: "Hoje", icon: "calendar" },
  habits: { label: "Básico que funciona", icon: "habits" },
  week: { label: "Semana", icon: "calendar" },
  month: { label: "Mês", icon: "calendar" },
  year: { label: "Ano", icon: "calendar" },
  projects: { label: "Projetos", icon: "folder" },
  categories: { label: "Categorias", icon: "tag" },
  reports: { label: "Relatórios", icon: "chart" },
} satisfies Record<string, { label: string; icon: IconName }>;
type View = keyof typeof views;
const mainViews = ["inbox", "today", "projects", "habits"] as const;
const reportViews = ["week", "month", "year", "reports"] as const;
const periodTotalLabels = { week: "Total da semana", month: "Total do mês", year: "Total do ano" };
const projectStatuses = { not_started: "Não iniciado", in_progress: "Em andamento", completed: "Concluído", canceled: "Cancelado" };
const milestoneSentiments = { good: "Bom", bad: "Ruim" };

function isActiveProject(project: Project) {
  return project.status === "not_started" || project.status === "in_progress";
}

function capitalizeTitle(title: string) {
  return title.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase("pt-BR"));
}

function Brand() {
  return <div className="brand"><span className="brand-mark"><Icon name="pulse" /></span><span className="brand-name">Ritmo</span></div>;
}

function Login() {
  const [register, setRegister] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = register
        ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
        : await supabase.auth.signInWithPassword({ email, password });
      if (response.error) {
        setError(register ? "Não foi possível criar a conta. Confira os dados e tente novamente." : "Não foi possível entrar. Confira o e-mail e a senha.");
      } else if (register && !response.data.session) {
        setMessage("Confira seu e-mail para confirmar a conta.");
      }
    } catch {
      setError("A conexão falhou. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <div className="login-tools"><AppearanceControls /></div>
      <div className="login-card">
        <Brand />
        <h1>{register ? "Crie sua conta" : "Entre no Ritmo"}</h1>
        {!supabase ? <p>Configure a URL e a chave pública do Supabase em .env.local para entrar.</p> :
          <form onSubmit={submit}>
            <label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
            <label>Senha<input name="password" type="password" minLength={register ? 6 : undefined} autoComplete={register ? "new-password" : "current-password"} required /></label>
            {error && <p role="alert" className="error">{error}</p>}
            {message && <p role="status">{message}</p>}
            <button className="primary" disabled={busy}>{register ? "Criar conta" : "Entrar"}</button>
            <button className="text-button" type="button" disabled={busy} onClick={() => {
              setRegister(!register); setError(""); setMessage("");
            }}>{register ? "Já tenho uma conta" : "Criar uma conta"}</button>
          </form>}
      </div>
    </main>
  );
}

function CategorySelect({ categories, value, required }: { categories: Category[]; value?: string | null; required?: boolean }) {
  return <label>Categoria<select name="category" defaultValue={value ?? ""} required={required}>
    <option value="" disabled={required}>{required ? "Selecione uma categoria" : "Sem categoria"}</option>
    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
  </select></label>;
}

function TaskEffortSelect({ value, disabled }: { value?: number | null; disabled: boolean }) {
  return <label>Esforço estimado<select name="effort" defaultValue={value ?? 0} disabled={disabled}>
    <option value={0}>Sem estimativa</option>
    {effortLabels.map((label, index) => <option key={label} value={index + 1}>{label}</option>)}
  </select></label>;
}

function TaskEditor({ editor, categories, today, tomorrow, defaultDate, busy, error, close, save }: {
  editor: Editor; today: string; tomorrow: string; defaultDate: string; busy: boolean; error: string;
  categories: Category[];
  close: () => void; save: (mutation: Mutation) => Promise<boolean>;
}) {
  const { mode } = editor;
  const task = mode === "new" ? undefined : editor.task;
  const taskId = useRef<string | null>(null);
  const [date, setDate] = useState(mode === "reschedule" ? today : task?.scheduled_on ?? defaultDate);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (mode === "categorize") {
      void save({ action: mode, task_id: editor.task.id, expected_version: editor.task.version,
        task_category_id: String(form.get("category") ?? "") || null });
      return;
    }
    const enteredTitle = String(form.get("title") ?? "").trim();
    const taskTitle = mode === "new" ? capitalizeTitle(enteredTitle) : enteredTitle;
    const effortLevel = Number(form.get("effort"));
    taskId.current ??= task?.id ?? crypto.randomUUID();
    void save({
      action: mode === "new" ? "create" : mode,
      task_id: taskId.current,
      expected_version: task?.version,
      task_title: mode === "reschedule" ? undefined : taskTitle,
      task_priority: mode === "reschedule" ? undefined : Number(form.get("priority") ?? 4),
      task_effort_level: mode === "edit" ? effortLevel : effortLevel || undefined,
      task_date: date || null,
      task_time: date ? String(form.get("time") ?? "") || null : null,
    });
  }

  const title = mode === "new" ? "Nova tarefa" : mode === "reschedule" ? "Reagendar tarefa"
    : mode === "categorize" ? "Categoria da tarefa" : task?.scheduled_on ? "Editar tarefa" : "Refinar tarefa";
  return (
    <Modal title={title} close={close} busy={busy}>
      <form onSubmit={submit}>
        {mode === "reschedule" || mode === "categorize" ? <p>{task?.title}</p> : <label>Título<input name="title" defaultValue={task?.title} maxLength={160} pattern=".*\S.*" required
          // Let showModal focus the input once the dialog is open.
          ref={(input) => input?.setAttribute("autofocus", "")} /></label>}
        {mode === "categorize" && <CategorySelect categories={categories} value={task?.category_id} />}
        {mode !== "categorize" && <div className="form-row">
          <label>Data<input aria-label="Data" type="date" min={today} max={lastDate} value={date} onChange={(event) => setDate(event.target.value)} required={Boolean(task)} /></label>
          <label>Horário<input name="time" type="time" defaultValue={task?.scheduled_time?.slice(0, 5)} disabled={!date} /></label>
        </div>}
        {mode === "edit" && !task?.scheduled_on && <div className="page-actions" role="group" aria-label="Atalhos de data">
          <button className={date === today ? "primary" : "secondary"} type="button" aria-pressed={date === today}
            disabled={busy} onClick={() => setDate(today)}>Hoje</button>
          {tomorrow && <button className={date === tomorrow ? "primary" : "secondary"} type="button" aria-pressed={date === tomorrow}
            disabled={busy} onClick={() => setDate(tomorrow)}>Amanhã</button>}
        </div>}
        {mode !== "reschedule" && mode !== "categorize" && task?.priority !== 0 && <label>Prioridade<select name="priority" defaultValue={task?.priority ?? (task?.project_id ? "" : 4)} required>
          {task?.project_id && task.priority === null && <option value="" disabled>Escolha a prioridade</option>}
          <option value="1">P1 · Alta</option><option value="2">P2</option><option value="3">P3</option><option value="4">P4 · Baixa</option>
        </select></label>}
        {(mode === "new" || mode === "edit") && <TaskEffortSelect value={task?.effort_level} disabled={busy} />}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions"><button className="secondary" type="button" onClick={close} disabled={busy}>Voltar</button>
          <button className="primary" disabled={busy}>{mode === "reschedule" ? "Reagendar como P0" : "Salvar tarefa"}</button></div>
      </form>
    </Modal>
  );
}

function CatalogEditor({ kind, categories, defaultCategoryId, busy, error, close, save }: {
  kind: "project" | "category" | "milestone"; categories: Category[]; defaultCategoryId?: string; busy: boolean; error: string;
  close: () => void; save: (id: string, name: string, category: string, expected: string) => void;
}) {
  const id = useRef<string | null>(null);
  const project = kind === "project";
  const labels = { project: ["Novo projeto", "Salvar projeto"], category: ["Nova categoria", "Salvar categoria"], milestone: ["Novo marco", "Salvar marco"] };
  return <Modal title={labels[kind][0]} close={close} busy={busy}>
    <form onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      id.current ??= crypto.randomUUID();
      save(id.current, String(form.get("name") ?? "").trim(), String(form.get("category") ?? ""), String(form.get("expected") ?? ""));
    }}>
      <label>{project ? "Título" : "Nome"}<input name="name" maxLength={160} pattern=".*\S.*" required
        ref={(input) => input?.setAttribute("autofocus", "")} /></label>
      {project && <>
        <CategorySelect categories={categories} value={defaultCategoryId} required />
        <label>Previsão de conclusão (opcional)<input type="date" name="expected" min={firstDate} max={lastDate} /></label>
      </>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        <button className="secondary" type="button" onClick={close} disabled={busy}>Voltar</button>
        <button className="primary" disabled={busy}>{labels[kind][1]}</button>
      </div>
    </form>
  </Modal>;
}

async function readPeriodScores(start: string, end: string, signal: AbortSignal) {
  const scores: PeriodScore[] = [];
  let cursor: PeriodScore | undefined;

  for (;;) {
    const query = supabase!.from("score_events")
      .select("task_id,kind,day,half_points,tasks(priority)", { count: "exact" })
      .gte("day", start).lte("day", end)
      .order("task_id").order("kind").limit(500).abortSignal(signal);
    if (cursor) {
      query.or(`task_id.gt.${cursor.task_id},and(task_id.eq.${cursor.task_id},kind.gt.${cursor.kind})`);
    }

    const { data, count, error } = await query.overrideTypes<PeriodScore[], { merge: false }>();
    if (error) throw new Error(error.message);
    scores.push(...data);
    if (!data.length || (count !== null && data.length >= count)) return scores;
    cursor = data[data.length - 1];
  }
}

function restorePeriodCache(storageKey: string): PeriodScoreCache {
  try {
    const entries = JSON.parse(window.sessionStorage.getItem(storageKey) ?? "[]") as [string, CachedPeriodScores][];
    const now = Date.now();
    const fresh = entries.filter(([key, entry]) =>
      typeof key === "string" && Number.isFinite(entry?.expiresAt) &&
      entry.expiresAt > now && entry.expiresAt <= now + periodCacheLifetime &&
      typeof entry.revision === "string" && Array.isArray(entry.scores) && entry.scores.every((score) =>
        score && typeof score.day === "string" && Number.isInteger(score.half_points) && score.half_points > 0 &&
        (score.kind === "completed" || score.kind === "refined") &&
        (score.tasks === null || (Number.isInteger(score.tasks?.priority) && score.tasks.priority >= 0 && score.tasks.priority <= 4))
      ),
    );
    return new Map(fresh);
  } catch {
    return new Map();
  }
}

function CompletionReport({ period, start, end, today, scores }: {
  period: "week" | "month" | "year"; start: string; end: string; today: string; scores: PeriodScore[];
}) {
  const weekly = period === "week";
  const monthly = period === "month";
  const current = weekly ? today : today.slice(0, 7);
  const buckets = monthly ? reportWeeks(start, end).map((week) => ({
    label: `${shortDate.format(asDate(week.start))} a ${shortDate.format(asDate(week.end))}`,
    short: shortDate.format(asDate(week.start)).slice(0, 5),
    totals: scoreTotals(scores.filter((score) => score.day >= week.start && score.day <= week.end)),
    current: false,
  })) : (weekly ? reportDays(start, end) : reportMonths(start.slice(0, 4), today)).map((date) => ({
    label: weekly ? weekDay.format(asDate(date)) : monthName.format(asDate(date + "-01")),
    short: weekly ? date.slice(8) : date.slice(5),
    totals: scoreTotals(scores.filter((score) => score.day.startsWith(date))),
    current: date === current,
  }));
  const tallest = Math.max(...buckets.map(({ totals }) => totals.halfPoints));

  function row(label: string, { halfPoints, completed, priorities }: ReturnType<typeof scoreTotals>, variant?: "total" | "current") {
    return <tr key={label} className={variant && `completion-${variant}`}>
      <th scope="row" aria-current={variant === "current" ? "date" : undefined}>{label}</th>
      <td>{points.format(halfPoints / 2)}</td><td>{completed}</td>
      {priorities.map((count, priority) => <td key={priority}>{count}</td>)}
    </tr>;
  }

  return <>
    {tallest > 0 && <figure className="period-chart" aria-hidden="true">
      <figcaption>Evolução dos pontos</figcaption>
      <div className="chart-bars">
        {[...buckets].reverse().map(({ label, short, totals, current }) => <div className="chart-column" key={label}>
          <div className="chart-track"><span className="chart-fill" data-current={current}
            style={{ height: `${totals.halfPoints / tallest * 100}%` }} /></div>
          <span>{short}</span>
        </div>)}
      </div>
    </figure>}
    <div className="completion-report" role="region" aria-label={weekly ? "Resumo semanal" : monthly ? "Resumo mensal" : "Resumo anual"} tabIndex={0}>
    <table className="priority-counts completion-counts">
      <caption className="sr-only">Evolução dos pontos e tarefas concluídas por {weekly ? "dia" : monthly ? "semana de segunda a domingo no mês" : "mês"}</caption>
      <thead><tr>
        <th scope="col">{weekly ? "Dia" : monthly ? "Semana" : "Mês"}</th><th scope="col">Pontos</th><th scope="col">Concluídas</th>
        {[0, 1, 2, 3, 4].map((priority) => <th scope="col" key={priority}>
          <span className={"priority priority-" + priority}>P{priority}</span>
        </th>)}
      </tr></thead>
      <tbody>
        {row(periodTotalLabels[period], scoreTotals(scores), "total")}
        {(weekly ? [...buckets].reverse() : buckets).map(({ label, totals, current }) =>
          row(label, totals, current ? "current" : undefined))}
      </tbody>
    </table>
    </div>
  </>;
}

function PeriodTotals({ halfPoints, completed }: { halfPoints: number; completed: number }) {
  const total = points.format(halfPoints / 2);
  return <div className="period-totals">
    <p><strong>{total}</strong> {total === "1" ? "ponto" : "pontos"}</p>
    <p><strong>{completed}</strong> {completed === 1 ? "tarefa concluída" : "tarefas concluídas"}</p>
  </div>;
}

function PeriodSummary({ period, start, end, snapshot, cache, storageKey }: {
  period: "week" | "month" | "year"; start: string; end: string; snapshot: Snapshot;
  cache: PeriodScoreCache; storageKey: string;
}) {
  const [result, setResult] = useState<PeriodScore[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const { today, tasks, scores } = snapshot;
  const cacheKey = `${start}/${end}`;
  const revision = start <= today && today <= end
    ? `${today}:${JSON.stringify(scores.map(({ task_id, kind, half_points }) => [task_id, kind, half_points]))}` : "";

  useEffect(() => {
    const cached = cache.get(cacheKey);
    const validCache = cached && cached.expiresAt > Date.now() && cached.revision === revision;
    const controller = new AbortController();
    const reading = validCache ? Promise.resolve(cached.scores) : readPeriodScores(start, end, controller.signal);
    void reading.then((scores) => {
      if (controller.signal.aborted) return;

      if (!validCache) {
        const now = Date.now();
        for (const [key, entry] of cache) {
          if (entry.expiresAt <= now) cache.delete(key);
        }
        cache.set(cacheKey, { scores, revision, expiresAt: now + periodCacheLifetime });
        try {
          window.sessionStorage.setItem(storageKey, JSON.stringify([...cache]));
        } catch {
          // The in-memory cache is still available if browser storage fails.
        }
      }
      setResult(scores);
    }).catch(() => {
      if (!controller.signal.aborted) setResult("error");
    });
    return () => controller.abort();
  }, [start, end, tasks, cache, cacheKey, revision, storageKey, attempt]);

  if (!result) return <p className="period-summary" role="status">Carregando resumo do período…</p>;
  if (result === "error") return <p className="load-error" role="alert">Não foi possível carregar o resumo do período. <button className="text-button" onClick={() => {
    setResult(null);
    setAttempt((current) => current + 1);
  }}>Tentar novamente</button></p>;
  const totals = scoreTotals(result);
  return <>
    <section className="period-summary" aria-labelledby="period-summary-title">
      <h2 id="period-summary-title">{periodTotalLabels[period]}</h2>
      <PeriodTotals halfPoints={totals.halfPoints} completed={totals.completed} />
    </section>
    <CompletionReport period={period} start={start} end={end} today={today} scores={result} />
  </>;
}

async function readCompletedTasks(signal: AbortSignal) {
  const tasks: ReportTask[] = [];
  let cursor: string | undefined;
  for (;;) {
    const query = supabase!.from("tasks").select("id,title,project_id,category_id,effort_level,score_events(day)")
      .eq("status", "completed").eq("score_events.kind", "completed")
      .order("id").limit(500).abortSignal(signal);
    if (cursor) query.gt("id", cursor);

    const { data, error } = await query.overrideTypes<ReportTask[], { merge: false }>();
    if (error) throw new Error(error.message);
    if (!data.length) return tasks;
    tasks.push(...data);
    cursor = data[data.length - 1].id;
  }
}

function CategoryReport({ snapshot, openProject, confirmDelete, busy }: {
  snapshot: Snapshot; openProject: (id: string) => void; confirmDelete: (task: Pick<Task, "id" | "title">) => void; busy: boolean;
}) {
  const [result, setResult] = useState<ReportTask[] | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void readCompletedTasks(controller.signal).then((tasks) => {
      if (!controller.signal.aborted) setResult(tasks);
    }).catch(() => {
      if (!controller.signal.aborted) setResult("error");
    });
    return () => controller.abort();
  }, [snapshot, attempt]);

  if (!result) return <p role="status">Carregando relatório por categoria…</p>;
  if (result === "error") return <p className="load-error" role="alert">Não foi possível carregar o relatório. <button className="text-button" onClick={() => {
    setResult(null);
    setAttempt((current) => current + 1);
  }}>Tentar novamente</button></p>;

  const groups = groupCategoryReport(snapshot.categories ?? [], snapshot.projects ?? [], result);
  const archivedProjectIds = new Set(snapshot.projects.filter((project) => project.archived_at).map((project) => project.id));
  const archivedTaskIds = new Set(result.filter((task) => task.project_id && archivedProjectIds.has(task.project_id)).map((task) => task.id));
  const projectCount = groups.reduce((total, group) => total + group.projects.length, 0);
  const effortByCategory = groups.map((group) => ({
    ...group,
    minutes: group.tasks.reduce((total, task) => total + (effortMinutes[(task.effortLevel ?? 0) - 1] ?? 0), 0),
  })).filter(({ minutes }) => minutes > 0).sort((a, b) => b.minutes - a.minutes);
  const totalEffort = effortByCategory.reduce((sum, { minutes }) => sum + minutes, 0);
  return <>
    <div className="period-totals">
      <p><strong>{points.format(result.length)}</strong> {result.length === 1 ? "tarefa concluída" : "tarefas concluídas"}</p>
      <p><strong>{points.format(projectCount)}</strong> {projectCount === 1 ? "projeto concluído" : "projetos concluídos"}</p>
    </div>
    {totalEffort > 0 && <section className="category-effort" aria-labelledby="category-effort-heading">
      <h2 id="category-effort-heading">Esforço estimado das tarefas concluídas</h2>
      <ul>{effortByCategory.map(({ id, name, minutes }) => <li key={id ?? "uncategorized"}>
        <div><span>{name}</span><strong>{formatEffort(minutes)}</strong></div>
        <ProgressBar value={minutes} total={totalEffort} label={`Participação de ${name} no total estimado`} />
      </li>)}</ul>
    </section>}
    {groups.length === 0 ? <p className="empty">Nenhuma tarefa ou projeto concluído.</p> :
      <div className="category-report">
        {groups.map((group) => <details className="category-report-group" key={group.id ?? "uncategorized"}>
          <summary>
            <strong>{group.name}</strong>
            <span className="category-report-counts">
              <span>{points.format(group.tasks.length)} {group.tasks.length === 1 ? "tarefa" : "tarefas"}</span>
              <span>{points.format(group.projects.length)} {group.projects.length === 1 ? "projeto" : "projetos"}</span>
            </span>
          </summary>
          <div className="category-report-details">
            <div>
              <h2>Tarefas concluídas</h2>
              {group.tasks.length ? <ul className="score-list">{group.tasks.map((task) => <li key={task.id}>
                <span>{task.title}
                  {task.projectTitle && <small>{task.projectTitle}</small>}
                  {task.effortLevel != null && <small>{effortLabels[task.effortLevel - 1]}</small>}
                </span>
                <div className="task-actions">
                  {task.completedOn && <time dateTime={task.completedOn}>{shortDate.format(asDate(task.completedOn))}</time>}
                  {!archivedTaskIds.has(task.id) && <button type="button" className="text-button danger" disabled={busy}
                    aria-label={"Excluir tarefa concluída: " + task.title} onClick={() => confirmDelete(task)}>Excluir</button>}
                </div>
              </li>)}</ul> : <p className="report-empty">Nenhuma tarefa concluída.</p>}
            </div>
            <div>
              <h2>Projetos concluídos</h2>
              {group.projects.length ? <ul className="score-list">{group.projects.map((project) => <li key={project.id}>
                <button className="text-button project-link" onClick={() => openProject(project.id)}>{project.title}</button>
              </li>)}</ul> : <p className="report-empty">Nenhum projeto concluído.</p>}
            </div>
          </div>
        </details>)}
      </div>}
  </>;
}

function MilestoneSentiment({ sentiment }: { sentiment: Milestone["sentiment"] }) {
  return <span className={"milestone-sentiment milestone-" + sentiment}>
    <span aria-hidden="true">{sentiment === "good" ? "🙂" : "🙁"}</span>{milestoneSentiments[sentiment]}
  </span>;
}

function MilestoneEditor({ record, defaultDate, today, close, saved }: {
  record: Milestone | null; defaultDate: string; today: string; close: () => void; saved: (message: string) => void;
}) {
  const [id] = useState(() => record?.id ?? crypto.randomUUID());
  const [mode, setMode] = useState<"view" | "edit" | "delete">(record ? "view" : "edit");
  const [detail, setDetail] = useState<MilestoneDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const existingId = record?.id;

  useEffect(() => {
    if (!existingId) return;
    const controller = new AbortController();
    void (async () => {
      const response = await supabase!.from("milestones").select("id,title,occurred_on,sentiment,description,version")
        .eq("id", existingId).abortSignal(controller.signal).maybeSingle().overrideTypes<MilestoneDetail, { merge: false }>();
      if (controller.signal.aborted) return;
      if (response.error) setError("Não foi possível abrir o registro. Tente novamente.");
      else if (!response.data) setError("Este registro não está mais disponível.");
      else setDetail(response.data);
    })();
    return () => controller.abort();
  }, [existingId]);

  function changeMode(next: typeof mode) {
    setError("");
    setMode(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current) return;
    const form = new FormData(event.currentTarget);
    const previousDescription = detail?.description ?? null;
    const input = form.get("description");
    const description = typeof input === "string" && input !== (previousDescription ?? "").replace(/\r\n?/g, "\n")
      ? input.trim() || null
      : previousDescription;
    if (description && description !== previousDescription && [...description].length > maxMilestoneDescription) {
      setError(`A descrição deve ter até ${maxMilestoneDescription} caracteres.`);
      return;
    }
    const table = supabase!.from("milestones");
    writing.current = true;
    setBusy(true);
    setError("");
    try {
      let response;
      let message = "Registro excluído.";
      if (mode === "delete" && detail) {
        response = await table.delete().eq("id", id).eq("version", detail.version).select("id").maybeSingle();
      } else {
        const values = {
          title: String(form.get("title")).trim(),
          occurred_on: String(form.get("occurred_on")),
          sentiment: String(form.get("sentiment")),
          description,
        };
        response = detail
          ? await table.update({ ...values, version: detail.version + 1 }).eq("id", id).eq("version", detail.version).select("id").maybeSingle()
          : await table.upsert({ id, ...values }, { onConflict: "user_id,id", ignoreDuplicates: true });
        message = `Registro salvo em ${values.occurred_on.slice(0, 4)}.`;
      }

      if (response.error) setError("Não foi possível salvar a alteração. Tente novamente.");
      else if (detail && !response.data) setError("Este registro mudou. Feche a janela e abra o registro novamente.");
      else saved(message);
    } catch {
      setError("A conexão falhou. Tente novamente.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const heading = mode === "delete" ? "Excluir registro?" : mode === "edit"
    ? (record ? "Editar marco ou feito" : "Novo marco ou feito") : (detail?.title ?? record?.title ?? "Marco ou feito");

  return <Modal title={heading} close={close} busy={busy}>
    {error && <p className="error" role="alert">{error}</p>}
    {mode === "view" && (detail ? <>
      <p className="task-details"><time dateTime={detail.occurred_on}>{shortDate.format(asDate(detail.occurred_on))}</time>
        <MilestoneSentiment sentiment={detail.sentiment} /></p>
      {detail.description && <p className="milestone-description">{detail.description}</p>}
      <div className="dialog-actions">
        <button className="text-button danger" onClick={() => changeMode("delete")}>Excluir</button>
        <button className="primary" onClick={() => changeMode("edit")}>Editar</button>
      </div>
    </> : !error && <p role="status">Carregando registro…</p>)}
    {mode === "edit" && <form onSubmit={submit}>
      <label>Título<input name="title" required maxLength={160} pattern=".*\S.*" defaultValue={detail?.title} disabled={busy} autoFocus /></label>
      <div className="form-row">
        <label>Data do acontecimento<input name="occurred_on" type="date" min={firstDate} max={today}
          required defaultValue={detail?.occurred_on ?? defaultDate} disabled={busy} /></label>
        <label>Classificação<select name="sentiment" required defaultValue={detail?.sentiment ?? ""} disabled={busy}>
          <option value="" disabled>Selecione</option>
          <option value="good">Bom</option>
          <option value="bad">Ruim</option>
        </select></label>
      </div>
      <label>Descrição (opcional, até {maxMilestoneDescription} caracteres)<textarea name="description" rows={5} defaultValue={detail?.description ?? ""} disabled={busy} /></label>
      <div className="dialog-actions">
        <button className="secondary" type="button" disabled={busy} onClick={record ? () => changeMode("view") : close}>Voltar</button>
        <button className="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button>
      </div>
    </form>}
    {mode === "delete" && <form onSubmit={submit}>
      <p>Confirme a exclusão de “{detail?.title}”.</p>
      <div className="dialog-actions">
        <button className="secondary" type="button" disabled={busy} onClick={() => changeMode("view")}>Voltar</button>
        <button className="danger-button" disabled={busy}>{busy ? "Excluindo…" : "Excluir registro"}</button>
      </div>
    </form>}
  </Modal>;
}

function MilestoneSection({ start, end, today }: { start: string; end: string; today: string }) {
  const headingId = useId();
  const newButton = useRef<HTMLButtonElement>(null);
  const [records, setRecords] = useState<Milestone[] | null>(null);
  const [selection, setSelection] = useState<Milestone | "new" | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const response = await supabase!.rpc("ritmo_milestones", { start_on: start, end_on: end }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (response.error) setLoadError(true);
      else setRecords(response.data as Milestone[]);
    })();
    return () => controller.abort();
  }, [start, end, revision]);

  function refresh() {
    setRecords(null);
    setLoadError(false);
    setRevision((current) => current + 1);
  }

  const good = records?.filter((record) => record.sentiment === "good").length ?? 0;
  return <section className="section" aria-labelledby={headingId}>
    <div className="section-heading milestones-heading">
      <h2 id={headingId}>Registros de {start.slice(0, 4)}</h2>
      <button ref={newButton} className="primary" onClick={() => { setNotice(""); setSelection("new"); }}>Novo marco ou feito</button>
    </div>
    <p className={notice ? "notice" : "sr-only"} role="status">{notice}</p>
    {loadError ? <p className="load-error" role="alert">Não foi possível carregar os registros do ano.
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </p> : !records ? <p role="status">Carregando marcos e feitos…</p> : <>
      <p className="period-totals"><span>Feitos bons <strong>{good}</strong></span>
        <span>Feitos ruins <strong>{records.length - good}</strong></span></p>
      {records.length ? <ul className="tasks">{records.map((record) => <li className="task" key={record.id}>
        <button className="text-button project-link" onClick={() => { setNotice(""); setSelection(record); }}>
          {record.title}<span className="task-details"><time dateTime={record.occurred_on}>{shortDate.format(asDate(record.occurred_on))}</time>
            <MilestoneSentiment sentiment={record.sentiment} /></span>
        </button>
      </li>)}</ul> : <p className="empty">Nenhum marco ou feito neste ano.</p>}
    </>}
    <ReadingAchievements year={Number(start.slice(0, 4))} />
    {selection && <MilestoneEditor record={selection === "new" ? null : selection} defaultDate={today <= end ? today : ""}
      today={today} close={() => setSelection(null)} saved={(message) => {
        setSelection(null);
        setNotice(message);
        refresh();
        requestAnimationFrame(() => newButton.current?.focus());
      }} />}
  </section>;
}

export function Milestones() {
  const period = useContext(MilestonePeriod);
  return period && <MilestoneSection key={period.start} {...period} />;
}

function ProjectGrid({ categories, projects, busy, openProject, newProject }: {
  categories: Category[]; projects: Project[]; busy: boolean; openProject: (id: string) => void; newProject: (categoryId: string) => void;
}) {
  const projectsByCategory = new Map(categories.map(({ id, name }) => [id, { id, name, items: [] as Project[] }]));
  for (const project of projects) {
    if (!project.archived_at && project.status !== "completed") projectsByCategory.get(project.category_id)?.items.push(project);
  }
  const groups = [...projectsByCategory.values()].filter(({ items }) => items.length > 0)
    .sort((first, second) => first.name.localeCompare(second.name, "pt-BR"));
  const completed = projects.filter((project) => project.status === "completed").sort((first, second) =>
    (second.completed_on ?? "").localeCompare(first.completed_on ?? "") || first.title.localeCompare(second.title, "pt-BR"),
  );
  const archived = projects.filter((project) => project.archived_at).sort((first, second) => first.title.localeCompare(second.title, "pt-BR"));

  return <div className="project-columns">
    <div className="project-grid">
      {groups.map(({ id, name, items }) => {
        items.sort((first, second) => first.title.localeCompare(second.title, "pt-BR"));
        return <section className="project-category" key={id} aria-label={name}>
          <header className="project-category-heading">
            <h2>{name}</h2>
            <button type="button" className="icon-button" disabled={busy} aria-label={"Novo projeto em " + name}
              onClick={() => newProject(id)}>+</button>
          </header>
          {[
            { status: "in_progress", title: "Em andamento" },
            { status: "not_started", title: "Não iniciados" },
            { status: "canceled", title: "Cancelados" },
          ].map(({ status, title }) => {
            const matching = items.filter((project) => project.status === status);
            return matching.length > 0 && <section key={status} aria-label={title}>
              <h3>{title}</h3>
              <ul className="tasks">
                {matching.map((project) => <li className="task" key={project.id} data-project-status={project.status}>
                  <button className="text-button project-link" disabled={busy} onClick={() => openProject(project.id)}>
                    {project.title}
                    {project.expected_on && <span className="task-details">
                      <time dateTime={project.expected_on}>Previsão {shortDate.format(asDate(project.expected_on))}</time>
                    </span>}
                  </button>
                </li>)}
              </ul>
            </section>;
          })}
        </section>;
      })}
      {!groups.length && <p className="empty">{completed.length || archived.length ? "Nenhum projeto em andamento ou por iniciar." : "Nenhum projeto cadastrado."}</p>}
    </div>
    <section className="project-completed" aria-labelledby="project-completed-heading">
      <h2 id="project-completed-heading">Projetos concluídos</h2>
      {completed.length ? <ol className="tasks">{completed.map((project) => (
        <li className="task" key={project.id} data-project-status={project.status}>
          <button className="text-button project-link" disabled={busy} onClick={() => openProject(project.id)}>
            {project.title}
            <span className="task-details">
              <span>{projectsByCategory.get(project.category_id)?.name}</span>
              {project.completed_on && <time dateTime={project.completed_on}>{shortDate.format(asDate(project.completed_on))}</time>}
            </span>
          </button>
        </li>
      ))}</ol> : <p className="empty">Nenhum projeto concluído.</p>}
    </section>
    {archived.length > 0 && <details className="project-archive">
      <summary><strong>Engavetados</strong></summary>
      <ul className="tasks">{archived.map((project) => <li className="task" key={project.id}>
        <button className="text-button project-link" disabled={busy} onClick={() => openProject(project.id)}>
          {project.title}<span className="task-details">{projectsByCategory.get(project.category_id)?.name}</span>
        </button>
      </li>)}</ul>
    </details>}
  </div>;
}

function Workspace({ email, userId, children }: { email: string; userId: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const milestones = pathname === milestonesPath;
  const training = pathname === trainingPath;
  const library = pathname === libraryPath;
  const modulePage = training || library;
  const periodCacheKey = `ritmo:period-scores:v1:${userId}`;
  const [data, setData] = useState<Snapshot | null>(null);
  const [periodCache, setPeriodCache] = useState(() => restorePeriodCache(periodCacheKey));
  const [activeView, setView] = useState<View>("today");
  const view = milestones ? "milestones" : activeView;
  const pageLabel = library ? "Biblioteca" : training ? "Treinos" : view === "milestones" ? "Marcos e feitos" : views[view].label;
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const main = useRef<HTMLElement>(null);
  const mobileMenu = useRef<HTMLButtonElement>(null);
  const [readingTask, setReadingTask] = useState<ReadingTask | null>(null);
  const closeReading = useCallback((message?: string) => {
    setReadingTask(null);
    if (message) setNotice({ text: message });
  }, []);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [agendaDate, setAgendaDate] = useState<string | null>(null);
  const [milestoneDate, setMilestoneDate] = useState<string | null>(null);
  const currentPeriodButton = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [taskToMove, setTaskToMove] = useState<Task | null>(null);
  const [cancel, setCancel] = useState<Task | null>(null);
  const [deleteCompletedTask, setDeleteCompletedTask] = useState<Pick<Task, "id" | "title"> | null>(null);
  const [deleteCategory, setDeleteCategory] = useState<Category | null>(null);
  const [panel, setPanel] = useState<"score" | "date" | "import" | "project" | "category" | "milestone" | "cancel-project" | "delete-project" | null>(null);
  const [defaultProjectCategoryId, setDefaultProjectCategoryId] = useState<string>();
  const [selectedDate, setSelectedDate] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; visible?: boolean } | null>(null);
  const [projectCelebrations, setProjectCelebrations] = useState<{ projectId: string; taskId: string }[]>([]);
  const request = useRef(0);
  const lastSnapshotRequest = useRef(0);
  const writing = useRef(false);
  const quickTaskInput = useRef<HTMLInputElement>(null);
  const pendingQuickTask = useRef<{
    id: string; title: string; date: string | null; effortLevel?: number; projectId?: string; milestoneId?: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    lastSnapshotRequest.current = Date.now();
    const response = await supabase!.rpc("ritmo_snapshot", projectId ? { selected_project_id: projectId } : undefined);
    if (current !== request.current) return;
    if (response.error) {
      lastSnapshotRequest.current = 0;
      setLoadError(true);
      return;
    }
    const snapshot = response.data as Snapshot;
    setData(snapshot);
    setLoadError(false);
    return snapshot;
  }, [projectId]);

  useEffect(() => {
    if (modulePage) return;
    const onVisible = () => {
      if (document.visibilityState === "visible" && !writing.current &&
          Date.now() - lastSnapshotRequest.current >= snapshotRefreshInterval) void refresh();
    };
    void refresh();
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, snapshotRefreshInterval);
    return () => {
      request.current += 1;
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, modulePage]);

  async function write(operation: () => PromiseLike<{ error: { code: string; message: string } | null }>, message: string,
    onRefresh?: (snapshot: Snapshot) => void) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice(null);
    try {
      const response = await operation();
      if (response.error) {
        setError(response.error.code === "P0001" || response.error.code === "PT429"
          ? response.error.message
          : "Não foi possível salvar. Tente novamente.");
        await refresh();
        return false;
      }
      const snapshot = await refresh();
      if (snapshot) onRefresh?.(snapshot);
      setNotice({ text: message });
      return true;
    } catch {
      setError("A conexão falhou. Tente novamente.");
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  async function mutate(mutation: Mutation) {
    const messages = { complete: "Tarefa concluída.", cancel: "Tarefa cancelada.", move: "Tarefa movida.",
      create: "Tarefa salva.", edit: "Tarefa salva.", reschedule: "Tarefa salva.", categorize: "Tarefa salva." };
    const message = messages[mutation.action];
    const celebrate = mutation.action === "complete" && selectedProject && projectDetailLoaded;
    const saved = await write(() => supabase!.rpc("ritmo_task", mutation), message, celebrate ? (snapshot) => {
      if (snapshot.history_project_id === selectedProject.id &&
        snapshot.project_history.some((task) => task.id === mutation.task_id && task.status === "completed")) {
        setProjectCelebrations((events) => [...events, { projectId: selectedProject.id, taskId: mutation.task_id }]);
      }
    } : undefined);
    if (saved) { setEditor(null); setCancel(null); setTaskToMove(null); }
    return saved;
  }

  async function saveCatalog(kind: "project" | "category", id: string, name: string, category: string, expected: string) {
    const saved = kind === "project"
      ? await write(() => supabase!.rpc("ritmo_create_project", {
        project_id: id, project_title: name, project_category_id: category, project_expected_on: expected || null,
      }), "Projeto cadastrado.")
      : await write(() => supabase!.rpc("ritmo_category", {
        action: "create", category_id: id, category_name: name,
      }), "Categoria cadastrada.");
    if (saved) setPanel(null);
  }

  function clearPeriodCache() {
    setPeriodCache(new Map());
    try {
      window.sessionStorage.removeItem(periodCacheKey);
    } catch {
      // The in-memory cache is reset even if browser storage fails.
    }
  }

  async function importTasks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current) return;
    const file = new FormData(event.currentTarget).get("tasks");
    if (!(file instanceof File) || !file.name) return;
    setNotice(null);
    if (file.size > 256 * 1024) {
      setError("O arquivo excede o limite de 256 KiB.");
      return;
    }

    writing.current = true;
    setBusy(true);
    setError("");
    let imported = false;
    try {
      const { data: { session } } = await supabase!.auth.getSession();
      if (!session) {
        setError("Entre na sua conta para importar tarefas.");
        return;
      }
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: file,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Não foi possível importar as tarefas.");
        return;
      }

      const count = result.ids.length;
      imported = true;
      clearPeriodCache();
      setPanel(null);
      setNotice({ text: `Importação concluída para ${count === 1 ? "1 tarefa" : `${count} tarefas`}.`, visible: true });
      await refresh();
    } catch {
      if (imported) setLoadError(true);
      else setError("Não foi possível confirmar a importação. Confira suas tarefas antes de reenviar o arquivo.");
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const openEditor = useCallback((value: Editor) => { setError(""); setEditor(value); }, []);
  const projects = data?.projects ?? [];
  const selectedProject = !modulePage && view === "projects" ? projects.find((project) => project.id === projectId) : undefined;
  const projectArchived = Boolean(selectedProject?.archived_at);
  const quickProjectId = selectedProject && !projectArchived && isActiveProject(selectedProject) ? selectedProject.id : undefined;
  const projectDetailLoaded = Boolean(selectedProject && data?.history_project_id === selectedProject.id);
  const projectMilestones = projectDetailLoaded ? data?.project_milestones ?? [] : [];
  const openProjectMilestones = projectMilestones.filter((milestone) => !milestone.closed_on);
  const projectTasks = data?.tasks.filter((task) => selectedProject && task.project_id === selectedProject.id) ?? [];
  const deletingProject = panel === "delete-project";
  const confirmingProject = deletingProject || panel === "cancel-project";
  const annual = view === "year";
  const taskView = !modulePage && !milestones && view !== "habits" && view !== "projects" && view !== "categories" && view !== "reports";
  const catalogPanel = panel === "project" || panel === "category" || panel === "milestone" ? panel : null;
  const canCreate = Boolean(data && ((taskView && !annual) || quickProjectId) && !busy && !editor && !taskToMove && !cancel && !deleteCompletedTask && !panel && !focusTaskId && !readingTask);
  const quickAdd = view === "inbox" || view === "today" || Boolean(quickProjectId);

  async function addTask(event: FormEvent<HTMLFormElement>, milestoneId?: string) {
    event.preventDefault();
    if (!canCreate || writing.current || !data) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = capitalizeTitle(String(fields.get("title") ?? "").trim());
    if (!title) return;
    const date = view === "today" ? data.today : null;
    const effortLevel = Number(fields.get("effort")) || undefined;
    const previous = pendingQuickTask.current;
    const task = previous?.title === title && previous.date === date && previous.effortLevel === effortLevel &&
      previous.projectId === quickProjectId && previous.milestoneId === milestoneId
      ? previous : { id: crypto.randomUUID(), title, date, effortLevel, projectId: quickProjectId, milestoneId };
    pendingQuickTask.current = task;

    if (await mutate({
      action: "create", task_id: task.id, task_title: title, task_date: date, task_effort_level: effortLevel,
      task_project_id: quickProjectId, task_project_milestone_id: milestoneId, task_priority: quickProjectId ? undefined : 4,
    })) {
      pendingQuickTask.current = null;
      form.reset();
    }
  }

  function quickTaskForm(milestone?: ProjectMilestone) {
    return <form key={milestone?.id ?? quickProjectId ?? view} className={milestone ? "quick-add milestone-quick-add" : "quick-add"}
      onSubmit={(event) => void addTask(event, milestone?.id)}>
      <input ref={milestone ? undefined : quickTaskInput} name="title"
        aria-label={milestone ? `Título da nova tarefa em ${milestone.title}` : "Título da nova tarefa"}
        aria-keyshortcuts={milestone ? undefined : "Alt+Enter"}
        placeholder={milestone ? "Adicionar tarefa ao marco" : "O que você precisa fazer?"}
        autoComplete="off" enterKeyHint="send"
        maxLength={160} pattern={".*\\S.*"} required readOnly={busy} />
      <TaskEffortSelect disabled={busy} />
      <button className="secondary" disabled={busy}><Icon name="plus" /> Adicionar{milestone && " tarefa"}</button>
    </form>;
  }

  async function createProjectMilestone(id: string, title: string) {
    if (!quickProjectId) return;
    if (await write(() => supabase!.rpc("ritmo_project_milestone", {
      action: "create", project_id: quickProjectId, milestone_id: id, milestone_title: title,
    }), "Marco criado.")) setPanel(null);
  }

  useEffect(() => {
    if (!canCreate) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.key !== "Enter" ||
        !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || document.querySelector("dialog[open]")) return;

      event.preventDefault();
      if (quickAdd) quickTaskInput.current?.focus();
      else openEditor({ mode: "new" });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canCreate, openEditor, quickAdd]);

  function navigate(next: View) {
    closeNavigation();
    setView(next);
    setAgendaDate(null);
    setProjectId(null);
    setProjectCelebrations([]);
    setError("");
    if (milestones || modulePage) router.push("/");
  }
  function closeNavigation() {
    if (!mobileNavigation) return;
    setMobileNavigation(false);
    main.current?.focus({ preventScroll: true });
  }
  function openProject(id: string) { navigate("projects"); setProjectId(id); }
  function openNewProject(categoryId?: string) {
    setError("");
    setDefaultProjectCategoryId(categoryId);
    setPanel("project");
  }
  function closeModal() { setError(""); setEditor(null); setTaskToMove(null); setCancel(null); setPanel(null); setDeleteCategory(null); setDeleteCompletedTask(null); }
  function confirmCompletedTaskDeletion(task: Pick<Task, "id" | "title">) {
    setError("");
    setDeleteCompletedTask(task);
  }
  function closeCancel() { setError(""); setCancel(null); }
  async function signOut() {
    const response = await supabase!.auth.signOut({ scope: "local" });
    if (response.error) {
      setError("Não foi possível sair. Tente novamente.");
      return;
    }
    try {
      window.sessionStorage.removeItem(periodCacheKey);
    } catch {
      // Browser storage may be unavailable during sign-out.
    }
  }

  const today = data?.today ?? "";
  const tomorrow = today && today < lastDate ? shiftDate(today, 1) : "";
  const categories = data?.categories ?? [];
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  const inbox = data?.tasks.filter((task) => task.scheduled_on === null && !task.project_id) ?? [];
  const ordered = (data?.tasks ?? []).filter((task) =>
    task.scheduled_on !== null && (!task.project_id || !projectsById.get(task.project_id)?.archived_at),
  ).sort(
    (a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!) || (a.priority ?? 4) - (b.priority ?? 4) ||
      (a.scheduled_time ?? "99").localeCompare(b.scheduled_time ?? "99"),
  );
  const late = ordered.filter((task) => task.scheduled_on! < today);
  const todayTasks = ordered.filter((task) => task.scheduled_on === today);
  const tomorrowTasks = ordered.filter((task) => task.scheduled_on === tomorrow);
  const scores = data?.scores ?? [];
  const total = points.format(scores.reduce((sum, score) => sum + score.half_points, 0) / 2);
  const completedScores = scores.filter((score) => score.kind === "completed");
  const completedByTask = new Map(completedScores.map((score) => [score.task_id, score.half_points]));
  const completedOnPlan = completedScores.filter((score) => !score.early).length;
  const estimatedMinutes = todayTasks.reduce((sum, task) => sum + (effortMinutes[(task.effort_level ?? 0) - 1] ?? 0), 0);
  const nextTask = todayTasks[0];
  const focusedTask = todayTasks.find((task) => task.id === focusTaskId);
  const period = milestones ? "year" : view === "week" || view === "month" || view === "year" ? view : null;
  const date = milestones ? milestoneDate : agendaDate;
  const setPeriodDate = milestones ? setMilestoneDate : setAgendaDate;
  const range = period && today ? agendaRange(period, date ?? today) : null;
  const periodLabel = range && (
    period === "week" ? `${shortDate.format(asDate(range.start))} a ${shortDate.format(asDate(range.end))}` :
    period === "month" ? monthYear.format(asDate(range.start)) : range.start.slice(0, 4)
  );
  const defaultDate = panel === "date" ? selectedDate : editor?.mode === "new" && view !== "inbox"
    ? (range && range.start > today ? range.start : today) : "";

  async function completeTask(task: Task) {
    if (await mutate({ action: "complete", task_id: task.id, expected_version: task.version })) {
      setFocusTaskId(null);
      setReadingTask({ id: task.id, title: task.title, completed: true });
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) main.current?.focus({ preventScroll: true });
      });
    }
  }

  function openFocus(task: Task) {
    setError("");
    setFocusTaskId(task.id);
  }

  function taskDetails(task: Task, showDate = false) {
    const project = task.project_id ? projectsById.get(task.project_id) : undefined;
    const category = categoryNames.get(project?.category_id ?? task.category_id ?? "");
    const earned = completedByTask.get(task.id);
    return <div className="task-details">
      {task.scheduled_time && <span><Icon name="clock" /> <time>{task.scheduled_time.slice(0, 5)}</time></span>}
      {showDate && task.scheduled_on && <time dateTime={task.scheduled_on}>{shortDate.format(asDate(task.scheduled_on))}</time>}
      {category && <span>{category}</span>}
      {task.priority !== null && <span className={`priority priority-${task.priority}`} aria-label={`Prioridade ${task.priority}`}>P{task.priority}</span>}
      {task.effort_level != null && <span>{effortLabels[task.effort_level - 1]}</span>}
      {earned !== undefined && <span className="earned-points">+{points.format(earned / 2)} {earned === 2 ? "ponto" : "pontos"}</span>}
      {task.priority === 0 && <span>Reagendada</span>}
      {project && !selectedProject && <span>{project.title}</span>}
      {task.status !== "open" && <span>{task.status === "completed" ? "Concluída" : "Cancelada"}</span>}
    </div>;
  }

  function tasks(items: Task[]) {
    return <ul className="tasks">{items.map((task) => {
      const date = task.scheduled_on;
      const overdue = date !== null && date < today;
      const open = task.status === "open";
      const action = overdue ? "Reagendar" : date === null ? "Refinar" : "Editar";
      const project = task.project_id ? projectsById.get(task.project_id) : undefined;
      const canChange = !project?.archived_at;
      const canComplete = canChange && open && (date === today || date === tomorrow);
      return (
        <li key={task.id} className="task task-item" data-task-status={task.status}>
          {canComplete ? <button className="check" type="button" disabled={busy} aria-label={"Concluir " + task.title}
            onClick={() => void completeTask(task)}><span><Icon name="check" /></span></button>
            : !open && <span className="task-status-icon"><Icon name={task.status === "completed" ? "check" : "close"} /></span>}
          <div className="task-main">
            <span className="task-title">{task.title}</span>
            {taskDetails(task, overdue || Boolean(selectedProject))}
          </div>
          {canChange && task.status !== "canceled" && <ActionMenu label={`Ações de ${task.title}`} disabled={busy}>
            {open ? <>
              <button type="button" disabled={busy} onClick={() => openEditor({ mode: overdue ? "reschedule" : "edit", task })}>{action}</button>
              <button type="button" disabled={busy} onClick={() => setReadingTask({ id: task.id, title: task.title, completed: false })}>Vincular livro</button>
              {view === "today" && date === today && <button type="button" disabled={busy} onClick={() => openFocus(task)}>Entrar no foco</button>}
              {!task.project_id && categories.length > 0 && <button type="button" disabled={busy}
                onClick={() => openEditor({ mode: "categorize", task })}>Alterar categoria</button>}
              {quickProjectId && task.project_id === quickProjectId && openProjectMilestones.length > 0 &&
                <button type="button" disabled={busy} onClick={() => { setError(""); setTaskToMove(task); }}>Mover para</button>}
              <button type="button" className="danger" disabled={busy} onClick={() => { setError(""); setCancel(task); }}>Cancelar tarefa</button>
            </> : <button type="button" className="danger" disabled={busy} onClick={() => confirmCompletedTaskDeletion(task)}>Excluir tarefa concluída</button>}
          </ActionMenu>}
        </li>
      );
    })}</ul>;
  }

  function section(title: string, items: Task[], empty?: string) {
    return <section key={title} className="section" aria-label={title}>
      <div className="section-heading"><h2>{title}</h2><span className="count">{items.length}</span></div>
      {items.length ? tasks(items) : empty && <p className="empty">{empty}</p>}
    </section>;
  }

  function taskDisclosure(title: string, items: Task[], empty?: string, late = false) {
    return <details className={`task-disclosure${late ? " section-late" : ""}`}>
      <summary><h2>{title}</h2><span className="count">{items.length}</span><Icon name="chevron" /></summary>
      {items.length ? tasks(items) : empty && <p className="empty">{empty}</p>}
    </details>;
  }

  function navButton(name: View) {
    return <button key={name} title={views[name].label}
      aria-current={!modulePage && view === name ? "page" : undefined} disabled={busy} onClick={() => navigate(name)}>
      <Icon name={views[name].icon} /><span className="nav-label">{views[name].label}</span>
      {name === "inbox" && inbox.length > 0 && <span className="nav-count">{inbox.length}</span>}
    </button>;
  }

  return (
    <div className="workspace" data-sidebar-collapsed={sidebarCollapsed} data-mobile-nav={mobileNavigation}>
      <a className="skip-link" href="#main-content">Ir para o conteúdo</a>
      <aside className="sidebar" onKeyDown={(event) => {
        if (event.key !== "Escape" || !mobileNavigation) return;
        setMobileNavigation(false);
        mobileMenu.current?.focus();
      }}>
        <div className="sidebar-heading">
          <Brand />
          <button className="icon-button sidebar-toggle" type="button" aria-label={sidebarCollapsed ? "Expandir barra lateral" : "Recolher barra lateral"}
            title={sidebarCollapsed ? "Expandir barra lateral" : "Recolher barra lateral"} aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>
            <Icon name="sidebar" />
          </button>
          <button ref={mobileMenu} className="icon-button mobile-toggle" type="button" aria-label="Menu principal" aria-expanded={mobileNavigation}
            aria-controls="workspace-navigation" onClick={() => setMobileNavigation(!mobileNavigation)}>
            <Icon name={mobileNavigation ? "close" : "menu"} />
          </button>
        </div>
        <nav id="workspace-navigation" aria-label="Principal">
          {mainViews.map(navButton)}
          <Link href={trainingPath} title="Treinos" aria-current={training ? "page" : undefined} aria-disabled={busy || undefined}
            onNavigate={(event) => { if (busy) event.preventDefault(); else { closeNavigation(); setProjectCelebrations([]); } }}>
            <Icon name="training" /><span className="nav-label">Treinos</span>
          </Link>
          <Link href={libraryPath} title="Biblioteca" aria-current={library ? "page" : undefined} aria-disabled={busy || undefined}
            onNavigate={(event) => { if (busy) event.preventDefault(); else { closeNavigation(); setProjectCelebrations([]); } }}>
            <Icon name="book" /><span className="nav-label">Biblioteca</span>
          </Link>
          <Link href={milestonesPath} title="Marcos e feitos" aria-current={milestones ? "page" : undefined} aria-disabled={busy || undefined}
            onNavigate={(event) => { if (busy) event.preventDefault(); else { closeNavigation(); setProjectCelebrations([]); } }}>
            <Icon name="flag" /><span className="nav-label">Marcos e feitos</span>
          </Link>
          {navButton("categories")}
          <details className="nav-reports" open={!modulePage && !milestones && reportViews.some((name) => name === view) ? true : undefined}>
            <summary title="Períodos e relatórios" onClick={(event) => {
              if (!sidebarCollapsed || !window.matchMedia("(min-width: 721px)").matches) return;
              event.preventDefault();
              setSidebarCollapsed(false);
              event.currentTarget.closest("details")!.open = true;
            }}>
              <Icon name="chart" /><span className="nav-label">Planejamento</span><Icon name="chevron" />
            </summary>
            <div className="nav-submenu">{reportViews.map(navButton)}</div>
          </details>
        </nav>
        <div className="account"><span title={email}>{email}</span>
          <button className="text-button" type="button" aria-label="Sair da conta" title="Sair da conta" onClick={() => void signOut()}>
            <Icon name="logout" /><span className="nav-label">Sair</span>
          </button>
        </div>
      </aside>
      <div className="workspace-body">
        <header className="workspace-bar">
          <div className="workspace-location"><span>Meu espaço</span><span aria-hidden="true">/</span><strong>{pageLabel}</strong></div>
          <AppearanceControls />
        </header>
      {modulePage ? <main ref={main} id="main-content" tabIndex={-1} className="dashboard dashboard-wide">
        {error && <p className="error" role="alert">{error}</p>}
        {children}
      </main> : <main ref={main} id="main-content" tabIndex={-1}
        className={view === "today" || view === "projects" && !selectedProject ? "dashboard dashboard-wide" : "dashboard"}>
        <header className="page-heading">
          <div>
            <h1 aria-live={annual ? "polite" : undefined}>{view === "milestones" ? "Marcos e feitos" :
              selectedProject?.title ?? (annual && periodLabel ? periodLabel : views[view].label)}</h1>
            {view === "today" && today && <p className="date-caption">{longDate.format(asDate(today))}</p>}
            {period && period !== "year" && <p className="date-caption" role="status">{periodLabel}</p>}
            {selectedProject && <p className="date-caption">
              {projectArchived && "Engavetado · "}
              {projectStatuses[selectedProject.status]} · {categoryNames.get(selectedProject.category_id)}
              {selectedProject.expected_on && <> · Previsão <time dateTime={selectedProject.expected_on}>{shortDate.format(asDate(selectedProject.expected_on))}</time></>}
            </p>}
          </div>
          {data && taskView && !annual && <div className="page-actions">
            <button className="secondary" disabled={busy} onClick={() => { setError(""); setPanel("import"); }}><Icon name="upload" /> Importar JSON</button>
            <button className="primary" disabled={busy} aria-keyshortcuts="Alt+Enter" title="Alt + Enter" onClick={() => {
              if (quickAdd) quickTaskInput.current?.focus();
              else openEditor({ mode: "new" });
            }}><Icon name="plus" /> Nova tarefa</button>
          </div>}
          {data && view === "categories" && <button className="primary" disabled={busy} onClick={() => { setError(""); setPanel("category"); }}>Nova categoria</button>}
          {data && view === "projects" && <div className="page-actions">
            {selectedProject
              ? <>
                <button className="secondary" disabled={busy} onClick={() => navigate("projects")}>Voltar para projetos</button>
                {(quickProjectId || projectArchived) && <button className="secondary" disabled={busy} onClick={() => void write(
                  () => supabase!.rpc("ritmo_archive_project", { project_id: selectedProject.id, archive: !projectArchived }),
                  projectArchived ? "Projeto desengavetado." : "Projeto engavetado.",
                )}>{projectArchived ? "Desengavetar" : "Engavetar"}</button>}
                {quickProjectId && <button className="secondary danger" disabled={busy}
                  onClick={() => { setError(""); setPanel("cancel-project"); }}>Cancelar projeto</button>}
                {!projectArchived && <button className="secondary danger" disabled={busy}
                  onClick={() => { setError(""); setPanel("delete-project"); }}>Excluir projeto</button>}
              </>
              : categories.length > 0
              ? <button className="primary" disabled={busy} onClick={() => openNewProject()}>Novo projeto</button>
              : <button className="primary" disabled={busy} onClick={() => navigate("categories")}>Cadastrar categoria</button>}
          </div>}
        </header>
        {loadError && <div className="load-error" role="alert">
          {milestones ? "Não foi possível carregar os dados da página." : "Não foi possível atualizar as tarefas."}{" "}
          <button className="text-button" onClick={() => void refresh()}>Tentar novamente</button>
        </div>}
        {error && !editor && !taskToMove && !cancel && !deleteCompletedTask && !deleteCategory && !confirmingProject && panel !== "import" && !catalogPanel && !focusTaskId &&
          <p className="error" role="alert">{error}</p>}
        <p className={notice?.visible ? "notice" : "sr-only"} role="status">{notice?.text}</p>
        {!data && !loadError && <Loading>{milestones ? "Carregando marcos e feitos…" : "Carregando suas tarefas…"}</Loading>}
        {data && quickAdd && !selectedProject && view !== "today" && quickTaskForm()}
        {data && view === "inbox" && section("Sem data", inbox, "Sua Entrada está vazia.")}
        {data && view === "today" && <div className="day-layout">
          <section className="next-task" aria-labelledby="next-task-heading">
            <div className="next-task-heading"><span className="next-task-symbol"><Icon name="target" /></span><h2 id="next-task-heading">Próxima tarefa</h2></div>
            {nextTask ? <>
              <p className="next-task-title">{nextTask.title}</p>
              {taskDetails(nextTask)}
              <button className="secondary" disabled={busy} onClick={() => openFocus(nextTask)}>Entrar no foco <Icon name="arrow" /></button>
            </> : <p className="next-task-title">Nenhuma tarefa pendente para hoje</p>}
          </section>
          <section className="day-overview" aria-labelledby="day-overview-heading">
            <div className="section-heading overview-heading"><h2 id="day-overview-heading">Visão do dia</h2>
              <button className="text-button" onClick={() => setPanel("score")}>Ver resumo <Icon name="arrow" /></button>
            </div>
            <dl className="day-metrics">
              <div><dt>Pontos</dt><dd>{total}</dd></div>
              <div><dt>Concluídas</dt><dd>{completedScores.length}</dd></div>
              <div><dt title="Soma das tarefas de hoje com estimativa">Esforço restante</dt>
                <dd>{estimatedMinutes ? formatEffort(estimatedMinutes) : todayTasks.length ? "—" : "0 min"}</dd></div>
            </dl>
            <div className="day-progress">
              <span>{completedOnPlan} de {completedOnPlan + todayTasks.length} no plano de hoje</span>
              <ProgressBar value={completedOnPlan} total={completedOnPlan + todayTasks.length} label="Tarefas concluídas no plano de hoje" />
            </div>
          </section>
          <div className="day-queue">
            {section("Tarefas de hoje", todayTasks, "As tarefas agendadas para hoje aparecem aqui.")}
            {quickTaskForm()}
            {late.length > 0 && taskDisclosure("Atrasadas", late, undefined, true)}
            {taskDisclosure("Amanhã", tomorrowTasks, "Nenhuma tarefa agendada para amanhã.")}
            {inbox.length > 0 && taskDisclosure("Entrada", inbox)}
          </div>
          <div className="day-support">
            <AgendaTrainings key={today} day={today} />
            <Habits client={supabase!} calendar={data} onOpenDashboard={() => navigate("habits")} />
            <button className="secondary" onClick={() => { setSelectedDate(tomorrow || today); setPanel("date"); }}><Icon name="calendar" /> Consultar data</button>
          </div>
        </div>}
        {data && view === "habits" && <Habits client={supabase!} calendar={data} dashboard />}
        {data && view === "categories" && (categories.length > 0 ? <ul className="tasks">
          {categories.map((category) => <li key={category.id} className="task">
            <div className="task-main">{category.name}{category.in_use && <div className="task-details">Em uso</div>}</div>
            {!category.in_use && <button className="text-button danger" disabled={busy} aria-label={"Excluir " + category.name}
              onClick={() => { setError(""); setDeleteCategory(category); }}>Excluir</button>}
          </li>)}
        </ul> : <p className="empty">Nenhuma categoria cadastrada.</p>)}
        {data && view === "projects" && !selectedProject &&
          <ProjectGrid categories={categories} projects={projects} busy={busy} openProject={openProject} newProject={openNewProject} />}
        {data && selectedProject && <>
          {projectDetailLoaded && <ProjectProgress key={selectedProject.id} tasks={[...projectTasks, ...data.project_history]}
            milestones={projectMilestones} finished={selectedProject.status === "completed"}
            celebrations={projectCelebrations.filter(({ projectId }) => projectId === selectedProject.id).map(({ taskId }) => taskId)}
            onCelebrationEnd={(taskId) => setProjectCelebrations((events) => events.filter((event) => event.taskId !== taskId))} />}
          {(quickProjectId || projectArchived) && <section className="section" aria-labelledby="project-tasks-heading">
            <div className="section-heading"><h2 id="project-tasks-heading">Lista geral de tarefas</h2></div>
            {quickProjectId && quickTaskForm()}
            {projectTasks.some((task) => !task.project_milestone_id)
              ? tasks(projectTasks.filter((task) => !task.project_milestone_id))
              : <p className="empty">Nenhuma tarefa pendente.</p>}
          </section>}
          {projectDetailLoaded ? <>
            {(quickProjectId || projectMilestones.length > 0) && <section className="section" aria-labelledby="project-milestones-heading">
              <div className="section-heading milestones-heading">
                <h2 id="project-milestones-heading">Marcos</h2>
                {quickProjectId && <button className="secondary" disabled={busy}
                  onClick={() => { setError(""); setPanel("milestone"); }}>Novo marco</button>}
              </div>
              {!projectMilestones.length && <p className="empty">Nenhum marco cadastrado.</p>}
              {projectMilestones.map((milestone) => {
                const pending = projectTasks.filter((task) => task.project_milestone_id === milestone.id);
                const history = data.project_history.filter((task) => task.project_milestone_id === milestone.id);
                const editable = Boolean(quickProjectId && !milestone.closed_on);
                return <article className="project-milestone" key={milestone.id} aria-labelledby={`milestone-${milestone.id}`}>
                  <header className="section-heading milestones-heading">
                    <div>
                      <h3 id={`milestone-${milestone.id}`}>{milestone.title}</h3>
                      {milestone.closed_on ? <p className="task-details">Fechado em <time dateTime={milestone.closed_on}>{shortDate.format(asDate(milestone.closed_on))}</time></p>
                        : <p className="task-details">{pending.length === 1 ? "1 tarefa pendente" : `${pending.length} tarefas pendentes`}</p>}
                    </div>
                    {editable && <button type="button" className="secondary" disabled={busy || pending.length > 0}
                      aria-label={`Fechar marco ${milestone.title}`} onClick={() => void write(() => supabase!.rpc("ritmo_project_milestone", {
                        action: "close", project_id: selectedProject.id, milestone_id: milestone.id,
                      }), "Marco fechado.")}>Fechar marco</button>}
                  </header>
                  {editable && quickTaskForm(milestone)}
                  {pending.length > 0 && tasks(pending)}
                  {history.length > 0 && <details className="project-milestone-history" open={Boolean(milestone.closed_on)}>
                    <summary>Histórico de tarefas</summary>
                    {tasks(history)}
                  </details>}
                </article>;
              })}
            </section>}
            {section("Histórico", data.project_history.filter((task) => !task.project_milestone_id), "Nenhuma tarefa concluída ou cancelada na lista geral.")}
          </>
            : !loadError && <p className="date-caption" role="status">Carregando histórico…</p>}
        </>}
        {data && view === "reports" && <CategoryReport snapshot={data} openProject={openProject} confirmDelete={confirmCompletedTaskDeletion} busy={busy} />}
        {data && range && period && <>
          <div className="page-actions" role="group" aria-label={milestones ? "Navegar entre anos" : "Navegar entre períodos"}>
            <button className="secondary" aria-label={milestones ? "Ano anterior" : "Período anterior"} disabled={range.start === firstDate} onClick={() => setPeriodDate(shiftDate(range.start, -1))}>← Anterior</button>
            <button ref={currentPeriodButton} className="secondary" onClick={() => setPeriodDate(null)}>{period === "year" ? "Ano atual" : "Período atual"}</button>
            {range.end < today && <button className="secondary" aria-label={milestones ? "Próximo ano" : "Próximo período"} onClick={() => {
              const nextDate = shiftDate(range.end, 1);
              if (nextDate === agendaRange(period, today).start) {
                currentPeriodButton.current?.focus();
                setPeriodDate(null);
              } else {
                setPeriodDate(nextDate);
              }
            }}>Próximo →</button>}
          </div>
          {milestones ? <MilestonePeriod.Provider value={{ ...range, today }}>{children}</MilestonePeriod.Provider> :
          <PeriodSummary key={range.start + range.end} period={period} start={range.start} end={range.end}
            snapshot={data} cache={periodCache} storageKey={periodCacheKey} />}
        </>}
      </main>}
      </div>
      {readingTask && <TaskReading task={readingTask} close={closeReading} />}
      {focusTaskId && <Modal title="Modo foco" busy={busy} close={() => { setError(""); setFocusTaskId(null); }}>
        {focusedTask ? <div className="focus-task">
          <p className="next-task-title">{focusedTask.title}</p>
          {taskDetails(focusedTask)}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" disabled={busy} onClick={() => void completeTask(focusedTask)}><Icon name="check" /> Concluir tarefa</button>
        </div> : <p className="empty">Esta tarefa já foi concluída ou deixou o plano de hoje.</p>}
      </Modal>}
      {editor && <TaskEditor editor={editor} categories={categories} today={today} tomorrow={tomorrow} defaultDate={defaultDate}
        busy={busy} error={error} close={() => { setEditor(null); setError(""); }} save={mutate} />}
      {catalogPanel && <CatalogEditor kind={catalogPanel} categories={categories} defaultCategoryId={defaultProjectCategoryId} busy={busy} error={error}
        close={closeModal} save={(id, name, category, expected) => catalogPanel === "milestone"
          ? void createProjectMilestone(id, name) : void saveCatalog(catalogPanel, id, name, category, expected)} />}
      {taskToMove && <Modal title="Mover tarefa" close={closeModal} busy={busy}>
        <form onSubmit={(event) => {
          event.preventDefault();
          const destination = String(new FormData(event.currentTarget).get("destination"));
          void mutate({ action: "move", task_id: taskToMove.id, expected_version: taskToMove.version,
            task_project_milestone_id: destination === "general" ? null : destination });
        }}>
          <p>{taskToMove.title}</p>
          <label>Lista de destino<select name="destination" defaultValue="" required>
            <option value="" disabled>Escolha uma lista</option>
            {taskToMove.project_milestone_id && <option value="general">Lista geral de tarefas</option>}
            {openProjectMilestones.filter((milestone) => milestone.id !== taskToMove.project_milestone_id)
              .map((milestone) => <option value={milestone.id} key={milestone.id}>{milestone.title}</option>)}
          </select></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="secondary" disabled={busy} onClick={closeModal}>Voltar</button>
            <button className="primary" disabled={busy}>Mover tarefa</button>
          </div>
        </form>
      </Modal>}
      {deleteCategory && <Modal title="Excluir categoria?" close={closeModal} busy={busy}>
        <p>Confirme a exclusão de “{deleteCategory.name}”.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary" disabled={busy} onClick={closeModal}>Voltar</button>
          <button className="danger-button" disabled={busy} onClick={async () => {
            if (await write(() => supabase!.rpc("ritmo_category", { action: "delete", category_id: deleteCategory.id }), "Categoria excluída.")) {
              setDeleteCategory(null);
            }
          }}>Excluir categoria</button>
        </div>
      </Modal>}
      {deleteCompletedTask && <Modal title="Excluir tarefa concluída?" close={closeModal} busy={busy}>
        <p>A tarefa “{deleteCompletedTask.title}” e os pontos vinculados a ela serão excluídos permanentemente.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary" onClick={closeModal} disabled={busy}>Voltar</button>
          <button className="danger-button" disabled={busy} onClick={async () => {
            if (await write(() => supabase!.rpc("ritmo_delete_completed_task", { task_id: deleteCompletedTask.id }), "Tarefa excluída.")) {
              clearPeriodCache();
              closeModal();
            }
          }}>Excluir tarefa</button>
        </div>
      </Modal>}
      {cancel && <Modal title="Cancelar tarefa?" close={closeCancel} busy={busy}>
        <p>“{cancel.title}” será removida da lista de tarefas.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions"><button className="secondary" onClick={closeCancel} disabled={busy}>Voltar</button>
          <button className="danger-button" disabled={busy} ref={(button) => button?.setAttribute("autofocus", "")}
            onClick={() => void mutate({ action: "cancel", task_id: cancel.id, expected_version: cancel.version })}>Cancelar tarefa</button></div>
      </Modal>}
      {confirmingProject && selectedProject && <Modal title={deletingProject ? "Excluir projeto?" : "Cancelar projeto?"} close={closeModal} busy={busy}>
        {deletingProject
          ? <p>O projeto “{selectedProject.title}”, todas as suas tarefas e os pontos vinculados a elas serão excluídos permanentemente.</p>
          : <p>O projeto “{selectedProject.title}” e suas tarefas pendentes serão cancelados. O histórico e os pontos já registrados serão preservados.</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button className="secondary" onClick={closeModal} disabled={busy}>Voltar</button>
          <button className="danger-button" disabled={busy} onClick={async () => {
            const action = deletingProject ? "ritmo_delete_project" : "ritmo_cancel_project";
            if (await write(() => supabase!.rpc(action, { project_id: selectedProject.id }), deletingProject ? "Projeto excluído." : "Projeto cancelado.")) {
              if (deletingProject) {
                clearPeriodCache();
                setProjectId(null);
              }
              setPanel(null);
            }
          }}>{deletingProject ? "Excluir projeto" : "Cancelar projeto"}</button>
        </div>
      </Modal>}
      {panel === "import" && <Modal title="Importar tarefas" close={closeModal} busy={busy}>
        <form onSubmit={importTasks}>
          <p>Escolha um JSON com a lista <code>tasks</code>. Para atividades já feitas, use <code>status: &quot;completed&quot;</code> e a data da conclusão em <code>scheduled_on</code> (AAAA-MM-DD). Tarefas abertas sem data vão para a Entrada.</p>
          <label>Arquivo JSON<input name="tasks" type="file" accept=".json,application/json" required disabled={busy} onChange={() => setError("")} /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button className="secondary" type="button" onClick={closeModal} disabled={busy}>Voltar</button>
            <button className="primary" disabled={busy}>{busy ? "Importando…" : "Importar tarefas"}</button>
          </div>
        </form>
      </Modal>}
      {panel === "score" && <Modal title="Resumo do dia" close={closeModal}>
        <p className="score-total"><strong>{total}</strong> {total === "1" ? "ponto" : "pontos"}</p>
        <p>{scores.filter((score) => score.kind === "completed").length} concluídas · {scores.filter((score) => score.kind === "refined").length} refinadas</p>
        {scores.length ? <ul className="score-list">{scores.map((score) => <li key={score.task_id + score.kind}>
          <span>{score.title}<small>{score.kind === "refined" ? "Refinada" : score.early ? "Concluída com antecedência" : "Concluída"}</small></span>
          <strong>+{points.format(score.half_points / 2)}</strong>
        </li>)}</ul> : <p className="empty">As tarefas concluídas e refinadas aparecem aqui.</p>}
      </Modal>}
      {panel === "date" && !editor && <Modal title="Consultar data" close={closeModal}>
        <label>Data<input type="date" min={today} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></label>
        {selectedDate >= today && <>
          {section("Tarefas agendadas", ordered.filter((task) => task.scheduled_on === selectedDate), "Nenhuma tarefa para esta data.")}
          <AgendaTrainings key={selectedDate} day={selectedDate} navigating={closeModal} />
        </>}
      </Modal>}
    </div>
  );
}

export default function Ritmo({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, []);
  if (!ready) return <main className="login"><Loading>Carregando…</Loading></main>;
  if (!session) return <Login />;
  return <Workspace key={session.user.id} userId={session.user.id} email={session.user.email ?? ""}>{children}</Workspace>;
}
