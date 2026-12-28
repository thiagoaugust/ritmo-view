import { Fragment, useRef, useState, type FormEvent } from "react";
import { firstDate, lastDate } from "../../agenda.mjs";
import { readTrainingFields, TrainingField, useTrainingWrite, type Field, type FieldValues } from "./training-fields";

const runningTypes = {
  recovery: "Regenerativo", easy: "Rodagem leve", moderate: "Rodagem moderada",
  long: "Longão", interval: "Intervalado", fartlek: "Fartlek", progression: "Progressivo",
  threshold: "Limiar", hills: "Subida", drills: "Educativos", test: "Teste", race: "Competição",
};
const blockTypes = {
  warmup: "Aquecimento", work: "Parte principal", recovery: "Recuperação", cooldown: "Desaquecimento", drill: "Educativo",
};
type Block = FieldValues & { kind: keyof typeof blockTypes; repetitions?: number };
export type RunningPrescription = {
  running_type: keyof typeof runningTypes | null;
  running_blocks: Block[] | null;
};
type Metrics = Partial<Record<(typeof metricSpecs)[number]["name"], number>> & { zone_seconds?: Record<string, number> };
type RepetitionResult = { repetition: number; metrics?: Metrics };
type BlockResult = { block: number; metrics?: Metrics; repetitions?: RepetitionResult[] };
export type RunningResults = { overall?: Metrics; blocks?: BlockResult[] };

const blockFields: Field[] = [
  { name: "kind", label: "Tipo de bloco", choices: Object.entries(blockTypes), required: true },
  { name: "distance_m", label: "Distância (m)", type: "number", min: 1, max: 1000000, step: "any" },
  { name: "duration_seconds", label: "Duração (s)", type: "number", min: 1, max: 604800 },
  { name: "repetitions", label: "Repetições", type: "number", min: 1, max: 100 },
  { name: "pace_min_seconds", label: "Pace mínimo (s/km)", type: "number", min: 1, max: 7200 },
  { name: "pace_max_seconds", label: "Pace máximo (s/km)", type: "number", min: 1, max: 7200 },
  { name: "target_hr", label: "FC-alvo (bpm)", type: "number", min: 1, max: 300 },
  { name: "zone", label: "Zona", max: 80 },
  { name: "recovery_seconds", label: "Recuperação entre repetições (s)", type: "number", min: 0, max: 604800 },
  { name: "pse", label: "PSE", type: "number", min: 0, max: 10, step: "any" },
  { name: "instructions", label: "Instruções", type: "textarea" },
];
const metricSpecs = [
  { name: "distance_m", label: "Distância (m)", max: 1000000 },
  { name: "time_seconds", label: "Tempo (s)", max: 604800 },
  { name: "pace_seconds", label: "Pace (s/km)", max: 7200 },
  { name: "hr", label: "FC (bpm)", max: 300 },
  { name: "cadence_spm", label: "Cadência (passos/min)", max: 400 },
  { name: "power_w", label: "Potência (W)", max: 3000 },
  { name: "ascent_m", label: "Ganho de elevação (m)", max: 100000 },
  { name: "descent_m", label: "Perda de elevação (m)", max: 100000 },
] as const;
const metricFields = metricSpecs.map((field) => ({ ...field, type: "number" as const, min: 0, step: "any" }));
const sessionFields = [
  { name: "name", label: "Nome", max: 160, required: true },
  { name: "planned_duration_minutes", label: "Duração prevista (min)", type: "number", min: 0, max: 10080 },
  { name: "planned_pse", label: "PSE prevista", type: "number", min: 0, max: 10, step: "any" },
  { name: "objective", label: "Objetivo", type: "textarea" },
  { name: "instructions", label: "Orientações", type: "textarea" },
  { name: "justification", label: "Justificativa", type: "textarea" },
  { name: "notes", label: "Observações", type: "textarea" },
] as const satisfies Field[];
const scheduleFields = [
  { name: "scheduled_on", label: "Data planejada", type: "date", min: firstDate, max: lastDate, required: true },
  { name: "scheduled_time", label: "Hora planejada", type: "time" },
] as const satisfies Field[];
const format = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 20 });

export function RunningForm({ session, today, cancel, saved, setBusy }: {
  session?: RunningPrescription & { id: string; version: number } &
    Partial<Record<(typeof sessionFields)[number]["name"], FieldValues[string]>>;
  today: string; cancel: () => void; saved: () => void; setBusy: (busy: boolean) => void;
}) {
  const writer = useTrainingWrite("ritmo_training", setBusy);
  const newId = useRef<string | undefined>(undefined);
  const [blocks, setBlocks] = useState(() => (session?.running_blocks ?? [])
    .map((value, index) => ({ id: String(index), value: value as FieldValues })));
  const [error, setError] = useState("");
  const fields = session ? sessionFields : [sessionFields[0], ...scheduleFields, ...sessionFields.slice(1)];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const runningBlocks = blocks.map(({ id }) => readTrainingFields(form, blockFields, `block-${id}-`));
    for (const block of runningBlocks) {
      const min = block.pace_min_seconds as number | null;
      const max = block.pace_max_seconds as number | null;
      if ((min === null) !== (max === null) || (min !== null && max !== null && min > max)) {
        setError("Preencha os dois limites de pace do bloco, do menor para o maior.");
        return;
      }
    }
    setError("");
    const data = {
      ...readTrainingFields(form, fields),
      ...(!session && { modality: "running" }),
      running_type: form.get("running_type") || null,
      running_blocks: runningBlocks.length ? runningBlocks : null,
    };
    newId.current ??= session?.id ?? crypto.randomUUID();
    const result = await writer.write({
      action: session ? "edit" : "create", session_id: newId.current, expected_version: session?.version, data,
    });
    if (result) saved();
  }

  return <form onSubmit={submit}>
    <fieldset className="training-fieldset" disabled={writer.saving} aria-label="Prescrição da corrida">
      {fields.map((field) => <TrainingField key={field.name} field={field}
        value={field.name === "scheduled_on" ? today : field.name === "scheduled_time" ? null : session?.[field.name]} />)}
      <TrainingField field={{ name: "running_type", label: "Tipo de corrida", choices: Object.entries(runningTypes),
        required: !session || blocks.length > 0 }} value={session?.running_type} />
      <div>
        <h3>Blocos prescritos</h3>
        {blocks.map(({ id, value }, index) => <fieldset key={id}>
          <legend>Bloco {index + 1}</legend>
          {blockFields.map((field) => <TrainingField key={field.name} field={{ ...field, name: `block-${id}-${field.name}` }}
            value={value[field.name]} />)}
          <div className="page-actions">
            {index > 0 && <button type="button" className="text-button" onClick={() => {
              const ordered = [...blocks];
              [ordered[index - 1], ordered[index]] = [ordered[index], ordered[index - 1]];
              setBlocks(ordered);
            }}>Subir bloco {index + 1}</button>}
            <button type="button" className="text-button" onClick={() => setBlocks(blocks.filter((item) => item.id !== id))}>
              Remover bloco {index + 1}
            </button>
          </div>
        </fieldset>)}
        <button type="button" className="secondary" disabled={blocks.length >= 50}
          onClick={() => setBlocks([...blocks, { id: crypto.randomUUID(), value: {} }])}>Adicionar bloco</button>
      </div>
    </fieldset>
    {(error || writer.error) && <p className="error" role="alert">{error || writer.error}</p>}
    <div className="dialog-actions">
      <button type="button" className="secondary" onClick={cancel} disabled={writer.saving}>Cancelar</button>
      <button className="primary" disabled={writer.saving}>{writer.saving ? "Salvando…" : "Salvar prescrição"}</button>
    </div>
  </form>;
}

function Facts({ fields, values }: { fields: Field[]; values: Record<string, string | boolean | number | null | undefined> }) {
  return <dl className="training-facts">
    {fields.map(({ name, label }) => {
      const value = values[name];
      return value != null && <Fragment key={name}>
        <dt>{label}</dt><dd>{typeof value === "number" ? format.format(value) : value}</dd>
      </Fragment>;
    })}
  </dl>;
}

export function RunningPrescriptionDetail({ session }: { session: RunningPrescription }) {
  if (!session.running_type) return null;
  return <>
    <p>Tipo de corrida · {runningTypes[session.running_type]}</p>
    {session.running_blocks?.map((block, index) => <section key={index}>
      <h4>Bloco {index + 1} · {blockTypes[block.kind]}</h4>
      <Facts fields={blockFields.slice(1)} values={{ ...block, repetitions: block.repetitions ?? 1 }} />
    </section>)}
  </>;
}

function readMetrics(form: FormData, prefix: string): Metrics {
  const fields = Object.fromEntries(Object.entries(readTrainingFields(form, metricFields, prefix))
    .filter(([, value]) => value !== null)) as Metrics;
  const zones = form.getAll(prefix + "zone").map((name) => String(name).trim());
  if (zones.some((name) => !name) || new Set(zones).size !== zones.length) {
    throw new Error("Informe nomes de zonas distintos em cada conjunto de métricas.");
  }
  const seconds = form.getAll(prefix + "seconds");
  if (zones.length) fields.zone_seconds = Object.fromEntries(zones.map((name, index) => [name, Number(seconds[index])]));
  return fields;
}

export function readRunningResults(form: FormData, prescribed: Block[]): RunningResults {
  const overall = readMetrics(form, "overall-");
  const blocks = prescribed.flatMap((_, index) => {
    const block = index + 1;
    const prefix = `block-${block}-`;
    const metrics = readMetrics(form, prefix);
    const repetitions = form.getAll(prefix + "repetition").map((value) => {
      const repetition = Number(value);
      return { repetition, metrics: readMetrics(form, `${prefix}repeat-${repetition}-`) };
    });
    return form.has(prefix + "performed") || Object.keys(metrics).length || repetitions.length
      ? [{ block, metrics, repetitions }] : [];
  });
  return { overall, blocks };
}

function MetricFields({ prefix, metrics }: { prefix: string; metrics?: Metrics }) {
  const [zones, setZones] = useState(() => Object.entries(metrics?.zone_seconds ?? {}).map(([name, seconds], index) =>
    ({ id: String(index), name, seconds: seconds as number | undefined })));
  return <>
    {metricFields.map((field) => <TrainingField key={field.name} field={{ ...field, name: prefix + field.name }}
      value={metrics?.[field.name]} />)}
    {zones.map(({ id, name, seconds }, index) => <fieldset key={id}>
      <legend>Zona {index + 1}</legend>
      <TrainingField field={{ name: prefix + "zone", label: "Nome da zona", max: 80, required: true }} value={name} />
      <TrainingField field={{ name: prefix + "seconds", label: "Tempo na zona (s)", type: "number", min: 0, max: 604800,
        step: "any", required: true }} value={seconds} />
      <button type="button" className="text-button" onClick={() => setZones(zones.filter((item) => item.id !== id))}>
        Remover zona {index + 1}
      </button>
    </fieldset>)}
    <button type="button" className="secondary" disabled={zones.length >= 50}
      onClick={() => setZones([...zones, { id: crypto.randomUUID(), name: "", seconds: undefined }])}>Adicionar tempo em zona</button>
  </>;
}

function ResultBlockFields({ block, prescribed, result }: { block: number; prescribed: Block; result?: BlockResult }) {
  const prefix = `block-${block}-`;
  const [repetitions, setRepetitions] = useState(() => (result?.repetitions ?? []).map(({ repetition }) => repetition));
  const remaining = Array.from({ length: prescribed.repetitions ?? 1 }, (_, index) => index + 1)
    .filter((number) => !repetitions.includes(number));
  return <details>
    <summary>Bloco {block} · {blockTypes[prescribed.kind]}</summary>
    <fieldset className="training-fieldset" aria-label={`Resultado do bloco ${block}`}>
      <TrainingField field={{ name: prefix + "performed", label: "Registrar bloco realizado", type: "checkbox" }} value={Boolean(result)} />
      <MetricFields prefix={prefix} metrics={result?.metrics} />
      {repetitions.map((repetition) => <fieldset key={repetition}>
        <legend>Repetição {repetition}</legend>
        <input type="hidden" name={prefix + "repetition"} value={repetition} />
        <MetricFields prefix={`${prefix}repeat-${repetition}-`}
          metrics={result?.repetitions?.find((item) => item.repetition === repetition)?.metrics} />
        <button type="button" className="text-button" onClick={() => setRepetitions(repetitions.filter((item) => item !== repetition))}>
          Remover repetição {repetition}
        </button>
      </fieldset>)}
      {remaining.length > 0 && <label>Adicionar repetição realizada<select value=""
        onChange={(event) => setRepetitions([...repetitions, Number(event.target.value)].sort((a, b) => a - b))}>
        <option value="" disabled>Selecione</option>
        {remaining.map((number) => <option key={number} value={number}>{number}</option>)}
      </select></label>}
    </fieldset>
  </details>;
}

export function RunningResultFields({ session, result, busy }: { session: RunningPrescription; result?: RunningResults | null; busy: boolean }) {
  return <fieldset className="training-fieldset" disabled={busy} aria-label="Resultados de corrida">
    <details>
      <summary>Resultado geral da corrida</summary>
      <div className="training-fieldset"><MetricFields prefix="overall-" metrics={result?.overall} /></div>
    </details>
    {session.running_blocks?.map((prescribed, index) => <ResultBlockFields key={index} block={index + 1} prescribed={prescribed}
      result={result?.blocks?.find(({ block }) => block === index + 1)} />)}
  </fieldset>;
}

function MetricFacts({ metrics }: { metrics?: Metrics }) {
  if (!metrics || !Object.keys(metrics).length) return <p className="date-caption">Sem métricas informadas.</p>;
  const { zone_seconds, ...values } = metrics;
  return <>
    <Facts fields={metricFields} values={values} />
    {zone_seconds && <dl className="training-facts">{Object.entries(zone_seconds).map(([name, seconds]) =>
      <Fragment key={name}><dt>Zona {name}</dt><dd>{format.format(seconds)} s</dd></Fragment>
    )}</dl>}
  </>;
}

export function RunningResultsDetail({ result, version }: { result: RunningResults | null; version: number | null }) {
  return <>
    {version !== null && <p className="date-caption">Versão da prescrição · {version}</p>}
    {result?.overall && Object.keys(result.overall).length > 0 && <section>
      <h4>Resultado geral da corrida</h4><MetricFacts metrics={result.overall} />
    </section>}
    {result?.blocks?.map(({ block, metrics, repetitions }) => <section key={block}>
      <h4>Resultado do bloco {block}</h4>
      <MetricFacts metrics={metrics} />
      {repetitions?.map(({ repetition, metrics: values }) => <section key={repetition}>
        <h5>Repetição {repetition}</h5><MetricFacts metrics={values} />
      </section>)}
    </section>)}
  </>;
}
