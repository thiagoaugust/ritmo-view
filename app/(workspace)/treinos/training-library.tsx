import { useEffect, useState, type FormEvent } from "react";
import { asDate } from "../../agenda.mjs";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { modalities } from "./training-calendar";
import { readTrainingFields, TrainingField, useTrainingWrite } from "./training-fields";
import {
  exerciseFields, readStrengthItems, strengtheningCategories, strengthPrescriptionColumns, strengthSideLabel, StrengthFacts, StrengthItemFields,
  StrengthPrescriptionDetail, StrengthSetDetail, useStrengthCatalog,
  type Exercise, type StrengthItem, type StrengthModality, type StrengthPrescription, type StrengthSet, type StrengthTemplate,
} from "./training-strength";

type Editor =
  | { kind: "exercise"; id: string; exercise?: Exercise }
  | { kind: "template"; id: string; modality: StrengthModality; template?: StrengthTemplate };
type Selection = (Editor | { kind: "history"; exercise: Exercise }) & { trigger: HTMLButtonElement };

export function TrainingLibrary({ revision, refresh }: { revision: number; refresh: () => void }) {
  const { catalog, failed } = useStrengthCatalog(revision);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  function close() {
    setSelection(null);
    requestAnimationFrame(() => selection?.trigger.focus());
  }

  return <>
    {notice && <p className="notice" role="status">{notice}</p>}
    {failed && <p className="load-error" role="alert">Não foi possível atualizar a biblioteca.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button></p>}
    {!catalog && !failed && <p role="status">Carregando biblioteca…</p>}
    {catalog && <>
      <section className="section" aria-label="Biblioteca de exercícios">
        <h2 className="section-heading">Exercícios</h2>
        <button className="primary" disabled={failed}
          onClick={(event) => setSelection({ kind: "exercise", id: crypto.randomUUID(), trigger: event.currentTarget })}>
          Novo exercício
        </button>
        {catalog.exercises.length ? catalog.exercises.map((exercise) => <details key={exercise.id}>
          <summary>{exercise.name}</summary>
          <p>{exercise.modalities.map((mode) => modalities[mode]).join(" · ")}</p>
          <StrengthFacts values={exercise} fields={exerciseFields.filter(({ name }) => name !== "name" && name !== "media_url")} />
          {exercise.strengthening_categories?.length > 0 && <p>
            {strengtheningCategories.filter(([id]) => exercise.strengthening_categories.includes(id)).map(([, label]) => label).join(" · ")}
          </p>}
          {exercise.media_url && <p><a href={exercise.media_url} target="_blank" rel="noreferrer">Abrir mídia</a></p>}
          <div className="page-actions">
            <button className="secondary" disabled={failed} onClick={(event) =>
              setSelection({ kind: "exercise", id: exercise.id, exercise, trigger: event.currentTarget })}>Editar exercício</button>
            <button className="secondary" onClick={(event) =>
              setSelection({ kind: "history", exercise, trigger: event.currentTarget })}>Histórico de séries</button>
          </div>
        </details>) : <p className="empty">Nenhum exercício cadastrado.</p>}
      </section>
      <section className="section" aria-label="Fichas de treino">
        <h2 className="section-heading">Fichas de treino</h2>
        <div className="page-actions">
          <button className="primary" disabled={failed} onClick={(event) => setSelection({
            kind: "template", id: crypto.randomUUID(), modality: "strength", trigger: event.currentTarget,
          })}>Nova ficha de musculação</button>
          <button className="primary" disabled={failed} onClick={(event) => setSelection({
            kind: "template", id: crypto.randomUUID(), modality: "running_strength", trigger: event.currentTarget,
          })}>Nova ficha de fortalecimento</button>
        </div>
        {catalog.templates.length ? <ul className="tasks">{catalog.templates.map((template) => <li className="task" key={template.id}>
          <div className="task-main">{template.name}<div className="task-details">
            <span>{modalities[template.modality]}</span><span>Versão {template.version}</span>
          </div></div>
          <button className="text-button" disabled={failed} aria-label={"Editar ficha " + template.name}
            onClick={(event) => setSelection({
              kind: "template", id: template.id, modality: template.modality, template, trigger: event.currentTarget,
            })}>Editar ficha</button>
        </li>)}</ul> : <p className="empty">Nenhuma ficha cadastrada.</p>}
      </section>
      {selection?.kind === "history" && <Modal title={"Histórico de " + selection.exercise.name} close={close}>
        <StrengthHistory exerciseId={selection.exercise.id} revision={revision} refresh={refresh} />
      </Modal>}
      {selection && selection.kind !== "history" && <Modal close={close} busy={busy} title={selection.kind === "exercise"
        ? (selection.exercise ? "Editar exercício" : "Novo exercício") : (selection.template ? "Editar ficha" : "Nova ficha")}>
        <CatalogForm editor={selection} exercises={catalog.exercises} cancel={close} setBusy={setBusy} saved={() => {
          setNotice(selection.kind === "exercise" ? "Exercício salvo." : "Ficha salva.");
          close();
          refresh();
        }} />
      </Modal>}
    </>}
  </>;
}

function CatalogForm({ editor, exercises, cancel, saved, setBusy }: {
  editor: Editor; exercises: Exercise[]; cancel: () => void; saved: () => void; setBusy: (busy: boolean) => void;
}) {
  const exercise = editor.kind === "exercise" ? editor.exercise : undefined;
  const template = editor.kind === "template" ? editor.template : undefined;
  const [items, setItems] = useState<StrengthItem[] | undefined>(template ? undefined : []);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const writer = useTrainingWrite("ritmo_save_strength_catalog", setBusy);

  useEffect(() => {
    if (!template) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await supabase!.from("training_strength_prescriptions").select(strengthPrescriptionColumns)
          .eq("template_id", template.id).eq("template_version", template.version).is("session_id", null)
          .order("position", { referencedTable: "training_strength_items" }).abortSignal(controller.signal)
          .single().overrideTypes<StrengthPrescription, { merge: false }>();
        if (controller.signal.aborted) return;
        if (error) throw error;
        setItems(data.training_strength_items);
        setLoadError(false);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    })();
    return () => controller.abort();
  }, [template, attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    let data;
    try {
      if (editor.kind === "exercise") {
        const values = readTrainingFields(form, exerciseFields);
        const selected = form.getAll("modalities");
        if (!selected.length) throw new Error("Selecione pelo menos uma modalidade.");
        if (values.media_url && !/^https?:\/\//.test(String(values.media_url))) throw new Error("Use um link http ou https.");
        data = { ...values, modalities: selected, strengthening_categories: form.getAll("strengthening_categories") };
      } else {
        if (!items) return;
        const values = readStrengthItems(form, editor.modality);
        if (!values.length) throw new Error("Adicione pelo menos um exercício à ficha.");
        data = { name: String(form.get("name")).trim(), modality: editor.modality, items: values };
      }
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    setError("");
    const result = await writer.write({ kind: editor.kind, item_id: editor.id,
      expected_version: exercise?.version ?? template?.version ?? 0, data });
    if (result) saved();
  }

  return <form onSubmit={submit}>
    <fieldset className="training-fieldset" disabled={writer.saving} aria-label={editor.kind === "exercise" ? "Exercício" : "Ficha"}>
      {editor.kind === "exercise" ? <>
        {exerciseFields.map((field) => <TrainingField key={field.name} field={field} value={exercise?.[field.name]} />)}
        <fieldset>
          <legend>Modalidades</legend>
          {(Object.keys(modalities) as (keyof typeof modalities)[]).map((id) => <label key={id}>
            <span><input type="checkbox" name="modalities" value={id} defaultChecked={exercise?.modalities.includes(id) ?? id === "strength"} /> {modalities[id]}</span>
          </label>)}
        </fieldset>
        <fieldset>
          <legend>Categorias de fortalecimento</legend>
          {strengtheningCategories.map(([id, label]) => <label key={id}>
            <span><input type="checkbox" name="strengthening_categories" value={id}
              defaultChecked={exercise?.strengthening_categories?.includes(id)} /> {label}</span>
          </label>)}
        </fieldset>
      </> : <>
        <TrainingField field={exerciseFields[0]} value={template?.name} />
        {loadError && <p className="error" role="alert">Não foi possível carregar a ficha.{" "}
          <button className="text-button" type="button" onClick={() => setAttempt((value) => value + 1)}>Tentar novamente</button></p>}
        {!items && !loadError && <p role="status">Carregando ficha…</p>}
        {items && <StrengthItemFields exercises={exercises} initial={items} modality={editor.modality} />}
      </>}
    </fieldset>
    {(error || writer.error) && <p className="error" role="alert">{error || writer.error}</p>}
    <div className="dialog-actions">
      <button className="secondary" type="button" disabled={writer.saving} onClick={cancel}>Cancelar</button>
      <button className="primary" disabled={writer.saving || !items}>{writer.saving ? "Salvando…" : "Salvar"}</button>
    </div>
  </form>;
}

type HistoryRow = StrengthSet & {
  session_id: string; session_name: string; performed_on: string; prescription_version: number; prescription: StrengthItem;
  modality: StrengthModality;
};
const shortDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });

export function StrengthHistory({ exerciseId, revision, refresh }: { exerciseId: string; revision: number; refresh: () => void }) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<{ page: number; rows: HistoryRow[] }>();
  const [failed, setFailed] = useState(false);
  const rows = result?.page === page ? result.rows : undefined;
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc("ritmo_strength_history", { exercise_id: exerciseId, page_offset: page * 50 })
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !Array.isArray(data)) throw new Error();
        setResult({ page, rows: data as HistoryRow[] });
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();
    return () => controller.abort();
  }, [exerciseId, page, revision]);

  return <>
    {failed && <p className="error" role="alert">Não foi possível atualizar o histórico.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button></p>}
    {!rows && !failed && <p role="status">Carregando histórico…</p>}
    {rows?.length === 0 && <p className="empty">Nenhuma série encontrada.</p>}
    {rows?.map((row) => <details key={[row.session_id, row.prescription.position, row.set_number, row.side].join("-")}>
      <summary>{[
        shortDate.format(asDate(row.performed_on)), row.session_name, "Exercício " + row.prescription.position,
        "Série " + row.set_number, strengthSideLabel(row.side),
      ].filter(Boolean).join(" · ")}</summary>
      <StrengthSetDetail row={row} modality={row.modality} />
      <StrengthPrescriptionDetail modality={row.modality}
        prescription={{ session_version: row.prescription_version, training_strength_items: [row.prescription] }} />
    </details>)}
    {(page > 0 || rows?.length === 50) && <div className="dialog-actions">
      <button className="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Anteriores</button>
      <button className="secondary" disabled={rows?.length !== 50 || failed} onClick={() => setPage(page + 1)}>Próximas</button>
    </div>}
  </>;
}
