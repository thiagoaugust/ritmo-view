import { useEffect, useRef, useState, type FormEvent } from "react";
import { asDate, firstDate, lastDate } from "../../agenda.mjs";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { modalities, type Availability } from "./training-calendar";
import { readTrainingFields, TrainingField, useTrainingWrite, type Field, type FieldValues } from "./training-fields";

const titles = { availability: "Disponibilidade", goals: "Objetivos", races: "Provas", cycles: "Ciclos", links: "Treinos vinculados" };
const addLabels = { availability: "Adicionar disponibilidade", goals: "Adicionar objetivo", races: "Adicionar prova", cycles: "Adicionar ciclo", links: "Vincular treino" };
const days = ["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"];
const levels = { macro: "Macrociclo", meso: "Mesociclo", micro: "Microciclo" };
const phases = { recovery: "Recuperação", specific: "Bloco específico", taper: "Polimento", post_race: "Pós-prova" };
const formatDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const shortDate = (value: FieldValues[string]) => value ? formatDate.format(asDate(String(value))) : "";
type Section = keyof typeof titles;
type Items = Record<Section, FieldValues[]>;
export type TrainingPlan = Omit<Items, "availability"> & {
  availability: Availability[];
  version: number;
  undoable_operation_id: string | null;
};
const sections = Object.keys(titles) as Section[];

const modalityField: Field = { name: "modality", label: "Modalidade", choices: Object.entries(modalities) };
const dateField = { type: "date", min: firstDate, max: lastDate, required: true } as const;
const nameField: Field = { name: "name", label: "Nome", max: 160, required: true };
const priorityField: Field = { name: "priority", label: "Prioridade", choices: [[1, "P1"], [2, "P2"], [3, "P3"], [4, "P4"]], required: true };
type ProjectOption = [id: string, title: string];

function describe(section: Section, row: FieldValues, items: Items) {
  const goal = items.goals.find(({ id }) => id === row.goal_id);
  const race = items.races.find(({ id }) => id === row.race_id);
  const cycle = items.cycles.find(({ id }) => id === row.cycle_id);
  const modality = modalities[row.modality as keyof typeof modalities];
  switch (section) {
    case "availability": return [row.on_date ? `Exceção de ${shortDate(row.on_date)}` : days[Number(row.weekday) - 1],
      row.unavailable ? "Indisponível" : [row.starts_at && `${String(row.starts_at).slice(0, 5)} a ${String(row.ends_at).slice(0, 5)}`,
        row.max_minutes && `${row.max_minutes} min no dia`, row.allow_two ? "Até 2 sessões" : "Até 1 sessão",
        row.prefer_rest && "Preferência por descanso", modality].filter(Boolean).join(" · ")];
    case "goals": return [String(row.name), `${modality} · P${row.priority}`];
    case "races": return [String(row.name), `${shortDate(row.race_on)} · ${row.distance_m} m · P${row.priority}`];
    case "cycles": return [String(row.name), [levels[row.level as keyof typeof levels], phases[row.phase as keyof typeof phases],
      `${shortDate(row.starts_on)} a ${shortDate(row.ends_on)}`, goal?.name ?? modality, race?.name].filter(Boolean).join(" · ")];
    case "links": return [String(cycle?.name ?? "Ciclo"), String(row.session_id)];
  }
}

export function TrainingPlanning({ plan, today, refresh, active, revision }: {
  plan: TrainingPlan; today: string; refresh: () => void; active: boolean; revision: number;
}) {
  const writer = useTrainingWrite("ritmo_save_training_plan");
  const [draft, setDraft] = useState<{ version: number; items: Items } | null>(null);
  const [confirmation, setConfirmation] = useState<{ version: number; message: string } | null>(null);
  const [editor, setEditor] = useState<{ section: Section; index: number; trigger: HTMLButtonElement } | null>(null);
  const [undo, setUndo] = useState<{ version: number; id: string; trigger: HTMLButtonElement } | null>(null);
  const [projects, setProjects] = useState<ProjectOption[] | null>();
  const saveButton = useRef<HTMLButtonElement>(null);
  const items: Items = draft?.items ?? { availability: plan.availability, goals: plan.goals, races: plan.races, cycles: plan.cycles, links: plan.links };
  const stale = Boolean(draft && draft.version !== plan.version);
  const syncing = Boolean(confirmation && confirmation.version > plan.version);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    async function load() {
      const options: ProjectOption[] = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase!.from("projects").select("id,title").order("title").order("id")
          .range(offset, offset + pageSize - 1).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) { setProjects(null); return; }
        options.push(...data.map(({ id, title }): ProjectOption => [id, title]));
        if (data.length < pageSize) { setProjects(options); return; }
      }
    }
    void load();
    return () => controller.abort();
  }, [active, revision]);

  function stage(section: Section, index: number, row?: FieldValues) {
    const next = [...items[section]];
    if (index < 0 && row) next.push(row);
    else if (row) next[index] = row;
    else next.splice(index, 1);
    setDraft({ version: draft?.version ?? plan.version, items: { ...items, [section]: next } });
    setConfirmation(null);
  }

  async function save() {
    if (!draft) return;
    const result = await writer.write({ expected_version: draft.version, data: draft.items });
    if (result) {
      setDraft(null);
      setConfirmation({ version: result.version, message: "Planejamento salvo." });
      refresh();
    }
  }

  async function undoSave() {
    if (!undo) return;
    const result = await writer.write({ expected_version: undo.version, undo_operation_id: undo.id });
    if (result) {
      setConfirmation({ version: result.version, message: "Gravação desfeita." });
      setUndo(null);
      requestAnimationFrame(() => saveButton.current?.focus());
      refresh();
    }
  }

  return <section className="section" aria-labelledby="training-planning-heading">
    <h2 id="training-planning-heading" className="section-heading">Planejamento</h2>
    {confirmation && <p className="notice" role="status">{confirmation.message}</p>}
    {stale && !writer.uncertain && <p className="error" role="alert">O planejamento mudou. Descarte o rascunho para ver a versão atual.</p>}
    {draft && <p className="date-caption" role="status">Alterações aguardando gravação.</p>}
    {projects === null && <div className="load-error" role="alert">Não foi possível consultar os projetos.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button>
    </div>}
    {sections.map((section) => <section className="section" key={section}>
      <h3>{titles[section]}</h3>
      {items[section].length > 0 && <ul className="tasks">{items[section].map((row, index) => {
        const [name, details] = describe(section, row, items);
        const project = section === "goals" && projects?.find(([id]) => id === row.project_id)?.[1];
        return <li className="task" key={String(row.id ?? row.session_id ?? row.on_date ?? row.weekday) + `-${index}`}>
          <div className="task-main">{name}<div className="task-details">{details}{project && ` · Projeto ${project}`}</div></div>
          {section !== "links" && <button className="text-button" aria-label={`Editar ${name}`} disabled={writer.saving || writer.uncertain || stale || syncing}
            onClick={(event) => setEditor({ section, index, trigger: event.currentTarget })}>Editar</button>}
          <button className="text-button" aria-label={`Remover ${name}`} disabled={writer.saving || writer.uncertain || stale || syncing}
            onClick={() => stage(section, index)}>Remover</button>
        </li>;
      })}</ul>}
      <button className="secondary" disabled={writer.saving || writer.uncertain || stale || syncing || items[section].length >= 500}
        onClick={(event) => setEditor({ section, index: -1, trigger: event.currentTarget })}>{addLabels[section]}</button>
    </section>)}
    {writer.error && !undo && <p className="error" role="alert">{writer.error}</p>}
    <div className="page-actions">
      <button ref={saveButton} className="primary" disabled={!draft || writer.saving || (stale && !writer.uncertain)} onClick={save}>
        {writer.saving ? "Salvando…" : "Salvar planejamento"}
      </button>
      {draft && <button className="secondary" disabled={writer.saving} onClick={() => { setDraft(null); writer.reset(); refresh(); }}>
        Descartar rascunho
      </button>}
      {plan.undoable_operation_id && !draft && <button disabled={syncing || writer.saving} className="secondary"
        onClick={(event) => setUndo({ version: plan.version, id: plan.undoable_operation_id!, trigger: event.currentTarget })}>
        Desfazer última gravação
      </button>}
    </div>
    {editor && <PlanningEntry section={editor.section} row={items[editor.section][editor.index]} items={items} today={today} projects={projects}
      close={() => { setEditor(null); requestAnimationFrame(() => (editor.trigger.isConnected ? editor.trigger : saveButton.current)?.focus()); }}
      stage={(row) => stage(editor.section, editor.index, row)} />}
    {undo && <Modal title="Desfazer gravação do planejamento?" busy={writer.saving} close={() => {
      writer.reset(); setUndo(null); refresh(); requestAnimationFrame(() => undo.trigger.focus());
    }}>
      <p>A versão anterior voltará a valer.</p>
      {writer.error && <p className="error" role="alert">{writer.error}</p>}
      <div className="dialog-actions"><button className="primary" disabled={writer.saving} onClick={undoSave}>Confirmar reversão</button></div>
    </Modal>}
  </section>;
}

function PlanningEntry({ section, row, items, today, projects, close, stage }: {
  section: Section; row?: FieldValues; items: Items; today: string; projects?: ProjectOption[] | null;
  close: () => void; stage: (row: FieldValues) => void;
}) {
  const [kind, setKind] = useState(row?.on_date ? "date" : "week");
  const [sessionDate, setSessionDate] = useState(today);
  const [sessions, setSessions] = useState<{ date: string; options: [string, string][] | null }>();
  const [error, setError] = useState("");

  useEffect(() => {
    if (section !== "links" || !sessionDate) return;
    const controller = new AbortController();
    void (async () => {
      const result = await supabase!.from("training_sessions").select("id,name,scheduled_time").eq("scheduled_on", sessionDate)
        .order("scheduled_time", { nullsFirst: false }).order("id").abortSignal(controller.signal);
      if (!controller.signal.aborted) setSessions({ date: sessionDate, options: result.error ? null :
        result.data.map(({ id, name, scheduled_time }) => [id, scheduled_time ? `${scheduled_time.slice(0, 5)} · ${name}` : name]) });
    })();
    return () => controller.abort();
  }, [section, sessionDate]);

  const choices = (list: FieldValues[]): [string, string][] => list.map((item) => [String(item.id), String(item.name)]);
  const fields: Record<Section, Field[]> = {
    availability: [kind === "date" ? { name: "on_date", label: "Data da exceção", ...dateField } :
      { name: "weekday", label: "Dia da semana", choices: days.map((day, index) => [index + 1, day]), required: true },
    { name: "starts_at", label: "Início da janela", type: "time" }, { name: "ends_at", label: "Fim da janela", type: "time" },
    { name: "max_minutes", label: "Duração máxima no dia (min)", type: "number", min: 1, max: 1440 },
    { ...modalityField, label: "Modalidade preferida" }, { name: "allow_two", label: "Permitir duas sessões", type: "checkbox" },
    { name: "prefer_rest", label: "Preferir descanso", type: "checkbox" }, { name: "unavailable", label: "Dia indisponível", type: "checkbox" }],
    goals: [nameField, { ...modalityField, required: true }, priorityField,
      ...(projects ? [{ name: "project_id", label: "Projeto (opcional)", choices: projects }] : [])],
    races: [nameField, { name: "race_on", label: "Data da prova", ...dateField },
      { name: "distance_m", label: "Distância (m)", type: "number", min: 1, max: 1000000, required: true },
      { name: "ascent_m", label: "Ganho de elevação (m)", type: "number", min: 0, max: 100000 },
      { name: "target_seconds", label: "Tempo-alvo (s)", type: "number", min: 1, max: 604800 }, priorityField],
    cycles: [nameField, { name: "level", label: "Nível", choices: Object.entries(levels), required: true },
      { name: "parent_id", label: "Ciclo superior", choices: choices(items.cycles.filter((cycle) => cycle.id !== row?.id)) },
      { name: "phase", label: "Fase", choices: Object.entries(phases), required: true },
      { name: "starts_on", label: "Início do ciclo", ...dateField }, { name: "ends_on", label: "Fim do ciclo", ...dateField },
      { name: "goal_id", label: "Objetivo prioritário", choices: choices(items.goals) },
      { ...modalityField, label: "Modalidade prioritária" }, { name: "race_id", label: "Prova de referência", choices: choices(items.races) }],
    links: [{ name: "session_id", label: "Treino", choices: sessions?.date === sessionDate ? sessions.options?.filter(([id]) =>
      !items.links.some((link) => link.session_id === id)) ?? [] : [], required: true },
    { name: "cycle_id", label: "Ciclo", choices: choices(items.cycles), required: true }],
  };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entry = readTrainingFields(new FormData(event.currentTarget), fields[section]);
    if (section === "availability") {
      entry.weekday ??= null;
      entry.on_date ??= null;
      if (Boolean(entry.starts_at) !== Boolean(entry.ends_at) || (entry.starts_at && String(entry.starts_at) >= String(entry.ends_at))) {
        setError("Informe uma janela com início e fim em ordem ou deixe os dois horários em branco.");
        return;
      }
      if (items.availability.some((rule) => rule !== row && rule.weekday === entry.weekday && rule.on_date === entry.on_date)) {
        setError("Já existe disponibilidade para esse dia. Edite o registro existente.");
        return;
      }
    }
    if (section === "cycles" && Boolean(entry.goal_id) === Boolean(entry.modality)) {
      setError("Selecione um objetivo ou uma modalidade prioritária.");
      return;
    }
    if (section === "goals" || section === "races" || section === "cycles") entry.id = row?.id ?? crypto.randomUUID();
    stage(entry);
    close();
  }

  return <Modal title={row ? `Editar · ${titles[section]}` : addLabels[section]} close={close}>
    <form className="training-planning-form" onSubmit={submit}>
      {section === "availability" && <label>Aplicação<select value={kind} onChange={(event) => setKind(event.target.value)}>
        <option value="week">Recorrente por dia da semana</option><option value="date">Exceção por data</option>
      </select></label>}
      {section === "links" && <>
        <label>Dia do treino<input type="date" min={firstDate} max={lastDate} value={sessionDate}
          onChange={(event) => setSessionDate(event.target.value)} required /></label>
        {sessions?.date === sessionDate && sessions.options === null && <p role="alert">Não foi possível consultar os treinos desse dia.</p>}
      </>}
      {fields[section].map((field) => <TrainingField key={field.name === "session_id" ? sessionDate : field.name}
        field={field} value={row?.[field.name]} />)}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions"><button className="secondary" type="button" onClick={close}>Cancelar</button>
        <button className="primary">Incluir no rascunho</button></div>
    </form>
  </Modal>;
}
