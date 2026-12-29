import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { asDate, firstDate, reportDays, shiftDate } from "../agenda.mjs";
import { Modal } from "./modal";

type Habit = { id: string; title: string; started_on: string };
type Comparison = { done_days: number; done_average: number | null; missed_days: number; missed_average: number | null };
export type HabitSnapshot = {
  habits: Habit[];
  done: { habit_id: string; day: string }[];
  rating: number | null;
  comparison: Record<string, Comparison>;
};

const longDate = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const average = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const stateLabel = (done: boolean) => done ? "Fiz" : "Não fiz";

function HabitDashboard({ data, done, today, openDay }: {
  data: HabitSnapshot; done: (id: string, day: string) => boolean; today: string; openDay: (day: string) => void;
}) {
  const dates = reportDays(shiftDate(today, -7), today).reverse();
  return <>
    <div className="habit-dashboard-tools">
      <p className="habit-legend">
        <span><span className="habit-square" data-done="true" aria-hidden="true">✓</span> Fiz</span>
        <span><span className="habit-square" data-done="false" aria-hidden="true">–</span> Não fiz</span>
      </p>
      <form className="habit-form" onSubmit={(event) => {
        event.preventDefault();
        openDay(String(new FormData(event.currentTarget).get("day")));
      }}>
        <label>Outra data<input key={today} name="day" type="date" defaultValue={today} min={firstDate} max={today} required /></label>
        <button className="secondary">Abrir dia</button>
      </form>
    </div>
    {data.habits.length > 0 && <>
      <div className="habit-table-wrap" tabIndex={0} role="region" aria-label="Histórico dos últimos oito dias">
        <table className="habit-table">
          <thead>
            <tr><th scope="col">Hábito</th>{dates.map((date) => (
              <th scope="col" key={date}>
                <time dateTime={date} title={longDate.format(asDate(date))}>
                  {date === today ? "Hoje" : shortDate.format(asDate(date))}
                </time>
              </th>
            ))}</tr>
          </thead>
          <tbody>{data.habits.map((habit) => (
            <tr key={habit.id}>
              <th scope="row">{habit.title}</th>
              {dates.map((date) => {
                const checked = done(habit.id, date);
                return <td key={date}>{date >= habit.started_on && (
                  <button className="habit-square" data-done={checked} onClick={() => openDay(date)}
                    aria-label={`${habit.title}, ${longDate.format(asDate(date))}: ${stateLabel(checked)}`}>
                    {checked ? "✓" : "–"}
                  </button>
                )}</td>;
              })}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <section className="section" aria-label="Comparação das notas">
        <div className="section-heading"><h2>Comparação das notas</h2></div>
        <table className="habit-table">
          <thead><tr><th scope="col">Hábito</th><th scope="col">Fiz</th><th scope="col">Não fiz</th></tr></thead>
          <tbody>{data.habits.map((habit) => {
            const stats = data.comparison[habit.id];
            return <tr key={habit.id}>
              <th scope="row">{habit.title}</th>
              {([[stats.done_average, stats.done_days], [stats.missed_average, stats.missed_days]] as const).map(([value, days], index) => (
                <td key={index}>{value === null ? "—" : average.format(value)}
                  <small>{days} {days === 1 ? "dia avaliado" : "dias avaliados"}</small>
                </td>
              ))}
            </tr>;
          })}</tbody>
        </table>
      </section>
    </>}
  </>;
}

export function Habits({ client, calendar, dashboard = false, onOpenDashboard }: {
  client: SupabaseClient; calendar: { today: string }; dashboard?: boolean; onOpenDashboard?: () => void;
}) {
  const { today } = calendar;
  const [editingDay, setEditingDay] = useState<string | null>(null);
  const day = editingDay ?? today;
  const [loaded, setLoaded] = useState<{ today: string; day: string; data: HabitSnapshot } | null>(null);
  const [failedDay, setFailedDay] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const pendingHabit = useRef<{ id: string; title: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    client.rpc("ritmo_habit_snapshot", {
      reference_day: today, selected_day: day, include_history: dashboard,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setFailedDay(day);
      else {
        setFailedDay(null);
        setLoaded({ today, day, data: data as HabitSnapshot });
      }
    });
    return () => controller.abort();
  }, [client, calendar, today, day, dashboard, attempt]);

  function reload() {
    setFailedDay(null);
    setAttempt((value) => value + 1);
  }

  async function write(operation: () => PromiseLike<{ error: { code: string; message: string } | null }>, message: string) {
    if (writing.current) return false;
    writing.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await operation();
      if (result.error) {
        setError(result.error.code === "P0001" ? result.error.message : "Não foi possível salvar. Tente novamente.");
        return false;
      }
      setNotice(message);
      return true;
    } catch {
      setError("Não foi possível confirmar a alteração. Confira o registro e tente novamente.");
      return false;
    } finally {
      reload();
      writing.current = false;
      setBusy(false);
    }
  }

  async function createHabit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = title.trim();
    if (!name) {
      setError("Informe o nome do hábito.");
      return;
    }
    const habit = pendingHabit.current?.title === name ? pendingHabit.current : { id: crypto.randomUUID(), title: name };
    pendingHabit.current = habit;
    const saved = await write(() => client.from("habits").upsert(habit, { ignoreDuplicates: true }), "Hábito cadastrado.");
    if (saved) {
      pendingHabit.current = null;
      setTitle("");
    }
  }

  function openDay(date: string | null) {
    setError("");
    setNotice("");
    setEditingDay(date);
  }

  const data = loaded?.today === today ? loaded.data : null;
  const dayData = loaded?.day === day ? data : null;
  const habitsForDay = dayData?.habits.filter((habit) => habit.started_on <= day) ?? [];
  const completions = new Set(data?.done.map((entry) => `${entry.habit_id}:${entry.day}`));
  const done = (id: string, date: string) => completions.has(`${id}:${date}`);
  const loadMessage = failedDay === day
    ? <p className="load-error" role="alert">
        Não foi possível carregar os hábitos. <button className="text-button" onClick={reload}>Tentar novamente</button>
      </p>
    : <p role="status">Carregando hábitos…</p>;
  const feedback = <>
    {error && <p className="error" role="alert">{error}</p>}
    <p className="sr-only" role="status">{notice}</p>
  </>;
  const dayFields = dayData && <div className="habit-day-fields" aria-busy={busy}>
    {habitsForDay.length > 0 && (
      <ul className="tasks habit-checklist">{habitsForDay.map((habit) => (
        <li key={habit.id}>
          <label>
            <input type="checkbox" checked={done(habit.id, day)} aria-disabled={busy} onChange={(event) => {
              const checked = event.currentTarget.checked;
              void write(() => client.rpc("ritmo_set_habit_done", {
                selected_habit: habit.id, selected_day: day, done: checked, today_only: !dashboard,
              }), checked ? "Hábito assinalado." : "Hábito desmarcado.");
            }} />
            <span>{habit.title}</span>
          </label>
        </li>
      ))}</ul>
    )}
    <label className="habit-rating">Nota do dia (opcional)
      <select value={dayData.rating ?? ""} aria-disabled={busy} onChange={(event) => {
        const rating = Number(event.currentTarget.value) || null;
        void write(() => client.rpc("ritmo_set_day_rating", {
          selected_day: day, day_rating: rating, today_only: !dashboard,
        }), rating === null ? "Nota removida." : "Nota salva.");
      }}>
        <option value="">Sem nota</option>
        {[1, 2, 3, 4, 5].map((rating) => <option key={rating} value={rating}>{rating}</option>)}
      </select>
    </label>
  </div>;

  if (!dashboard) return <section className="section" aria-label="Básico que funciona">
    <div className="section-heading habit-heading">
      <h2>Básico que funciona</h2>
      <button className="text-button" onClick={onOpenDashboard}>{data?.habits.length ? "Ver histórico" : "Gerenciar hábitos"}</button>
    </div>
    {feedback}
    {failedDay === day && dayData && loadMessage}
    {dayFields ?? loadMessage}
  </section>;

  return <>
    <form className="habit-form" onSubmit={createHabit}>
      <label>Nome do hábito
        <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Ex. Dormir 8 horas"
          disabled={busy} maxLength={160} required />
      </label>
      <button className="primary" disabled={busy}>Adicionar hábito</button>
    </form>
    {!editingDay && feedback}
    {failedDay === day && data && !editingDay && loadMessage}
    {data ? <HabitDashboard data={data} done={done} today={today} openDay={openDay} /> : loadMessage}
    {data?.habits.length === 0 && <p className="empty">Nenhum hábito cadastrado.</p>}
    {editingDay && <Modal title={longDate.format(asDate(editingDay))} close={() => openDay(null)} busy={busy}>
      {feedback}
      {failedDay === day && dayData && loadMessage}
      {dayFields ?? loadMessage}
    </Modal>}
  </>;
}
