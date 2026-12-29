import { useRef, useState } from "react";
import { firstDate, lastDate } from "../../agenda.mjs";
import { supabase } from "../supabase";

type Choice = [value: string | number, label: string];
export type Field = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "date" | "time" | "checkbox" | "url";
  choices?: Choice[];
  required?: boolean;
  min?: number | string;
  max?: number | string;
  step?: string;
};

export type FieldValues = Record<string, string | number | boolean | null>;

export const sessionFields = [
  { name: "name", label: "Nome", max: 160, required: true },
  { name: "planned_duration_minutes", label: "Duração prevista (min)", type: "number", min: 0, max: 10080 },
  { name: "planned_pse", label: "PSE prevista", type: "number", min: 0, max: 10, step: "any" },
  { name: "objective", label: "Objetivo", type: "textarea" },
  { name: "instructions", label: "Orientações", type: "textarea" },
  { name: "justification", label: "Justificativa", type: "textarea" },
  { name: "notes", label: "Observações", type: "textarea" },
] as const satisfies Field[];
export const scheduleFields = [
  { name: "scheduled_on", label: "Data planejada", type: "date", min: firstDate, max: lastDate, required: true },
  { name: "scheduled_time", label: "Hora planejada", type: "time" },
] as const satisfies Field[];

export function TrainingField({ field, value }: { field: Field; value?: FieldValues[string] }) {
  const { name, label, type = "text", choices, required, min, max, step } = field;
  const initial = typeof value === "boolean" ? "" : value ?? "";
  return <label>
    {type !== "checkbox" && label}
    {choices ? <select name={name} defaultValue={initial} required={required}>
      <option value="">Selecione</option>
      {choices.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
    </select> : type === "textarea" ? <textarea name={name} defaultValue={initial} maxLength={4000} required={required} /> :
      type === "checkbox" ? <span><input name={name} type="checkbox" defaultChecked={value === true} /> {label}</span> :
        <input name={name} type={type} defaultValue={initial}
          min={min} max={max} step={type === "time" ? "1" : step} required={required}
          maxLength={typeof max === "number" && (type === "text" || type === "url") ? max : undefined} />}
  </label>;
}

export function readTrainingFields(form: FormData, fields: Field[], prefix = ""): FieldValues {
  return Object.fromEntries(fields.map(({ name, type, choices }) => {
    const value = String(form.get(prefix + name) ?? "").trim();
    const numeric = type === "number" || typeof choices?.[0]?.[0] === "number";
    return [name, type === "checkbox" ? form.has(prefix + name) : value === "" ? null : numeric ? Number(value) : value];
  }));
}

type TrainingWriteArgs =
  | { expected_version: number; data?: object; undo_operation_id?: string }
  | { kind: "recovery" | "interview" | "decision"; expected_version: number; data: object; interview_id?: string; session_ids?: string[] }
  | { kind: "exercise" | "template"; item_id: string; expected_version: number; data: object }
  | { action: "create" | "edit" | "record_execution"; session_id: string; expected_version?: number; data: object };

export function useTrainingWrite(
  rpc: "ritmo_save_training_profile" | "ritmo_save_training_plan" | "ritmo_save_strength_catalog" | "ritmo_training" | "ritmo_save_training_assessment",
  setModalBusy?: (busy: boolean) => void,
) {
  const pending = useRef<{ id: string; payload: string } | null>(null);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");

  async function write(args: TrainingWriteArgs) {
    if (busy.current) return null;
    const payload = JSON.stringify(args);
    if (pending.current && pending.current.payload !== payload) {
      setError("Há uma confirmação pendente. Reenvie os mesmos dados ou recarregue a versão do servidor.");
      return null;
    }
    pending.current ??= { id: crypto.randomUUID(), payload };
    busy.current = true;
    setSaving(true);
    setModalBusy?.(true);
    setError("");
    try {
      const result = await supabase!.rpc(rpc, { ...args, operation_id: pending.current.id, origin: "interface" });
      if (result.status === 0 || result.status >= 500) throw new Error();
      pending.current = null;
      setUncertain(false);
      if (result.error) {
        setError(result.error.code === "PT409" ? "A versão mudou ou um vínculo ficou inválido. Confira os dados do servidor." :
          "Não foi possível salvar. Confira os valores e vínculos preenchidos.");
        return null;
      }
      return result.data as { version: number; operation_id: string };
    } catch {
      setUncertain(true);
      setError("Não foi possível confirmar a gravação. Reenvie os mesmos dados ou recarregue a versão do servidor.");
      return null;
    } finally {
      busy.current = false;
      setSaving(false);
      setModalBusy?.(false);
    }
  }

  function reset() {
    pending.current = null;
    setUncertain(false);
    setError("");
  }

  return { write, saving, uncertain, error, reset };
}
