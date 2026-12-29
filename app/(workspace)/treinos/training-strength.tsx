import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../supabase";
import { readTrainingFields, scheduleFields, sessionFields, TrainingField, useTrainingWrite, type Field, type FieldValues } from "./training-fields";

export type Exercise = { id: string; version: number; name: string; modalities: string[] } &
  Record<(typeof exerciseFields)[number]["name"], string | null>;
export type StrengthTemplate = { id: string; version: number; name: string };
export type StrengthItem = FieldValues & { position: number; exercise_id: string; exercise_name: string };
export type StrengthPrescription = {
  session_version: number | null; training_strength_items: StrengthItem[];
};
export type StrengthSet = {
  position: number; set_number: number; kind: string; completed: boolean; load_mode: string | null;
  load_amount: number | null; load_unit: string | null; reps: number | null; rir: number | null;
  rest_seconds: number | null; notes: string | null;
};

export const exerciseFields = [
  { name: "name", label: "Nome", max: 160, required: true },
  { name: "categories", label: "Categorias", type: "textarea" },
  { name: "muscle_groups", label: "Grupos musculares", type: "textarea" },
  { name: "equipment", label: "Equipamento", type: "textarea" },
  { name: "description", label: "Descrição", type: "textarea" },
  { name: "technique", label: "Como executar", type: "textarea" },
  { name: "media_url", label: "Link de mídia", type: "url", max: 2048 },
  { name: "alternatives", label: "Alternativas", type: "textarea" },
  { name: "progressions", label: "Progressões", type: "textarea" },
  { name: "regressions", label: "Regressões", type: "textarea" },
  { name: "notes", label: "Notas", type: "textarea" },
] as const satisfies Field[];

const loadFields = [
  { name: "load_mode", label: "Tipo de carga", choices: [
    ["bodyweight", "Peso corporal"], ["assistance", "Assistência"], ["free_weight", "Pesos livres"],
    ["machine", "Máquina"], ["band", "Resistência de elástico"],
  ] },
  { name: "load_amount", label: "Valor da carga, assistência ou resistência", type: "number", min: 0, max: 10000, step: "any" },
  { name: "load_unit", label: "Unidade", choices: [["kg", "kg"], ["lb", "lb"], ["level", "Nível"]] },
] satisfies Field[];

const effortFields = [
  { name: "rest_seconds", label: "Intervalo (s)", type: "number", min: 0, max: 3600 },
  { name: "rir", label: "Repetições em reserva (RIR)", type: "number", min: 0, max: 50, step: "any" },
] satisfies Field[];
const itemFields = [
  { name: "primary_group", label: "Grupo muscular principal", max: 4000 },
  { name: "secondary_groups", label: "Grupos musculares secundários", max: 4000 },
  { name: "set_count", label: "Séries de trabalho previstas", type: "number", min: 1, max: 50, required: true },
  { name: "reps_min", label: "Repetições mínimas", type: "number", min: 1, max: 1000 },
  { name: "reps_max", label: "Repetições máximas", type: "number", min: 1, max: 1000 },
  ...loadFields,
  ...effortFields,
  { name: "tempo", label: "Cadência", max: 160 },
  { name: "technique", label: "Técnica", type: "textarea" },
  { name: "instructions", label: "Instruções", type: "textarea" },
  { name: "alternatives", label: "Alternativas", type: "textarea" },
] satisfies Field[];
const setFields = [
  { name: "set_number", label: "Número da série", type: "number", min: 1, max: 100, required: true },
  { name: "kind", label: "Tipo de série", choices: [["warmup", "Aquecimento"], ["work", "Trabalho"]], required: true },
  ...loadFields,
  { name: "reps", label: "Repetições realizadas", type: "number", min: 0, max: 1000 },
  ...effortFields,
  { name: "completed", label: "Série concluída", type: "checkbox" },
  { name: "notes", label: "Notas da série", type: "textarea" },
] satisfies Field[];

type Catalog = { exercises: Exercise[]; templates: StrengthTemplate[] };

export function useStrengthCatalog(revision: number) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function list<T>(table: "training_exercises" | "training_strength_templates") {
      const rows: T[] = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase!.from(table).select("*").order("name").order("id")
          .range(offset, offset + pageSize - 1).abortSignal(controller.signal).overrideTypes<T[], { merge: false }>();
        if (error) throw error;
        rows.push(...data);
        if (data.length < pageSize) return rows;
      }
    }
    void Promise.all([list<Exercise>("training_exercises"), list<StrengthTemplate>("training_strength_templates")])
      .then(([exercises, templates]) => {
        if (controller.signal.aborted) return;
        setCatalog({ exercises, templates });
        setFailed(false);
      }).catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);
  return { catalog, failed };
}

export const strengthPrescriptionColumns = "session_version,training_strength_items(*)";

function checkLoad(row: FieldValues) {
  const { load_mode: mode, load_amount: amount, load_unit: unit } = row;
  if ((amount === null) !== (unit === null) || (amount !== null && (!mode || mode === "bodyweight"))
    || (unit === "level" && ((mode !== "band" && mode !== "assistance") || !Number.isInteger(amount)))) {
    throw new Error("Confira o tipo, o valor e a unidade. Use nível inteiro para elástico ou assistência.");
  }
}

export function readStrengthItems(form: FormData) {
  return form.getAll("strength-item").map((id) => {
    const prefix = "item-" + id + "-";
    const row = readTrainingFields(form, itemFields, prefix);
    if ((row.reps_min === null) !== (row.reps_max === null) || Number(row.reps_min) > Number(row.reps_max)) {
      throw new Error("Informe os dois limites da faixa de repetições, do menor para o maior.");
    }
    checkLoad(row);
    return { ...row, exercise_id: String(form.get(prefix + "exercise_id")) };
  });
}

export function StrengthItemFields({ exercises, initial = [] }: { exercises: Exercise[]; initial?: StrengthItem[] }) {
  const [rows, setRows] = useState(() => initial.map((value) => ({ key: String(value.position), value: value as FieldValues })));
  const options = exercises.filter((exercise) => exercise.modalities.includes("strength"));

  return <div>
    <h3>Exercícios prescritos</h3>
    {rows.map(({ key, value }, index) => {
      const prefix = "item-" + key + "-";
      return <fieldset key={key}>
        <legend>Exercício {index + 1}</legend>
        <input type="hidden" name="strength-item" value={key} />
        <TrainingField field={{ name: prefix + "exercise_id", label: "Exercício da biblioteca", required: true,
          choices: options.map((exercise) => [exercise.id, exercise.name]) }} value={value.exercise_id} />
        {itemFields.map((field) => <TrainingField key={field.name} field={{ ...field, name: prefix + field.name }} value={value[field.name]} />)}
        <div className="page-actions">
          {index > 0 && <button className="text-button" type="button" onClick={() => {
            const ordered = [...rows];
            [ordered[index - 1], ordered[index]] = [ordered[index], ordered[index - 1]];
            setRows(ordered);
          }}>Subir exercício {index + 1}</button>}
          <button className="text-button" type="button" onClick={() => setRows(rows.filter((row) => row.key !== key))}>
            Remover exercício {index + 1}
          </button>
        </div>
      </fieldset>;
    })}
    {options.length ? <button className="secondary" type="button" disabled={rows.length >= 50}
      onClick={() => setRows([...rows, { key: crypto.randomUUID(), value: { set_count: 3 } }])}>Adicionar exercício</button> :
      <p className="empty">Cadastre um exercício de musculação na Biblioteca.</p>}
  </div>;
}

export function StrengthForm({ session, initial, today, revision, refresh, cancel, saved, setBusy }: {
  session?: { id: string; version: number } & Partial<Record<(typeof sessionFields)[number]["name"], FieldValues[string]>>;
  initial?: StrengthItem[];
  today: string; revision: number; refresh: () => void;
  cancel: () => void; saved: () => void; setBusy: (busy: boolean) => void;
}) {
  const { catalog, failed } = useStrengthCatalog(revision);
  const writer = useTrainingWrite("ritmo_training", setBusy);
  const id = useRef<string | undefined>(undefined);
  const [usingTemplate, setUsingTemplate] = useState(false);
  const [error, setError] = useState("");
  const fields = session ? sessionFields : [sessionFields[0], ...scheduleFields, ...sessionFields.slice(1)];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!catalog || failed) return;
    const form = new FormData(event.currentTarget);
    let prescription;
    try {
      if (usingTemplate) {
        const [templateId, version] = String(form.get("template")).split(":");
        if (!catalog.templates.some((template) => template.id === templateId && template.version === Number(version))) {
          throw new Error("A ficha mudou. Selecione a versão atual.");
        }
        prescription = { strength_template: { id: templateId, version: Number(version) } };
      } else {
        const items = readStrengthItems(form);
        if (!items.length) throw new Error("Adicione pelo menos um exercício ou selecione uma ficha.");
        prescription = { strength_items: items };
      }
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    setError("");
    id.current ??= session?.id ?? crypto.randomUUID();
    const result = await writer.write({
      action: session ? "edit" : "create", session_id: id.current, expected_version: session?.version,
      data: { ...readTrainingFields(form, fields), ...(!session && { modality: "strength" }), ...prescription },
    });
    if (result) saved();
  }

  return <form onSubmit={submit}>
    <fieldset className="training-fieldset" disabled={writer.saving} aria-label="Prescrição de musculação">
      {fields.map((field) => <TrainingField key={field.name} field={field}
        value={field.name === "scheduled_on" ? today : field.name === "scheduled_time" ? null : session?.[field.name]} />)}
      {failed && <p className="error" role="alert">Não foi possível carregar a biblioteca.{" "}
        <button className="text-button" type="button" onClick={refresh}>Tentar novamente</button></p>}
      {!catalog && !failed && <p role="status">Carregando biblioteca…</p>}
      {catalog && <>
        {catalog.templates.length > 0 && <label>Prescrição
          <select value={usingTemplate ? "template" : "manual"} onChange={(event) => setUsingTemplate(event.target.value === "template")}>
            <option value="manual">Escolher exercícios</option>
            <option value="template">Usar ficha existente</option>
          </select>
        </label>}
        {usingTemplate && <TrainingField field={{ name: "template", label: "Ficha de musculação", required: true,
          choices: catalog.templates.map(({ id, version, name }) => [id + ":" + version, name + " · v" + version]) }} />}
        <fieldset className="training-fieldset" style={usingTemplate ? { display: "none" } : undefined} disabled={usingTemplate}>
          <StrengthItemFields exercises={catalog.exercises} initial={initial} />
        </fieldset>
      </>}
    </fieldset>
    {(error || writer.error) && <p className="error" role="alert">{error || writer.error}</p>}
    <div className="dialog-actions">
      <button className="secondary" type="button" onClick={cancel} disabled={writer.saving}>Cancelar</button>
      <button className="primary" disabled={writer.saving || !catalog || failed}>{writer.saving ? "Salvando…" : "Salvar prescrição"}</button>
    </div>
  </form>;
}

export function StrengthFacts({ values, fields }: { values: Record<string, unknown>; fields: Field[] }) {
  return <dl className="training-facts">{fields.map(({ name, label, choices }) => {
    const value = values[name];
    if (typeof value !== "number" && typeof value !== "boolean" && (typeof value !== "string" || !value)) return null;
    const text = choices?.find(([id]) => id === value)?.[1] ?? (typeof value === "boolean" ? (value ? "Sim" : "Não") : value);
    return <Fragment key={name}><dt>{label}</dt><dd>{text}</dd></Fragment>;
  })}</dl>;
}

export function StrengthPrescriptionDetail({ prescription }: { prescription: StrengthPrescription }) {
  return <>
    {prescription.session_version !== null && <p>Prescrição de musculação · Versão {prescription.session_version}</p>}
    {prescription.training_strength_items.map((item) => <details key={item.position}>
      <summary>{item.position}. {item.exercise_name} · {item.set_count} séries</summary>
      <StrengthFacts fields={itemFields} values={item} />
    </details>)}
  </>;
}

export function StrengthSetDetail({ row }: { row: StrengthSet }) {
  return <StrengthFacts fields={setFields} values={row} />;
}

export function readStrengthSets(form: FormData) {
  const sets = form.getAll("strength-set").map((key) => {
    const prefix = "set-" + key + "-";
    const row = readTrainingFields(form, setFields, prefix);
    checkLoad(row);
    return { ...row, position: Number(form.get(prefix + "position")), set_number: Number(row.set_number) };
  });
  if (sets.length > 500) throw new Error("Registre até 500 séries no treino.");
  if (new Set(sets.map(({ position, set_number }) => position + ":" + set_number)).size !== sets.length) {
    throw new Error("Use números de série diferentes dentro de cada exercício.");
  }
  return sets;
}

export function StrengthSetFields({ prescription, sets, busy }: {
  prescription: StrengthPrescription; sets: StrengthSet[]; busy: boolean;
}) {
  const [rows, setRows] = useState(() => sets.map((value) => ({
    key: value.position + "-" + value.set_number, position: value.position, value: value as FieldValues,
  })));
  return <fieldset className="training-fieldset" disabled={busy}>
    <legend>Séries realizadas</legend>
    {prescription.training_strength_items.map((item) => {
      const exerciseRows = rows.filter(({ position }) => position === item.position);
      return <details key={item.position}>
        <summary>{item.position}. {item.exercise_name} · {item.set_count} séries previstas</summary>
        <StrengthFacts fields={itemFields} values={item} />
        {exerciseRows.map(({ key, value }, index) => {
          const prefix = "set-" + key + "-";
          return <fieldset key={key}>
            <legend>Série registrada {index + 1}</legend>
            <input type="hidden" name="strength-set" value={key} />
            <input type="hidden" name={prefix + "position"} value={item.position} />
            {setFields.map((field) => <TrainingField key={field.name} field={{ ...field, name: prefix + field.name }} value={value[field.name]} />)}
            <button className="text-button" type="button" onClick={() => setRows(rows.filter((row) => row.key !== key))}>
              Remover série {index + 1}
            </button>
          </fieldset>;
        })}
        <button className="secondary" type="button" disabled={rows.length >= 500 || exerciseRows.length >= 100}
          onClick={(event) => {
            const fields = new FormData(event.currentTarget.form!);
            const numbers = new Set(exerciseRows.map(({ key }) => Number(fields.get("set-" + key + "-set_number"))));
            let next = 1;
            while (numbers.has(next)) next++;
            setRows([...rows, { key: crypto.randomUUID(), position: item.position,
              value: { set_number: next, kind: "work", completed: true } }]);
          }}>Adicionar série</button>
      </details>;
    })}
  </fieldset>;
}
