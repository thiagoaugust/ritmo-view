import { useEffect, useState, type FormEvent } from "react";
import { firstDate, lastDate } from "../../agenda.mjs";
import { supabase } from "../supabase";
import { readTrainingFields, TrainingField, useTrainingWrite, type Field, type FieldValues } from "./training-fields";

const vigencia: Field = { name: "effective_on", label: "Vigente a partir de", type: "date", min: firstDate, max: lastDate, required: true };

const scalarGroups: { name: string; fields: Field[] }[] = [
  { name: "Dados pessoais", fields: [
    vigencia,
    { name: "birth_on", label: "Nascimento", type: "date", min: firstDate, max: lastDate },
    { name: "sex", label: "Sexo informado", max: 80 },
    { name: "weight_kg", label: "Peso (kg)", type: "number", min: 0, max: 1000, step: "any" },
    { name: "height_cm", label: "Altura (cm)", type: "number", min: 0, max: 300, step: "any" },
    { name: "injuries", label: "Lesões", type: "textarea" },
    { name: "restrictions", label: "Restrições", type: "textarea" },
    { name: "limitations", label: "Limitações atuais", type: "textarea" },
  ] },
  { name: "Corrida", fields: [
    { name: "running_experience", label: "Experiência em corrida", type: "textarea" },
    { name: "usual_weekly_km", label: "Volume habitual (km/semana)", type: "number", min: 0, max: 1000, step: "any" },
    { name: "easy_pace_seconds", label: "Pace confortável (s/km)", type: "number", min: 1, max: 7200 },
    { name: "max_hr", label: "FC máxima (bpm)", type: "number", min: 1, max: 300 },
    { name: "resting_hr", label: "FC de repouso (bpm)", type: "number", min: 1, max: 300 },
    { name: "threshold_hr", label: "FC de limiar (bpm)", type: "number", min: 1, max: 300 },
    { name: "threshold_pace_seconds", label: "Pace de limiar (s/km)", type: "number", min: 1, max: 7200 },
    { name: "vo2_max", label: "VO₂ máx. (ml/kg/min)", type: "number", min: 0, max: 150, step: "any" },
  ] },
  { name: "Musculação", fields: [
    { name: "strength_experience", label: "Experiência em musculação", type: "textarea" },
    { name: "strength_goals", label: "Objetivos de musculação", type: "textarea" },
    { name: "known_exercises", label: "Exercícios conhecidos", type: "textarea" },
    { name: "strength_equipment", label: "Equipamentos de musculação", type: "textarea" },
    { name: "strength_restrictions", label: "Restrições de musculação", type: "textarea" },
    { name: "preferred_split", label: "Divisão preferida", type: "textarea" },
  ] },
  { name: "Fortalecimento para corrida", fields: [
    { name: "strengthening_difficulties", label: "Dificuldades", type: "textarea" },
    { name: "mobility", label: "Mobilidade", type: "textarea" },
    { name: "asymmetries", label: "Assimetrias", type: "textarea" },
    { name: "focus_areas", label: "Regiões de atenção", type: "textarea" },
    { name: "strengthening_equipment", label: "Equipamentos de fortalecimento", type: "textarea" },
  ] },
];

const lists: Record<string, { title: string; group: string; fields: Field[] }> = {
  records: { title: "Recordes", group: "Corrida", fields: [
    { name: "distance_m", label: "Distância (m)", type: "number", min: 1, max: 1000000, required: true },
    { name: "time_seconds", label: "Tempo (s)", type: "number", min: 1, max: 604800, required: true },
  ] },
  zones: { title: "Zonas", group: "Corrida", fields: [
    { name: "name", label: "Nome da zona", max: 80, required: true },
    { name: "unit", label: "Unidade", choices: [["bpm", "FC (bpm)"], ["seconds_per_km", "Pace (s/km)"]], required: true },
    { name: "min", label: "Mínimo", type: "number", min: 1, max: 7200, required: true },
    { name: "max", label: "Máximo", type: "number", min: 1, max: 7200, required: true },
  ] },
  reference_loads: { title: "Cargas de referência", group: "Musculação", fields: [
    { name: "exercise", label: "Exercício", max: 160, required: true },
    { name: "kg", label: "Carga (kg)", type: "number", min: 0, max: 2000, step: "any", required: true },
    { name: "reps", label: "Repetições", type: "number", min: 1, max: 1000, required: true },
  ] },
};

type Profile = Record<string, FieldValues[string] | FieldValues[]> & { version: number; effective_on: string; origin: string };
type ProfileData = { latest_version: number; profile: Profile | null; versions: Pick<Profile, "version" | "effective_on" | "origin">[] };

export function TrainingProfile({ today, revision, refresh }: { today: string; revision: number; refresh: () => void }) {
  const [requested, setRequested] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<{ requested: number | null; data: ProfileData }>();
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  const data = loaded?.requested === requested ? loaded.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const result = await supabase!.rpc("ritmo_training_profile", { profile_version: requested }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      setFailed(Boolean(result.error));
      if (!result.error) setLoaded({ requested, data: result.data as ProfileData });
    })();
    return () => controller.abort();
  }, [requested, revision]);

  const profile = data?.profile ?? null;
  const editing = data && (data.latest_version === 0 || profile?.version === data.latest_version);
  return <section className="section" aria-labelledby="training-profile-heading">
    <h2 id="training-profile-heading" className="section-heading">Perfil esportivo</h2>
    {notice && <p className="notice" role="status">{notice}</p>}
    {failed && <p className="error" role="alert">Não foi possível consultar o perfil esportivo.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button></p>}
    {!data && !failed && <p role="status">Carregando perfil…</p>}
    {data && <>
      {data.latest_version > 0 && <form className="page-actions" onSubmit={(event) => {
        event.preventDefault();
        setRequested(Number(new FormData(event.currentTarget).get("version")));
      }}>
        <label>Versão para consulta<input name="version" type="number" min={1} max={data.latest_version} list="profile-versions" required /></label>
        <datalist id="profile-versions">{data.versions.map((item) => <option key={item.version} value={item.version} label={item.effective_on} />)}</datalist>
        <button className="secondary">Consultar versão</button>
        <button className="secondary" type="button" onClick={() => setRequested(null)}>Ver perfil vigente</button>
        <button className="secondary" type="button" onClick={() => setRequested(data.latest_version)}>Ver versão mais recente</button>
      </form>}
      {profile && <p className="date-caption">Versão {profile.version} · {profile.origin === "codex" ? "Codex" : "Interface"}</p>}
      {!profile && !editing && <p className="empty">Nenhum perfil encontrado para esta consulta.</p>}
      {(profile || editing) && <ProfileForm key={`${profile?.version ?? 0}-${editing}`} profile={profile}
        expectedVersion={data.latest_version} editing={Boolean(editing)} today={today} reload={() => { setLoaded(undefined); refresh(); }}
        saved={(version) => { setNotice(`Versão ${version} salva.`); setLoaded(undefined); setRequested(version); refresh(); }} />}
    </>}
  </section>;
}

function ProfileForm({ profile, expectedVersion, editing, today, reload, saved }: {
  profile: Profile | null; expectedVersion: number; editing: boolean; today: string; reload: () => void; saved: (version: number) => void;
}) {
  const writer = useTrainingWrite("ritmo_save_training_profile");
  const [rows, setRows] = useState<Record<string, { id: string; value: FieldValues }[]>>(() =>
    Object.fromEntries(Object.keys(lists).map((name) => {
      const list = profile?.[name];
      return [name, Array.isArray(list) ? list.map((value, index) => ({ id: String(index), value })) : []];
    })));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = readTrainingFields(form, scalarGroups.flatMap((group) => group.fields));
    const entries = Object.fromEntries(Object.entries(rows).map(([key, items]) => [key, items.length ? items.map(({ id }) =>
      readTrainingFields(form, lists[key].fields, `${id}-${key}-`)) : null]));
    const data = { ...fields, ...entries };
    const result = await writer.write({ expected_version: expectedVersion, data });
    if (result) saved(result.version);
  }

  return <form onSubmit={submit} onInvalidCapture={(event) => {
    const panel = (event.target as Element).closest("details");
    if (panel) panel.open = true;
  }}>
    {scalarGroups.map(({ name, fields }, index) => <details className="section" key={name} open={index === 0 || undefined}>
      <summary>{name}</summary>
      <fieldset className="training-fieldset" disabled={!editing || writer.saving} aria-label={name}>
        {fields.map((field) => {
          const value = profile?.[field.name];
          return <TrainingField key={field.name} field={field} value={Array.isArray(value) ? null : value ?? (field === vigencia ? today : null)} />;
        })}
        {Object.entries(lists).filter(([, list]) => list.group === name).map(([key, list]) => <div key={key}>
          <h3>{list.title}</h3>
          {rows[key].map(({ id, value }, row) => <fieldset key={id}>
            <legend>{list.title} · {row + 1}</legend>
            {list.fields.map((field) => <TrainingField key={field.name} field={{ ...field, name: `${id}-${key}-${field.name}` }} value={value[field.name]} />)}
            {editing && <button type="button" className="text-button" onClick={() => setRows((current) => ({ ...current,
              [key]: current[key].filter((item) => item.id !== id),
            }))}>Remover</button>}
          </fieldset>)}
          {editing && <button className="secondary" type="button" disabled={rows[key].length >= 50}
            onClick={() => setRows((current) => ({ ...current, [key]: [...current[key], { id: crypto.randomUUID(), value: {} }] }))}>
            Adicionar em {list.title.toLowerCase()}
          </button>}
        </div>)}
      </fieldset>
    </details>)}
    {writer.error && <p className="error" role="alert">{writer.error}</p>}
    {editing && <div className="page-actions">
      <button className="primary" disabled={writer.saving}>{writer.saving ? "Salvando…" : "Salvar nova versão"}</button>
      {writer.error && <button className="secondary" type="button" onClick={reload} disabled={writer.saving}>Recarregar do servidor</button>}
    </div>}
  </form>;
}
