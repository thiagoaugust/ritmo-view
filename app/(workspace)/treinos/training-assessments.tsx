import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { asDate, firstDate, shiftDate } from "../../agenda.mjs";
import type { HabitSnapshot } from "../habits";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { TrainingField, readTrainingFields, useTrainingWrite, type Field, type FieldValues } from "./training-fields";

const interviewKinds: [string, string][] = [
  ["initial", "Avaliação inicial"], ["pre_training", "Pré-treino"], ["post_running", "Pós-corrida"],
  ["post_strength", "Pós-musculação"], ["post_running_strength", "Pós-fortalecimento"],
  ["daily_recovery", "Recuperação diária"], ["weekly_review", "Revisão semanal"], ["monthly_assessment", "Avaliação mensal"],
  ["goals_review", "Revisão de objetivos"], ["return_after_break", "Retorno após interrupção"],
];
const dateFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const localTime = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", timeStyle: "medium" });
const dateLabel = (day: string) => dateFormat.format(asDate(day));
const interviewLabel = (kind: string) => interviewKinds.find(([value]) => value === kind)?.[1] ?? kind;
const pageSize = 20;

type InterviewSummary = { id: string; version: number; kind: string; day: string; interviewed_at: string };
type RecoverySummary = { day: string; version: number };
const habitFields = [
  ["sleep_habit_id", "Hábito de sono"], ["hydration_habit_id", "Hábito de hidratação"],
] as const;
type Recovery = RecoverySummary & Record<typeof recoveryFields[number]["name"], FieldValues[string]> & {
  muscle_fatigue: FieldValues[] | null; muscle_soreness: FieldValues[] | null; localized_pain: FieldValues[] | null;
} & Record<typeof habitFields[number][0], string | null>;
type Interview = InterviewSummary & {
  answers: FieldValues[]; structured_data: object | null; notes: string | null; summary: string | null; interpretation: string | null;
};
type LinkedSession = { id: string; name: string; scheduled_on: string };
type Decision = { id: string; outcome: "keep" | "change"; justification: string; interview_version: number };
type Editor = { recoveryDay: string } | { interviewId: string | null };
type EditorProps = { today: string; busy: boolean; setBusy: (busy: boolean) => void; saved: (notice: string) => void };

export function TrainingAssessments({ today, showHistory, revision, refresh }: {
  today: string; showHistory: boolean; revision: number; refresh: () => void;
}) {
  const [start, setStart] = useState(() => shiftDate(today, -29));
  const [end, setEnd] = useState(today);
  const [offset, setOffset] = useState(0);
  const [history, setHistory] = useState<{ key: string; recovery: RecoverySummary[]; interviews: InterviewSummary[] }>();
  const [failed, setFailed] = useState<string>();
  const [editor, setEditor] = useState<{ value: Editor; trigger: HTMLButtonElement }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const validRange = start && end && start <= end;
  const key = `${start}:${end}:${offset}`;
  const current = history?.key === key ? history : undefined;

  useEffect(() => {
    if (!showHistory || !validRange) return;
    const controller = new AbortController();
    void (async () => {
      const [recovery, interviews] = await Promise.all([
        supabase!.from("training_recovery_current").select("day,version").gte("day", start).lte("day", end)
          .order("day", { ascending: false }).range(offset, offset + pageSize).abortSignal(controller.signal)
          .overrideTypes<RecoverySummary[], { merge: false }>(),
        supabase!.from("training_interviews_current").select("id,version,kind,day,interviewed_at").gte("day", start).lte("day", end)
          .order("day", { ascending: false }).order("interviewed_at", { ascending: false }).order("id")
          .range(offset, offset + pageSize).abortSignal(controller.signal).overrideTypes<InterviewSummary[], { merge: false }>(),
      ]);
      if (controller.signal.aborted) return;
      setFailed(recovery.error || interviews.error ? key : undefined);
      if (!recovery.error && !interviews.error) setHistory({ key, recovery: recovery.data, interviews: interviews.data });
    })();
    return () => controller.abort();
  }, [end, key, offset, revision, showHistory, start, validRange]);

  function open(event: MouseEvent<HTMLButtonElement>, value: Editor) {
    setNotice("");
    setEditor({ value, trigger: event.currentTarget });
  }

  function close() {
    setEditor(undefined);
    requestAnimationFrame(() => editor?.trigger.focus());
  }

  function saved(message: string) {
    close();
    refresh();
    setNotice(message);
  }

  return <section className="section" aria-label={showHistory ? "Histórico de avaliações" : "Recuperação"}>
    <div className="page-actions">
      <button className="primary" onClick={(event) => open(event, { recoveryDay: today })}>Registrar recuperação</button>
      {showHistory && <button className="secondary" onClick={(event) => open(event, { interviewId: null })}>Nova entrevista</button>}
    </div>
    {notice && <p className="notice" role="status">{notice}</p>}
    {showHistory && <>
      <div className="training-fieldset">
        <label>De<input type="date" value={start} max={today} min={firstDate}
          onChange={(event) => { setStart(event.target.value); setOffset(0); }} /></label>
        <label>Até<input type="date" value={end} max={today} min={firstDate}
          onChange={(event) => { setEnd(event.target.value); setOffset(0); }} /></label>
      </div>
      {!validRange && <p className="error" role="alert">Informe um intervalo válido.</p>}
      {validRange && failed === key && <p className="error" role="alert">Não foi possível carregar as avaliações. {" "}
        <button className="text-button" onClick={refresh}>Tentar novamente</button></p>}
      {validRange && !current && failed !== key && <p role="status">Carregando avaliações…</p>}
      {current && <>
        <h2 className="section-heading">Recuperação</h2>
        {current.recovery.length === 0 ? <p className="empty">Sem registros de recuperação no período.</p> :
          <ul className="tasks">{current.recovery.slice(0, pageSize).map(({ day }) => <li className="task" key={day}>
            <span>{dateLabel(day)}</span><button className="text-button" aria-label={`Editar recuperação de ${dateLabel(day)}`}
              onClick={(event) => open(event, { recoveryDay: day })}>Editar</button>
          </li>)}</ul>}
        <h2 className="section-heading">Entrevistas</h2>
        {current.interviews.length === 0 ? <p className="empty">Sem entrevistas no período.</p> :
          <ul className="tasks">{current.interviews.slice(0, pageSize).map(({ id, day, kind, interviewed_at }) => <li className="task" key={id}>
            <span>{interviewLabel(kind)} · {dateLabel(day)} · {interviewed_at.slice(0, 5)}</span>
            <button className="text-button" aria-label={`Abrir ${interviewLabel(kind)} de ${dateLabel(day)}`}
              onClick={(event) => open(event, { interviewId: id })}>Abrir</button>
          </li>)}</ul>}
        <div className="page-actions">
          {offset > 0 && <button className="secondary" onClick={() => setOffset(offset - pageSize)}>Página anterior</button>}
          {(current.recovery.length > pageSize || current.interviews.length > pageSize) &&
            <button className="secondary" onClick={() => setOffset(offset + pageSize)}>Próxima página</button>}
        </div>
      </>}
    </>}
    {editor && <Modal title={"recoveryDay" in editor.value ? "Recuperação" : "Entrevista"} close={close} busy={busy}>
      {"recoveryDay" in editor.value ? <RecoveryEditor day={editor.value.recoveryDay} today={today} busy={busy} saved={saved} setBusy={setBusy} /> :
        <InterviewEditor id={editor.value.interviewId} today={today} busy={busy} saved={saved} setBusy={setBusy} />}
    </Modal>}
  </section>;
}

type RepeatField = Field & { required: true };
const regionFields: RepeatField[] = [
  { name: "region", label: "Região", max: 80, required: true },
  { name: "intensity", label: "Intensidade (0–10)", type: "number", min: 0, max: 10, required: true },
];
const answerFields: RepeatField[] = [
  { name: "question", label: "Pergunta", max: 1000, required: true },
  { name: "answer", label: "Resposta", type: "textarea", required: true },
];

function AssessmentRows({ name, label, itemLabel, fields, initial }: {
  name: string; label: string; itemLabel: string; fields: RepeatField[]; initial?: FieldValues[] | null;
}) {
  const [rows, setRows] = useState(() => (initial ?? []).map((value, id) => ({ value, id })));
  return <fieldset className="training-fieldset">
    <legend>{label}</legend>
    {rows.map(({ id, value }, index) => <fieldset key={id}>
      <legend>{itemLabel} {index + 1}</legend>
      <input type="hidden" name={`${name}-row`} value={id} />
      {fields.map((field) => <TrainingField key={field.name} field={{ ...field, name: `${name}-${id}-${field.name}` }} value={value[field.name]} />)}
      <button className="text-button" type="button" onClick={() => setRows(rows.filter((row) => row.id !== id))}>Remover {itemLabel.toLowerCase()} {index + 1}</button>
    </fieldset>)}
    {rows.length < 30 && <button className="secondary" type="button"
      onClick={() => setRows([...rows, { value: {}, id: (rows.at(-1)?.id ?? -1) + 1 }])}>Adicionar {itemLabel.toLowerCase()}</button>}
  </fieldset>;
}

function readRows(form: FormData, name: string, fields: Field[]) {
  return form.getAll(`${name}-row`).map((id) => readTrainingFields(form, fields, `${name}-${id}-`));
}

const recoveryFields = [
  { name: "sleep_hours", label: "Horas de sono", type: "number", min: 0, max: 24, step: "any" },
  { name: "sleep_quality", label: "Qualidade do sono (0–10)", type: "number", min: 0, max: 10 },
  { name: "readiness", label: "Disposição (0–10)", type: "number", min: 0, max: 10 },
  { name: "physical_fatigue", label: "Fadiga física (0–10)", type: "number", min: 0, max: 10 },
  { name: "stress", label: "Estresse (0–10)", type: "number", min: 0, max: 10 },
  { name: "motivation", label: "Motivação (0–10)", type: "number", min: 0, max: 10 },
  { name: "resting_hr", label: "FC de repouso (bpm)", type: "number", min: 1, max: 300 },
  { name: "hrv_ms", label: "HRV (ms)", type: "number", min: 0, max: 1000, step: "any" },
  { name: "symptoms", label: "Sintomas", type: "textarea" },
  { name: "notes", label: "Observações", type: "textarea" },
] as const satisfies Field[];
const regionalRecovery = [
  ["muscle_fatigue", "Fadiga muscular"], ["muscle_soreness", "Dores musculares"], ["localized_pain", "Dores localizadas"],
] as const;

function RecoveryEditor({ day, today, setBusy, saved }: EditorProps & { day: string }) {
  const [selectedDay, setSelectedDay] = useState(day);
  const [loaded, setLoaded] = useState<{ day: string; data: Recovery | null; error: boolean; habits: HabitSnapshot | null }>();
  const writer = useTrainingWrite("ritmo_save_training_assessment", setBusy);
  const current = loaded?.day === selectedDay ? loaded : undefined;

  useEffect(() => {
    if (!selectedDay) return;
    const controller = new AbortController();
    void (async () => {
      const [record, habits] = await Promise.all([
        supabase!.from("training_recovery_current").select(
          "day,version,sleep_hours,sleep_quality,readiness,physical_fatigue,stress,motivation,resting_hr,hrv_ms,symptoms,notes,muscle_fatigue,muscle_soreness,localized_pain,sleep_habit_id,hydration_habit_id",
        ).eq("day", selectedDay).abortSignal(controller.signal).maybeSingle().overrideTypes<Recovery, { merge: false }>(),
        supabase!.rpc("ritmo_habit_snapshot", { reference_day: selectedDay, selected_day: selectedDay, include_history: false })
          .abortSignal(controller.signal),
      ]);
      if (!controller.signal.aborted) setLoaded({ day: selectedDay, data: record.data, error: Boolean(record.error),
        habits: habits.data as HabitSnapshot | null });
    })();
    return () => controller.abort();
  }, [selectedDay]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || current.error) return;
    const form = new FormData(event.currentTarget);
    const data = { day: selectedDay, ...readTrainingFields(form, recoveryFields), ...Object.fromEntries(regionalRecovery.map(([name]) => {
      const rows = readRows(form, name, regionFields);
      return [name, rows.length ? rows : null];
    })), ...Object.fromEntries(habitFields.filter(([name]) => form.has(name)).map(([name]) => [name, form.get(name) || null])) };
    if (await writer.write({ kind: "recovery", expected_version: current.data?.version ?? 0, data })) saved("Recuperação salva.");
  }

  return <form onSubmit={submit}>
    <label>Dia da recuperação<input type="date" autoFocus min={firstDate} max={today} required value={selectedDay}
      disabled={writer.saving || writer.uncertain} onChange={(event) => { setLoaded(undefined); setSelectedDay(event.target.value); }} /></label>
    {selectedDay && !current && <p role="status">Carregando recuperação…</p>}
    {current?.error && <p role="alert" className="error">Não foi possível consultar a recuperação. Reabra o registro para tentar de novo.</p>}
    {current && !current.error && <fieldset key={selectedDay} disabled={writer.saving} className="training-fieldset">
      {current.habits ? <RecoveryHabits day={selectedDay} snapshot={current.habits} recovery={current.data} /> :
        <p role="alert" className="error">Não foi possível consultar as marcações de hábitos deste dia.</p>}
      {recoveryFields.map((field) => <TrainingField key={field.name} field={field} value={current.data?.[field.name]} />)}
      {regionalRecovery.map(([name, label]) => <AssessmentRows key={name} name={name} label={label} itemLabel="Região"
        fields={regionFields} initial={current.data?.[name]} />)}
      {writer.error && <p role="alert" className="error">{writer.error}</p>}
      <button className="primary">{writer.saving ? "Salvando…" : "Salvar recuperação"}</button>
    </fieldset>}
  </form>;
}

function RecoveryHabits({ day, snapshot, recovery }: { day: string; snapshot: HabitSnapshot; recovery: Recovery | null }) {
  const [selected, setSelected] = useState({ sleep_habit_id: recovery?.sleep_habit_id ?? "",
    hydration_habit_id: recovery?.hydration_habit_id ?? "" });
  if (!snapshot.habits.length) return <p className="empty">Nenhum hábito cadastrado.</p>;

  return <fieldset className="training-fieldset">
    <legend>Hábitos do dia</legend>
    {habitFields.map(([name, label]) => {
      const habit = snapshot.habits.find(({ id }) => id === selected[name]);
      const marked = snapshot.done.some(({ habit_id }) => habit_id === habit?.id);
      return <div key={name}>
        <label>{label}<select name={name} value={selected[name]}
          onChange={(event) => setSelected({ ...selected, [name]: event.target.value })}>
          <option value="">Sem vínculo</option>
          {snapshot.habits.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        {habit && <p className="date-caption" role="status">{day < habit.started_on ? "Hábito ainda não iniciado neste dia." :
          marked ? "Marcado neste dia." : "Sem marcação neste dia."}</p>}
      </div>;
    })}
  </fieldset>;
}

function InterviewEditor({ id, ...props }: EditorProps & { id: string | null }) {
  const [loaded, setLoaded] = useState<{ interview: Interview; links: LinkedSession[] } | null>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void (async () => {
      const interview = await supabase!.from("training_interviews_current")
        .select("id,version,kind,day,interviewed_at,answers,structured_data,notes,summary,interpretation").eq("id", id)
        .abortSignal(controller.signal).single().overrideTypes<Interview, { merge: false }>();
      if (controller.signal.aborted) return;
      if (interview.error) { setLoaded(null); return; }
      const links = await supabase!.from("training_interview_sessions").select("training_sessions(id,name,scheduled_on)")
        .eq("interview_id", id).eq("interview_version", interview.data.version).abortSignal(controller.signal)
        .overrideTypes<{ training_sessions: LinkedSession }[], { merge: false }>();
      if (!controller.signal.aborted) setLoaded(links.error ? null : { interview: interview.data, links: links.data.map((row) => row.training_sessions) });
    })();
    return () => controller.abort();
  }, [id]);
  if (id && loaded === undefined) return <p role="status">Carregando entrevista…</p>;
  if (loaded === null) return <p className="error" role="alert">Não foi possível abrir a entrevista. Tente novamente.</p>;
  return <InterviewForm {...props} interview={loaded?.interview} links={loaded?.links ?? []} />;
}

function InterviewForm({ interview, links, today, busy, setBusy, saved }: EditorProps & { interview?: Interview; links: LinkedSession[] }) {
  const [target] = useState(() => interview?.id ?? crypto.randomUUID());
  const [sessions, setSessions] = useState(links);
  const [searchDay, setSearchDay] = useState(today);
  const [results, setResults] = useState<{ day: string; items: LinkedSession[] } | null>();
  const [searchOffset, setSearchOffset] = useState(0);
  const [formError, setFormError] = useState("");
  const writer = useTrainingWrite("ritmo_save_training_assessment", setBusy);
  const fields: Field[] = [
    { name: "kind", label: "Tipo da entrevista", choices: interviewKinds, required: true },
    { name: "day", label: "Data da entrevista", type: "date", min: firstDate, max: today, required: true },
    { name: "interviewed_at", label: "Hora da entrevista", type: "time", required: true },
    { name: "notes", label: "Observações", type: "textarea" },
    { name: "summary", label: "Resumo", type: "textarea" },
    { name: "interpretation", label: "Interpretação", type: "textarea" },
  ];

  useEffect(() => {
    if (!searchDay) return;
    const controller = new AbortController();
    void (async () => {
      const { data, error } = await supabase!.from("training_sessions").select("id,name,scheduled_on").eq("scheduled_on", searchDay)
        .order("scheduled_time").order("id").range(searchOffset, searchOffset + pageSize).abortSignal(controller.signal)
        .overrideTypes<LinkedSession[], { merge: false }>();
      if (!controller.signal.aborted) setResults(error ? null : { day: searchDay, items: data });
    })();
    return () => controller.abort();
  }, [searchDay, searchOffset]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const form = new FormData(event.currentTarget);
    const raw = String(form.get("structured_data")).trim();
    let structured_data = null;
    try {
      if (raw) structured_data = JSON.parse(raw);
    } catch {
      setFormError("Confira o formato JSON dos dados estruturados.");
      return;
    }
    const data = { ...readTrainingFields(form, fields), answers: readRows(form, "answers", answerFields), structured_data };
    if (await writer.write({ kind: "interview", interview_id: target, expected_version: interview?.version ?? 0,
      session_ids: sessions.map(({ id }) => id), data })) saved("Entrevista salva.");
  }

  const defaults = interview ?? { day: today, interviewed_at: localTime.format(new Date()) };
  return <>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="training-fieldset">
        {fields.map((field) => <TrainingField key={field.name} field={field} value={defaults[field.name as keyof typeof defaults]} />)}
        <AssessmentRows name="answers" label="Perguntas e respostas" itemLabel="Resposta" fields={answerFields} initial={interview?.answers} />
        <details><summary>Dados estruturados</summary>
          <label>Dados estruturados (objeto JSON)<textarea name="structured_data" maxLength={8000} placeholder={'{"disposicao": 6}'}
            defaultValue={interview?.structured_data ? JSON.stringify(interview.structured_data, null, 2) : ""} /></label>
        </details>
        <fieldset>
          <legend>Sessões relacionadas</legend>
          {sessions.map((session) => <p key={session.id}>{session.name} · {dateLabel(session.scheduled_on)}{" "}
            <button className="text-button" type="button" aria-label={`Remover vínculo com ${session.name}`}
              onClick={() => setSessions(sessions.filter((item) => item.id !== session.id))}>Remover</button></p>)}
          <label>Buscar treinos por data<input type="date" min={firstDate} value={searchDay}
            onChange={(event) => { setResults(undefined); setSearchOffset(0); setSearchDay(event.target.value); }} /></label>
          {searchDay && results === undefined && <p role="status">Carregando sessões…</p>}
          {searchDay && results === null && <p className="error" role="alert">Não foi possível consultar as sessões.</p>}
          {results && results.day === searchDay && <>
            {results.items.length === 0 && <p className="empty">Sem sessões nesta data.</p>}
            {results.items.slice(0, pageSize).filter((session) => !sessions.some((item) => item.id === session.id)).map((session) =>
              <button className="text-button" key={session.id} type="button" disabled={sessions.length >= 30}
                onClick={() => setSessions([...sessions, session])}>Vincular {session.name}</button>)}
            {searchOffset > 0 && <button className="secondary" type="button"
              onClick={() => { setResults(undefined); setSearchOffset(searchOffset - pageSize); }}>Sessões anteriores</button>}
            {results.items.length > pageSize && <button className="secondary" type="button"
              onClick={() => { setResults(undefined); setSearchOffset(searchOffset + pageSize); }}>Mais sessões</button>}
          </>}
        </fieldset>
        {(formError || writer.error) && <p className="error" role="alert">{formError || writer.error}</p>}
        <button className="primary">{writer.saving ? "Salvando…" : "Salvar entrevista"}</button>
      </fieldset>
    </form>
    {interview && <InterviewDecisions interview={interview} busy={busy} setBusy={setBusy} saved={saved} />}
  </>;
}

function InterviewDecisions({ interview, busy, setBusy, saved }: Pick<EditorProps, "busy" | "setBusy" | "saved"> & { interview: Interview }) {
  const [decisions, setDecisions] = useState<Decision[] | null>();
  const [offset, setOffset] = useState(0);
  const writer = useTrainingWrite("ritmo_save_training_assessment", setBusy);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const { data, error } = await supabase!.from("training_decisions").select("id,outcome,justification,interview_version")
        .eq("interview_id", interview.id).order("recorded_at", { ascending: false }).order("id")
        .range(offset, offset + pageSize).abortSignal(controller.signal).overrideTypes<Decision[], { merge: false }>();
      if (!controller.signal.aborted) setDecisions(error ? null : data);
    })();
    return () => controller.abort();
  }, [interview.id, offset]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = { justification: String(new FormData(event.currentTarget).get("justification")).trim() };
    if (await writer.write({ kind: "decision", interview_id: interview.id, expected_version: interview.version, data })) saved("Decisão registrada.");
  }

  return <section className="section" aria-label="Decisões da entrevista">
    <h3>Decisões</h3>
    {decisions === undefined && <p role="status">Carregando decisões…</p>}
    {decisions === null && <p role="alert" className="error">Não foi possível consultar as decisões.</p>}
    {decisions?.length === 0 && <p className="empty">Sem decisões registradas.</p>}
    {decisions && decisions.length > 0 && <ul className="tasks">{decisions.slice(0, pageSize).map((decision) => <li className="task" key={decision.id}>
      <div>{decision.outcome === "keep" ? "Plano mantido" : "Plano alterado"} · Entrevista v{decision.interview_version}
        <p>{decision.justification}</p></div>
    </li>)}</ul>}
    {offset > 0 && <button className="secondary" onClick={() => { setDecisions(undefined); setOffset(offset - pageSize); }}>Decisões anteriores</button>}
    {decisions && decisions.length > pageSize && <button className="secondary"
      onClick={() => { setDecisions(undefined); setOffset(offset + pageSize); }}>Mais decisões</button>}
    <form onSubmit={submit}>
      <label>Justificativa para manter o plano<textarea name="justification" maxLength={4000} required disabled={busy} /></label>
      {writer.error && <p role="alert" className="error">{writer.error}</p>}
      <button className="secondary" disabled={busy}>{writer.saving ? "Salvando…" : "Registrar decisão de manter"}</button>
    </form>
  </section>;
}
