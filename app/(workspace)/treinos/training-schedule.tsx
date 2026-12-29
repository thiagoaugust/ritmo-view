import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { asDate } from "../../agenda.mjs";
import { supabase } from "../supabase";
import { modalities, type CalendarSession, type Modality } from "./training-calendar";

export const statuses = {
  planned: "Planejado",
  in_progress: "Em andamento",
  completed: "Concluído",
  partially_completed: "Parcialmente concluído",
  not_done: "Não realizado",
  canceled: "Cancelado",
};

export type Summary = CalendarSession & {
  id: string;
  name: string;
  modality: Modality;
  status: keyof typeof statuses;
  scheduled_on: string;
};

export const summaryColumns = "id,name,modality,status,scheduled_on,scheduled_time,planned_duration_minutes";
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });

export function dateAndTime(date: string, time: string | null) {
  return `${shortDate.format(asDate(date))}${time ? " · " + time.slice(0, 5) : ""}`;
}

export function trainingSchedule(modality: Modality | "" = "") {
  const query = supabase!.from("training_sessions").select(summaryColumns)
    .order("scheduled_on").order("scheduled_time", { nullsFirst: false }).order("id");
  return modality ? query.eq("modality", modality) : query;
}

export async function readTrainingSchedule(start: string, end: string, signal: AbortSignal, modality?: Modality | "") {
  const sessions: Summary[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await trainingSchedule(modality).gte("scheduled_on", start).lte("scheduled_on", end)
      .range(offset, offset + pageSize - 1).abortSignal(signal).overrideTypes<Summary[], { merge: false }>();
    if (error) throw error;
    sessions.push(...data);
    if (data.length < pageSize) return sessions;
  }
}

export function useScheduleRefresh(refresh: () => void) {
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible") refresh();
    }
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(onVisible, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);
}

export function TrainingList({ sessions, open, cycleName, navigating }: {
  sessions: Summary[];
  open?: (id: string, trigger: HTMLButtonElement) => void;
  cycleName?: (id: string) => string | undefined;
  navigating?: () => void;
}) {
  return <ul className="tasks">{sessions.map((session) => {
    const cycle = cycleName?.(session.id);
    const label = `Ver detalhes de ${session.name}`;
    return <li key={session.id} className="task">
      <div className="task-main">
        {session.name}
        <div className="task-details">
          <span>{dateAndTime(session.scheduled_on, session.scheduled_time)}</span>
          <span>{modalities[session.modality]}</span>
          <span>{statuses[session.status]}</span>
          {cycle && <span>{cycle}</span>}
        </div>
      </div>
      {open ? <button className="text-button" aria-label={label} onClick={(event) => open(session.id, event.currentTarget)}>Detalhes</button> :
        <Link className="text-button" aria-label={label} href={`/treinos?session=${session.id}`} onNavigate={navigating}>Detalhes</Link>}
    </li>;
  })}</ul>;
}

export function AgendaTrainings({ day, navigating }: { day: string; navigating?: () => void }) {
  const [revision, setRevision] = useState(0);
  const [sessions, setSessions] = useState<Summary[]>();
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const Heading = navigating ? "h3" : "h2";
  useScheduleRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    void readTrainingSchedule(day, day, controller.signal).then((rows) => {
      if (!controller.signal.aborted) { setSessions(rows); setFailed(false); }
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [day, revision]);

  return <section className="section" aria-label="Treinos agendados">
    <Heading className="section-heading">Treinos agendados</Heading>
    {failed && <div className="load-error" role="alert">Não foi possível consultar os treinos.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </div>}
    {sessions ? (sessions.length ? <TrainingList sessions={sessions} navigating={navigating} /> :
      <p className="empty">Nenhum treino para esta data.</p>) : !failed && <p role="status">Carregando treinos…</p>}
  </section>;
}
