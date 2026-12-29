"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { agendaRange, asDate, firstDate, lastDate, reportDays, shiftDate } from "../../agenda.mjs";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { availabilityFor, calendarConflicts, modalities, type CalendarSession, type Modality } from "./training-calendar";
import { TrainingAssessments } from "./training-assessments";
import { TrainingEvolution } from "./training-evolution";
import { useTrainingWrite } from "./training-fields";
import { TrainingLibrary } from "./training-library";
import { TrainingPlanning, type TrainingPlan } from "./training-planning";
import { TrainingProfile } from "./training-profile";
import { readRunningResults, RunningForm, RunningPrescriptionDetail, RunningResultFields, RunningResultsDetail,
  type RunningPrescription, type RunningResults } from "./training-running";
import { readStrengthSets, strengthPrescriptionColumns, StrengthForm, StrengthPrescriptionDetail, StrengthSetDetail,
  StrengthSetFields, type StrengthPrescription, type StrengthSet } from "./training-strength";

const statuses = {
  planned: "Planejado",
  in_progress: "Em andamento",
  completed: "Concluído",
  partially_completed: "Parcialmente concluído",
  not_done: "Não realizado",
  canceled: "Cancelado",
};
const creationLabels = {
  running: "Nova corrida",
  strength: "Nova musculação",
  running_strength: "Novo fortalecimento",
} satisfies Record<Modality, string>;
type Summary = CalendarSession & {
  id: string;
  name: string;
  modality: Modality;
  status: keyof typeof statuses;
  scheduled_on: string;
};

type Session = Summary & RunningPrescription & {
  planned_pse: number | null;
  objective: string | null;
  notes: string | null;
  instructions: string | null;
  justification: string | null;
  version: number;
  strength_prescription_id: string | null;
};
type Execution = {
  performed_on: string;
  performed_time: string | null;
  duration_minutes: number | null;
  pse: number | null;
  notes: string | null;
  running_results: RunningResults | null;
  running_prescription_version: number | null;
};
type ScheduleEvent = {
  action: string;
  scheduled_on_after: string;
  scheduled_on_before: string | null;
  scheduled_time_before: string | null;
  is_effective_reschedule: boolean;
};
type Detail = {
  session: Session; execution: Execution | null; history: ScheduleEvent[];
  strength: StrengthPrescription | null; sets: StrengthSet[];
};

const summaryColumns = "id,name,modality,status,scheduled_on,scheduled_time,planned_duration_minutes";
const saoPauloDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", dateStyle: "short" });
const saoPauloTime = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", timeStyle: "medium" });
const fullDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "full" });
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 20 });

function dateAndTime(date: string, time: string | null) {
  return `${shortDate.format(asDate(date))}${time ? " · " + time.slice(0, 5) : ""}`;
}

function TrainingList({ sessions, open, plan }: { sessions: Summary[]; open: (id: string, trigger: HTMLButtonElement) => void; plan?: TrainingPlan }) {
  return <ul className="tasks">{sessions.map((session) => {
    const link = plan?.links.find(({ session_id }) => session_id === session.id);
    const cycle = link && plan?.cycles.find(({ id }) => id === link.cycle_id);
    return <li key={session.id} className="task">
      <div className="task-main">
        {session.name}
        <div className="task-details">
          <span>{dateAndTime(session.scheduled_on, session.scheduled_time)}</span>
          <span>{modalities[session.modality]}</span>
          <span>{statuses[session.status]}</span>
          {cycle && <span>{cycle.name}</span>}
        </div>
      </div>
      <button className="text-button" aria-label={`Ver detalhes de ${session.name}`}
        onClick={(event) => open(session.id, event.currentTarget)}>Detalhes</button>
    </li>;
  })}</ul>;
}

export function Training() {
  const [area, setArea] = useState<"overview" | "calendar" | "profile" | "planning" | "library" | "assessments" | "evolution">("overview");
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState<string | null>(null);
  const [modality, setModality] = useState<Modality | "">("");
  const [selected, setSelected] = useState<{ id: string; trigger: HTMLButtonElement } | null>(null);
  const [revision, setRevision] = useState(0);
  const [schedule, setSchedule] = useState<{ key: string; sessions: Summary[]; next: Summary | null }>();
  const [failed, setFailed] = useState<string | null>(null);
  const [plan, setPlan] = useState<TrainingPlan>();
  const [planFailed, setPlanFailed] = useState(false);
  const [creating, setCreating] = useState<{ modality: Modality; trigger: HTMLButtonElement } | null>(null);
  const [creationBusy, setCreationBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const refreshButton = useRef<HTMLButtonElement>(null);
  const today = saoPauloDate.format(new Date());
  const calendar = area === "calendar";
  const scheduleVisible = calendar || area === "overview";
  const planVisible = calendar || area === "planning";
  const range = agendaRange(period, anchor ?? today);
  if (range.start < firstDate) range.start = firstDate;
  const start = calendar ? range.start : today;
  const end = calendar ? range.end : today;
  const queryModality = calendar ? "" : modality;
  const key = `${calendar}-${start}-${end}-${queryModality}`;
  const current = schedule?.key === key ? schedule : undefined;
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const open = (id: string, trigger: HTMLButtonElement) => setSelected({ id, trigger });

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

  useEffect(() => {
    if (!planVisible) return;
    const controller = new AbortController();
    void (async () => {
      const result = await supabase!.rpc("ritmo_training_plan").abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      setPlanFailed(Boolean(result.error));
      if (!result.error) setPlan(result.data as TrainingPlan);
    })();
    return () => controller.abort();
  }, [planVisible, revision]);

  useEffect(() => {
    if (!scheduleVisible) return;
    const controller = new AbortController();
    const query = () => {
      const result = supabase!.from("training_sessions").select(summaryColumns)
        .order("scheduled_on").order("scheduled_time", { nullsFirst: false }).order("id");
      return queryModality ? result.eq("modality", queryModality) : result;
    };

    async function list() {
      const sessions: Summary[] = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await query().gte("scheduled_on", start).lte("scheduled_on", end)
          .range(offset, offset + pageSize - 1).abortSignal(controller.signal).overrideTypes<Summary[], { merge: false }>();
        if (error) throw error;
        sessions.push(...data);
        if (data.length < pageSize) return sessions;
      }
    }

    async function load() {
      const nextQuery = calendar ? null : query().gte("scheduled_on", today)
        .in("status", ["planned", "in_progress"])
        .or(`scheduled_on.gt.${today},scheduled_time.is.null,scheduled_time.gte.${saoPauloTime.format(new Date())}`)
        .limit(1).abortSignal(controller.signal).maybeSingle().overrideTypes<Summary, { merge: false }>();
      try {
        const [sessions, upcoming] = await Promise.all([list(), nextQuery]);
        if (controller.signal.aborted) return;
        if (upcoming?.error) throw upcoming.error;
        setSchedule({ key, sessions, next: upcoming?.data ?? null });
        setFailed(null);
      } catch {
        if (!controller.signal.aborted) setFailed(key);
      }
    }

    void load();
    return () => controller.abort();
  }, [calendar, end, key, queryModality, revision, scheduleVisible, start, today]);

  const periodLabel = period === "week" ? "Semana" : "Mês";
  const visibleSessions = current?.sessions.filter((session) => !modality || session.modality === modality) ?? [];
  function closeCreation() {
    setCreating(null);
    requestAnimationFrame(() => creating?.trigger.focus());
  }
  function savedCreation() {
    setNotice(creating?.modality === "running_strength" ? "Fortalecimento planejado."
      : creating?.modality === "strength" ? "Musculação planejada." : "Corrida planejada.");
    closeCreation();
    refresh();
  }

  return <>
    <header className="page-heading">
      <h1>Treinos</h1>
      <div className="page-actions">
        {Object.entries(creationLabels).map(([modality, label]) => <button className="primary" key={modality}
          onClick={(event) => { setNotice(""); setCreating({ modality: modality as Modality, trigger: event.currentTarget }); }}>{label}</button>)}
        <button className="secondary" ref={refreshButton} onClick={refresh}>Atualizar treinos</button>
      </div>
    </header>
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="training-controls">
      <div className="page-actions" role="group" aria-label="Área de Treinos">
        <button className={area === "overview" ? "primary" : "secondary"} aria-pressed={area === "overview"}
          onClick={() => setArea("overview")}>Visão geral</button>
        <button className={calendar ? "primary" : "secondary"} aria-pressed={calendar}
          onClick={() => setArea("calendar")}>Calendário</button>
        <button className={area === "profile" ? "primary" : "secondary"} aria-pressed={area === "profile"}
          onClick={() => setArea("profile")}>Perfil esportivo</button>
        <button className={area === "planning" ? "primary" : "secondary"} aria-pressed={area === "planning"}
          onClick={() => setArea("planning")}>Planejamento</button>
        <button className={area === "library" ? "primary" : "secondary"} aria-pressed={area === "library"}
          onClick={() => setArea("library")}>Biblioteca</button>
        <button className={area === "assessments" ? "primary" : "secondary"} aria-pressed={area === "assessments"}
          onClick={() => setArea("assessments")}>Avaliações</button>
        <button className={area === "evolution" ? "primary" : "secondary"} aria-pressed={area === "evolution"}
          onClick={() => setArea("evolution")}>Evolução</button>
      </div>
      {(scheduleVisible || area === "evolution") && <label><span id="training-modality">Modalidade</span>
        <select aria-labelledby="training-modality" value={modality} onChange={(event) => setModality(event.target.value as Modality | "")}>
        <option value="">Todas as modalidades</option>
        {Object.entries(modalities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>}
    </div>
    {area === "profile" && <TrainingProfile today={today} revision={revision} refresh={refresh} />}
    {area === "library" && <TrainingLibrary revision={revision} refresh={refresh} />}
    {area === "evolution" && <TrainingEvolution today={today} modality={modality} revision={revision} refresh={refresh} open={open} />}
    {(area === "overview" || area === "assessments") &&
      <TrainingAssessments today={today} showHistory={area === "assessments"} revision={revision} refresh={refresh} />}
    {planVisible && planFailed && <div className="load-error" role="alert">Não foi possível atualizar o planejamento.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </div>}
    {planVisible && !plan && !planFailed && <p className="date-caption" role="status">Carregando planejamento…</p>}
    {plan && <div hidden={area !== "planning"}><TrainingPlanning plan={plan} today={today} refresh={refresh} /></div>}
    {scheduleVisible && failed === key && <div className="load-error" role="alert">Não foi possível atualizar os treinos.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </div>}
    {scheduleVisible && !current && failed !== key && <p className="date-caption" role="status">Carregando treinos…</p>}
    {calendar ? <section className="section" aria-label={period === "week" ? "Calendário semanal" : "Calendário mensal"}>
      <div className="page-actions" role="group" aria-label="Período do calendário">
        <button className={period === "week" ? "primary" : "secondary"} aria-pressed={period === "week"}
          onClick={() => setPeriod("week")}>Semanal</button>
        <button className={period === "month" ? "primary" : "secondary"} aria-pressed={period === "month"}
          onClick={() => setPeriod("month")}>Mensal</button>
      </div>
      <div className="page-actions" role="group" aria-label="Navegar no calendário">
        <button className="secondary" disabled={range.start === firstDate}
          onClick={() => setAnchor(shiftDate(range.start, -1))}>← {periodLabel} anterior</button>
        <button className="secondary" onClick={() => setAnchor(null)}>{periodLabel} atual</button>
        <button className="secondary" disabled={range.end === lastDate}
          onClick={() => setAnchor(shiftDate(range.end, 1))}>{period === "week" ? "Próxima semana" : "Próximo mês"} →</button>
      </div>
      <p className="date-caption" role="status">{shortDate.format(asDate(range.start))} a {shortDate.format(asDate(range.end))}</p>
      {current && reportDays(range.start, range.end).reverse().map((day) => {
        const allSessions = current.sessions.filter((session) => session.scheduled_on === day);
        const sessions = visibleSessions.filter((session) => session.scheduled_on === day);
        const rule = availabilityFor(day, plan?.availability ?? []);
        const conflicts = calendarConflicts(allSessions, rule);
        const races = plan?.races.filter((race) => race.race_on === day) ?? [];
        return <section className="section" key={day}>
          <h2 className="section-heading"><time dateTime={day}>{fullDate.format(asDate(day))}</time></h2>
          {rule && <p className="date-caption">{rule.on_date ? "Exceção" : "Disponibilidade"} · {rule.unavailable ? "Indisponível" :
            [rule.starts_at && `${rule.starts_at.slice(0, 5)} a ${rule.ends_at?.slice(0, 5)}`,
              rule.max_minutes !== null && `Até ${rule.max_minutes} min`, rule.allow_two ? "Até 2 sessões" : "Até 1 sessão",
              rule.prefer_rest && "Preferência por descanso", rule.modality && modalities[rule.modality]].filter(Boolean).join(" · ")}</p>}
          {races.map((race) => <p key={String(race.id)} className="date-caption">Prova · {race.name} · P{race.priority}</p>)}
          {conflicts.map((conflict) => <p className="error" key={conflict}>{conflict}</p>)}
          {sessions.length ? <TrainingList sessions={sessions} open={open} plan={plan} /> : <p className="empty">Sem treinos.</p>}
        </section>;
      })}
    </section> : area === "overview" && current && <>
      <section className="section" aria-label="Treinos de hoje">
        <h2 className="section-heading">Hoje</h2>
        {current.sessions.length ? <TrainingList sessions={current.sessions} open={open} /> :
          <p className="empty">Nenhum treino para hoje.</p>}
      </section>
      <section className="section" aria-label="Próxima sessão">
        <h2 className="section-heading">Próxima sessão</h2>
        {current.next ? <TrainingList sessions={[current.next]} open={open} /> :
          <p className="empty">Nenhuma sessão futura planejada.</p>}
      </section>
    </>}
    {creating && <Modal title={creationLabels[creating.modality]} close={closeCreation} busy={creationBusy}>
      {creating.modality === "running" ? <RunningForm today={today} setBusy={setCreationBusy} cancel={closeCreation} saved={savedCreation} /> :
        <StrengthForm modality={creating.modality} today={today} revision={revision} refresh={refresh}
          setBusy={setCreationBusy} cancel={closeCreation} saved={savedCreation} />}
    </Modal>}
    {selected && <TrainingDetail key={selected.id} id={selected.id} today={today} revision={revision}
      refresh={refresh} close={() => {
        setSelected(null);
        requestAnimationFrame(() => (selected.trigger.isConnected ? selected.trigger : refreshButton.current)?.focus());
      }} />}
  </>;
}

function TrainingDetail({ id, today, revision, refresh, close }: {
  id: string; today: string; revision: number; refresh: () => void; close: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>();
  const [editing, setEditing] = useState<{ kind: "execution" | "prescription"; data: Detail } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [planned, performed, history] = await Promise.all([
          supabase!.from("training_sessions")
            .select(summaryColumns + ",planned_pse,objective,notes,instructions,justification,version,running_type,running_blocks,strength_prescription_id")
            .eq("id", id).abortSignal(controller.signal).maybeSingle().overrideTypes<Session, { merge: false }>(),
          supabase!.from("training_executions").select("performed_on,performed_time,duration_minutes,pse,notes,running_results,running_prescription_version")
            .eq("session_id", id).abortSignal(controller.signal).maybeSingle().overrideTypes<Execution, { merge: false }>(),
          supabase!.rpc("ritmo_training_history", { session_id: id }).abortSignal(controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (planned.error || performed.error || history.error || !Array.isArray(history.data)) throw new Error();
        let strength: StrengthPrescription | null = null;
        let sets: StrengthSet[] = [];
        if (planned.data?.strength_prescription_id) {
          const [prescription, results] = await Promise.all([
            supabase!.from("training_strength_prescriptions").select(strengthPrescriptionColumns)
              .eq("id", planned.data.strength_prescription_id).order("position", { referencedTable: "training_strength_items" })
              .abortSignal(controller.signal).single().overrideTypes<StrengthPrescription, { merge: false }>(),
            supabase!.from("training_strength_sets")
              .select("position,set_number,kind,completed,load_mode,load_amount,load_unit,reps,rir,rest_seconds,notes,side,duration_seconds,isometric_seconds,plyometric_contacts")
              .eq("prescription_id", planned.data.strength_prescription_id).order("position").order("set_number").order("side")
              .abortSignal(controller.signal).overrideTypes<StrengthSet[], { merge: false }>(),
          ]);
          if (controller.signal.aborted) return;
          if (prescription.error || results.error) throw new Error();
          strength = prescription.data;
          sets = results.data;
        }
        setDetail(planned.data ? { session: planned.data, execution: performed.data, history: history.data as ScheduleEvent[], strength, sets } : null);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, revision]);

  const rescheduled = detail?.history.findLast((event) => event.is_effective_reschedule);
  const original = detail?.history.find((event) => event.action === "create");
  const strengthMode = detail?.session.modality === "running" ? null : detail?.session.modality;
  function leaveForm() {
    setEditing(null);
    refresh();
  }
  function saved(message: string) {
    setNotice(message);
    setDetail(undefined);
    leaveForm();
  }
  return <Modal title={detail?.session.name ?? "Detalhes do treino"} close={close} busy={busy}>
    {notice && <p className="notice" role="status">{notice}</p>}
    {failed && <div className="load-error" role="alert">Não foi possível atualizar os detalhes.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </div>}
    {detail === undefined && !failed && <p role="status">Carregando detalhes…</p>}
    {detail === null && !failed && <p className="empty">Este treino está indisponível.</p>}
    {editing?.kind === "prescription" ? (editing.data.session.modality !== "running" ?
      <StrengthForm modality={editing.data.session.modality} session={editing.data.session} initial={editing.data.strength?.training_strength_items}
        today={today} revision={revision} refresh={refresh} setBusy={setBusy} cancel={leaveForm} saved={() => saved("Prescrição atualizada.")} /> :
      <RunningForm session={editing.data.session} today={today} setBusy={setBusy} cancel={leaveForm} saved={() => saved("Prescrição atualizada.")} />) :
      editing?.kind === "execution" ? <ExecutionForm detail={editing.data} today={today} setBusy={setBusy}
        cancel={leaveForm} saved={() => saved("Execução registrada.")} /> : detail && <>
      <p>{modalities[detail.session.modality]} · {statuses[detail.session.status]}{rescheduled && " · Reagendado"}</p>
      <section className="section" aria-label="Prescrição">
        <h3>Prescrição</h3>
        <dl className="training-facts">
          <dt>Data planejada</dt><dd>{dateAndTime(detail.session.scheduled_on, detail.session.scheduled_time)}</dd>
          {rescheduled?.scheduled_on_before && original && <>
            <dt>Data original</dt><dd>{shortDate.format(asDate(original.scheduled_on_after))}</dd>
            <dt>Agenda anterior</dt><dd>{dateAndTime(rescheduled.scheduled_on_before, rescheduled.scheduled_time_before)}</dd>
          </>}
          <dt>Duração prevista</dt><dd>{detail.session.planned_duration_minutes === null ? "—" : `${detail.session.planned_duration_minutes} min`}</dd>
          <dt>PSE prevista</dt><dd>{detail.session.planned_pse === null ? "—" : numberFormat.format(detail.session.planned_pse)}</dd>
          {detail.session.objective && <><dt>Objetivo</dt><dd>{detail.session.objective}</dd></>}
          {detail.session.instructions && <><dt>Orientações</dt><dd>{detail.session.instructions}</dd></>}
          {detail.session.justification && <><dt>Justificativa</dt><dd>{detail.session.justification}</dd></>}
          {detail.session.notes && <><dt>Observações</dt><dd>{detail.session.notes}</dd></>}
        </dl>
        <RunningPrescriptionDetail session={detail.session} />
        {detail.strength && strengthMode && <StrengthPrescriptionDetail modality={strengthMode} prescription={detail.strength} />}
        {detail.session.status === "planned" && <div className="dialog-actions">
          <button className="secondary" disabled={failed}
            onClick={() => { setNotice(""); setEditing({ kind: "prescription", data: detail }); }}>Editar prescrição</button>
        </div>}
      </section>
      <section className="section" aria-label="Execução">
        <h3>Execução</h3>
        {detail.execution ? <dl className="training-facts">
          <dt>Data efetiva</dt><dd>{dateAndTime(detail.execution.performed_on, detail.execution.performed_time)}</dd>
          <dt>Duração realizada</dt><dd>{detail.execution.duration_minutes === null ? "—" : `${detail.execution.duration_minutes} min`}</dd>
          <dt>PSE realizada</dt><dd>{detail.execution.pse === null ? "—" : numberFormat.format(detail.execution.pse)}</dd>
          {detail.execution.notes && <><dt>Observações</dt><dd>{detail.execution.notes}</dd></>}
        </dl> : <p className="empty">Nenhuma execução registrada.</p>}
        {detail.execution && <RunningResultsDetail result={detail.execution.running_results}
          version={detail.execution.running_prescription_version} />}
        {strengthMode && detail.strength?.training_strength_items.map((item) => {
          const sets = detail.sets.filter((row) => row.position === item.position);
          return sets.length > 0 && <details key={item.position}>
            <summary>{item.position}. {item.exercise_name} · {sets.length} séries registradas</summary>
            {sets.map((row) => <StrengthSetDetail key={row.set_number + "-" + row.side} row={row} modality={strengthMode} />)}
          </details>;
        })}
        {detail.session.status !== "not_done" && detail.session.status !== "canceled" && <div className="dialog-actions">
          <button className="primary" disabled={failed} onClick={() => { setNotice(""); setEditing({ kind: "execution", data: detail }); }}>
            {detail.execution ? "Corrigir execução" : "Registrar execução"}
          </button>
        </div>}
      </section>
    </>}
  </Modal>;
}

function ExecutionForm({ detail, today, cancel, saved, setBusy }: {
  detail: Detail; today: string; cancel: () => void; saved: () => void; setBusy: (busy: boolean) => void;
}) {
  const { session, execution, strength, sets } = detail;
  const writer = useTrainingWrite("ritmo_training", setBusy);
  const [error, setError] = useState("");
  const busy = writer.saving;
  const running = session.modality === "running";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const minutes = String(fields.get("duration_minutes"));
    const pse = String(fields.get("pse"));
    let runningResults: RunningResults | undefined;
    let strengthSets: ReturnType<typeof readStrengthSets> | undefined;
    try {
      if (running) runningResults = readRunningResults(fields, session.running_blocks ?? []);
      if (strength && session.modality !== "running") strengthSets = readStrengthSets(fields, session.modality);
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    setError("");
    const data = {
      status: String(fields.get("status")),
      performed_on: String(fields.get("performed_on")),
      performed_time: fields.get("performed_time") || null,
      duration_minutes: minutes === "" ? null : Number(minutes),
      pse: pse === "" ? null : Number(pse),
      notes: String(fields.get("notes")).trim() || null,
      ...(running && { running_results: runningResults }),
      ...(strength && { strength_sets: strengthSets }),
    };
    const result = await writer.write({ action: "record_execution", session_id: session.id, expected_version: session.version, data });
    if (result) saved();
  }

  return <form onSubmit={submit} onInvalidCapture={(event) => {
    let panel = (event.target as Element).closest("details");
    while (panel) {
      panel.open = true;
      panel = panel.parentElement?.closest("details") ?? null;
    }
  }}>
    <label>Resultado<select name="status" disabled={busy} autoFocus
      defaultValue={session.status === "partially_completed" ? session.status : "completed"}>
      <option value="completed">Concluído</option>
      <option value="partially_completed">Parcialmente concluído</option>
    </select></label>
    <label>Data efetiva<input name="performed_on" type="date" min={firstDate} max={today}
      defaultValue={execution?.performed_on ?? today} disabled={busy} required /></label>
    <label>Hora efetiva<input name="performed_time" type="time" step={1} disabled={busy}
      defaultValue={execution?.performed_time ?? ""} /></label>
    <label>Duração realizada (min)<input name="duration_minutes" type="number" min={0} max={10080}
      defaultValue={execution?.duration_minutes ?? ""} disabled={busy} /></label>
    <label>PSE realizada<input name="pse" type="number" min={0} max={10} step="any"
      defaultValue={execution?.pse ?? ""} disabled={busy} /></label>
    <label>Observações<textarea name="notes" maxLength={4000} defaultValue={execution?.notes ?? ""} disabled={busy} /></label>
    {running && <RunningResultFields session={session} result={execution?.running_results} busy={busy} />}
    {strength && session.modality !== "running" &&
      <StrengthSetFields modality={session.modality} prescription={strength} sets={sets} busy={busy} />}
    {(error || writer.error) && <p className="error" role="alert">{error || writer.error}</p>}
    <div className="dialog-actions">
      <button className="secondary" type="button" disabled={busy} onClick={cancel}>Voltar ao detalhe</button>
      <button className="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar execução"}</button>
    </div>
  </form>;
}
