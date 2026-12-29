import { useEffect, useState } from "react";
import { agendaRange, asDate, firstDate, lastDate, shiftDate } from "../../agenda.mjs";
import { Modal } from "../modal";
import { supabase } from "../supabase";
import { modalities, type Modality } from "./training-calendar";
import { StrengthHistory } from "./training-library";
import { runningTypes } from "./training-running";
import { StrengthSetDetail, strengthSideLabel, type StrengthModality, type StrengthSet } from "./training-strength";

type NullableNumber = number | null;
type Totals = {
  frequency: number; minutes: NullableNumber; duration_count: number; average_pse: NullableNumber; pse_count: number;
  load: NullableNumber; load_count: number; eligible: number; completed: number; partial: number; adherence: NullableNumber;
};
type NamedSession = { id: string; name: string; performed_on: string };
type Session = NamedSession & {
  modality: Modality; status: string; performed_time: string | null; duration_minutes: NullableNumber;
  pse: NullableNumber; load: NullableNumber; notes: string | null;
};
type Run = NamedSession & {
  running_type: keyof typeof runningTypes | null; status: string; distance_m: NullableNumber;
  time_seconds: NullableNumber; pace_seconds: NullableNumber; hr: NullableNumber;
};
type Series = StrengthSet & {
  exercise_id: string; exercise_name: string; session_id: string; session_name: string; performed_on: string;
  modality: StrengthModality; difficulty: NullableNumber; estimated_1rm: NullableNumber;
};
type RegionRating = { region: string; intensity: number };
type Report = {
  total: Totals; by_modality: Record<Modality, Totals>; sessions: Session[]; series: Series[];
  recovery_summary: { days: number; fatigue_count: number; average_fatigue: NullableNumber;
    readiness_count: number; average_readiness: NullableNumber };
  recovery: { day: string; sleep_hours: NullableNumber; readiness: NullableNumber; physical_fatigue: NullableNumber;
    muscle_fatigue: RegionRating[] | null; muscle_soreness: RegionRating[] | null; localized_pain: RegionRating[] | null }[];
  intensity: { sessions: number; lower_limbs_confirmed: number; intervals: {
    from_id: string; from_name: string; from_modality: Modality; to_id: string; to_name: string; to_modality: Modality;
    lower_limbs: boolean | null; gap: number; unit: "hours" | "days";
  }[] };
  running: {
    distance_km: NullableNumber; distance_count: number; average_pace_seconds: NullableNumber; pace_count: number;
    average_hr: NullableNumber; hr_count: number; zone_count: number; runs: Run[]; long_runs: Run[];
    zones: { zone: string; seconds: number; sessions: number }[];
    pace_comparison: { session_id: string; name: string; block: number; repetition: NullableNumber;
      pace_seconds: number; pace_min_seconds: number; pace_max_seconds: number }[];
    efficiency: { running_type: keyof typeof runningTypes; duration_band_minutes: number; ascent_band_m_per_km: number;
      sample: number; average_meters_per_beat: number; sessions: (NamedSession & { meters_per_beat: number })[] }[];
    records: (NamedSession & { category: "longest" | "fastest"; distance_m: number; time_seconds: NullableNumber })[];
  };
  strength: {
    work_sets: number; volume_measured_sets: number;
    volume: { exercise_id: string; exercise_name: string; load_mode: string; load_unit: string; volume: number; measured_sets: number }[];
    groups: { muscle_group: string; sessions: number; work_sets: number }[];
  };
  strengthening: { regions: { body_region: string | null; sessions: number; sets: number; reps: NullableNumber; reps_count: number;
    duration_seconds: NullableNumber; duration_count: number; isometric_seconds: NullableNumber; isometric_count: number;
    contacts: NullableNumber; contacts_count: number }[] };
};

const dateFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const numberFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const day = (date: string) => dateFormat.format(asDate(date));
const amount = (value: NullableNumber, unit = "") => value === null ? "—" : numberFormat.format(value) + unit;
const distance = (meters: NullableNumber) => amount(meters === null ? null : meters / 1000, " km");

function WeeklyTotals({ label, totals }: { label: string; totals: Totals }) {
  const t = totals;
  return <section className="section">
    <h3>{label}</h3>
    <ul>
      <li>Frequência · {t.frequency} sessões realizadas</li>
      <li>Duração · {amount(t.minutes, " min")} ({t.duration_count}/{t.frequency} sessões)</li>
      <li>PSE média · {amount(t.average_pse)} ({t.pse_count}/{t.frequency} sessões)</li>
      <li>Carga interna · {amount(t.load)} ({t.load_count}/{t.frequency} sessões)</li>
      <li>Aderência · {amount(t.adherence, "%")} · {t.completed}/{t.eligible} concluídas · {t.partial} parciais</li>
    </ul>
  </section>;
}

function RunningMetrics({ running: r }: { running: Report["running"] }) {
  const compared = r.efficiency.filter(({ sample }) => sample > 1);
  return <section className="section">
    <h3>Corrida</h3>
    <ul>
      <li>Distância · {amount(r.distance_km, " km")} ({r.distance_count}/{r.runs.length} corridas)</li>
      <li>Pace médio · {amount(r.average_pace_seconds, " s/km")} ({r.pace_count}/{r.runs.length} corridas)</li>
      <li>FC média · {amount(r.average_hr, " bpm")} ({r.hr_count}/{r.runs.length} corridas)</li>
    </ul>
    {r.runs.length > 0 && <details>
      <summary>Resultados por corrida</summary>
      <ul>{r.runs.map((run) => <li key={run.id}>{day(run.performed_on)} · {run.name} · {distance(run.distance_m)} ·{" "}
        {amount(run.pace_seconds, " s/km")} · {amount(run.hr, " bpm")}</li>)}</ul>
    </details>}
    <details>
      <summary>Intensidade por zonas · {r.zone_count}/{r.runs.length} corridas com dados</summary>
      {r.zones.length ? <ul>{r.zones.map((zone) => <li key={zone.zone}>{zone.zone} · {amount(zone.seconds, " s")} ·{" "}
        {zone.sessions} sessões</li>)}</ul> : <p className="empty">Nenhum tempo em zona registrado.</p>}
    </details>
    <details>
      <summary>Pace previsto e realizado</summary>
      {r.pace_comparison.length ? <ul>{r.pace_comparison.map((row) =>
        <li key={[row.session_id, row.block, row.repetition].join("-")}>{row.name} · Bloco {row.block}
          {row.repetition !== null && ` · Repetição ${row.repetition}`} · previsto {amount(row.pace_min_seconds)} a{" "}
          {amount(row.pace_max_seconds, " s/km")} · realizado {amount(row.pace_seconds, " s/km")}</li>)}</ul> :
        <p className="empty">Nenhum bloco com faixa prevista e pace realizado.</p>}
    </details>
    <details>
      <summary>Eficiência aeróbica · {compared.length} grupos comparáveis em oito semanas</summary>
      <p>Distância por batimento em corridas do mesmo tipo e com faixas semelhantes de duração e subida.</p>
      {compared.length ? compared.map((group) => <div key={[group.running_type, group.duration_band_minutes, group.ascent_band_m_per_km].join("-")}>
        <p>{runningTypes[group.running_type]} · {group.duration_band_minutes} a &lt;{group.duration_band_minutes + 10} min ·{" "}
          {group.ascent_band_m_per_km} a &lt;{group.ascent_band_m_per_km + 10} m de subida/km ·{" "}
          {amount(group.average_meters_per_beat, " m/batimento")} · {group.sample} corridas</p>
        <ul>{group.sessions.map((run) => <li key={run.id}>{day(run.performed_on)} · {run.name} · {amount(run.meters_per_beat, " m/batimento")}</li>)}</ul>
      </div>) : <p className="empty">Nenhum grupo com ao menos duas corridas comparáveis.</p>}
    </details>
    <details>
      <summary>Longões nas últimas oito semanas</summary>
      {r.long_runs.length ? <ul>{r.long_runs.map((run) => <li key={run.id}>{day(run.performed_on)} · {run.name}
        {run.status === "partially_completed" && " (parcial)"} · {distance(run.distance_m)} · {amount(run.time_seconds, " s")} ·{" "}
        {amount(run.pace_seconds, " s/km")}</li>)}</ul> : <p className="empty">Nenhum longão registrado no período.</p>}
    </details>
    <details>
      <summary>Recordes até o fim da semana</summary>
      {r.records.length ? <ul>{r.records.map((run) => <li key={run.category + run.id}>
        {run.category === "longest" ? "Maior distância" : "Menor tempo"} · {distance(run.distance_m)} ·{" "}
        {amount(run.time_seconds, " s")} · {run.name} · {day(run.performed_on)}</li>)}</ul> :
        <p className="empty">Nenhuma corrida concluída com medida para recorde.</p>}
    </details>
  </section>;
}

export function TrainingEvolution({ today, modality, revision, refresh, open }: {
  today: string; modality: Modality | ""; revision: number; refresh: () => void;
  open: (id: string, trigger: HTMLButtonElement) => void;
}) {
  const [anchor, setAnchor] = useState<string | null>(null);
  const { start, end } = agendaRange("week", anchor ?? today);
  const [result, setResult] = useState<{ key: string; report: Report | null }>();
  const [history, setHistory] = useState<{ id: string; name: string; trigger: HTMLButtonElement } | null>(null);
  const key = [start, modality].join("/");
  const report = result?.key === key ? result.report : undefined;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc("ritmo_training_context", {
          metrics_week: start, metrics_modality: modality || null,
        }).abortSignal(controller.signal);
        if (!controller.signal.aborted) setResult({ key, report: error || !data ? null : data as Report });
      } catch {
        if (!controller.signal.aborted) setResult({ key, report: null });
      }
    })();
    return () => controller.abort();
  }, [key, modality, revision, start]);

  return <section className="section" aria-labelledby="training-evolution">
    <h2 id="training-evolution" className="section-heading">Evolução semanal</h2>
    <div className="page-actions" role="group" aria-label="Semana da evolução">
      <button className="secondary" disabled={start <= firstDate} onClick={() => setAnchor(shiftDate(start, -1))}>← Semana anterior</button>
      <button className="secondary" onClick={() => setAnchor(null)}>Semana atual</button>
      <button className="secondary" disabled={end >= lastDate} onClick={() => setAnchor(shiftDate(end, 1))}>Próxima semana →</button>
    </div>
    <p className="date-caption" role="status">{day(start)} a {day(end)}</p>
    {report === undefined && <p role="status">Carregando evolução…</p>}
    {report === null && <p className="load-error" role="alert">Não foi possível carregar a evolução.{" "}
      <button className="text-button" onClick={refresh}>Tentar novamente</button></p>}
    {report && <>
      <WeeklyTotals label={modality ? modalities[modality] : "Todas as modalidades"} totals={modality ? report.by_modality[modality] : report.total} />
      <p className="date-caption">Aderência por agenda vigente. Realizado por data efetiva. Carga interna em minutos × PSE.</p>
      <details>
        <summary>Distribuição da carga interna</summary>
        <p>Total integrado · {amount(report.total.load)} ({report.total.load_count}/{report.total.frequency} sessões)</p>
        <ul>{(Object.keys(modalities) as Modality[]).map((mode) => <li key={mode}>{modalities[mode]} ·{" "}
          {amount(report.by_modality[mode].load)} ({report.by_modality[mode].load_count}/{report.by_modality[mode].frequency} sessões)</li>)}</ul>
      </details>
      {report.sessions.length ? <ul className="tasks">{report.sessions.map((session) => <li className="task" key={session.id}>
        <div className="task-main">{session.name}
          <div className="task-details">
            <span>{day(session.performed_on)}{session.performed_time && ` · ${session.performed_time.slice(0, 5)}`}</span>
            <span>{modalities[session.modality]}{session.status === "partially_completed" && " · Parcial"}</span>
            <span>Duração {amount(session.duration_minutes, " min")} · PSE {amount(session.pse)} · Carga interna {amount(session.load)}</span>
          </div>
          {session.notes && <p>{session.notes}</p>}
        </div>
        <button className="text-button" aria-label={`Ver detalhes de ${session.name}`}
          onClick={(event) => open(session.id, event.currentTarget)}>Detalhes</button>
      </li>)}</ul> : <p className="empty">Nenhuma execução nesta semana para o filtro selecionado.</p>}
      <details>
        <summary>Estímulos intensos · {report.intensity.sessions} sessões com PSE ≥ 7</summary>
        <p>{report.intensity.lower_limbs_confirmed} sessões com estímulo identificado em membros inferiores.</p>
        {report.intensity.intervals.length ? <ul>{report.intensity.intervals.map((row) => <li key={row.from_id + row.to_id}>
          {row.from_name} ({modalities[row.from_modality]}) → {row.to_name} ({modalities[row.to_modality]}) ·{" "}
          {amount(row.gap, row.unit === "hours" ? " h" : row.gap === 1 ? " dia" : " dias")}
          {row.lower_limbs && " · Membros inferiores"}</li>)}</ul> :
          <p className="empty">Sem pares de sessões intensas na semana.</p>}
      </details>
      <details>
        <summary>Recuperação · {report.recovery_summary.days} dias com registro</summary>
        <p>Fadiga física média · {amount(report.recovery_summary.average_fatigue)} ({report.recovery_summary.fatigue_count} dias).{" "}
          Disposição média · {amount(report.recovery_summary.average_readiness)} ({report.recovery_summary.readiness_count} dias).</p>
        <ul>{report.recovery.map((row) => <li key={row.day}>
          {day(row.day)} · Sono {amount(row.sleep_hours, " h")} · Disposição {amount(row.readiness)} · Fadiga {amount(row.physical_fatigue)}
          {([["Fadiga muscular", row.muscle_fatigue], ["Sensibilidade muscular", row.muscle_soreness], ["Dor localizada", row.localized_pain]] as const)
            .map(([label, entries]) => entries?.length ? <div key={label}>{label} · {entries.map(({ region, intensity }) =>
              `${region} ${intensity}/10`).join(", ")}</div> : null)}
        </li>)}</ul>
      </details>
      {(!modality || modality === "running") && <RunningMetrics running={report.running} />}
      {(!modality || modality === "strength") && <section className="section">
        <h3>Musculação</h3>
        <p>{report.strength.work_sets} séries de trabalho com execução · {report.strength.volume_measured_sets} com volume de carga calculável</p>
        {report.strength.volume.length > 0 && <ul>{report.strength.volume.map((row) => <li key={[row.exercise_id, row.load_mode, row.load_unit].join("-")}>
          {row.exercise_name} · {row.load_mode === "free_weight" ? "Peso livre" : "Máquina"} · {amount(row.volume, ` ${row.load_unit} × rep`)} ·{" "}
          {row.measured_sets} séries</li>)}</ul>}
        {report.strength.groups.length > 0 && <details>
          <summary>Frequência por grupo muscular</summary>
          <ul>{report.strength.groups.map((row) => <li key={row.muscle_group}>{row.muscle_group} · {row.sessions} sessões · {row.work_sets} séries</li>)}</ul>
        </details>}
      </section>}
      {(!modality || modality === "running_strength") && <section className="section">
        <h3>Fortalecimento para corrida</h3>
        {report.strengthening.regions.length ? <ul>{report.strengthening.regions.map((row) => <li key={row.body_region ?? ""}>
          {row.body_region ?? "Região sem registro"} · {row.sessions} sessões · {row.sets} séries com execução
          <div className="task-details">
            <span>Repetições {amount(row.reps)} ({row.reps_count}/{row.sets})</span>
            <span>Duração {amount(row.duration_seconds, " s")} ({row.duration_count}/{row.sets})</span>
            <span>Isometria {amount(row.isometric_seconds, " s")} ({row.isometric_count}/{row.sets})</span>
            <span>Contatos {amount(row.contacts)} ({row.contacts_count}/{row.sets})</span>
          </div>
        </li>)}</ul> : <p className="empty">Nenhuma série com execução na semana.</p>}
      </section>}
      {modality !== "running" && <section className="section">
        <h3>Histórico do exercício</h3>
        {report.series.length ? Object.entries(Object.groupBy(report.series, (row) => row.exercise_id)).map(([id, rows]) => {
          if (!rows) return null;
          const name = rows[rows.length - 1].exercise_name;
          return <details key={id}>
            <summary>{name} · {rows.length} séries na semana</summary>
            <button className="text-button" onClick={(event) => setHistory({ id, name, trigger: event.currentTarget })}>Histórico completo de {name}</button>
            {rows.map((row) => <details key={[row.session_id, row.position, row.set_number, row.side].join("-")}>
              <summary>{day(row.performed_on)} · {row.session_name} · Série {row.set_number}
                {row.modality === "running_strength" && ` · ${strengthSideLabel(row.side)}`}</summary>
              <StrengthSetDetail row={row} modality={row.modality} />
              {row.estimated_1rm !== null && <p>1RM estimada · {amount(row.estimated_1rm, ` ${row.load_unit}`)}</p>}
              {row.difficulty !== null && <p>Dificuldade prevista · {row.difficulty}/10</p>}
            </details>)}
          </details>;
        }) : <p className="empty">Nenhuma série no recorte. A Biblioteca dá acesso ao histórico por exercício.</p>}
      </section>}
    </>}
    {history && <Modal title={`Histórico de ${history.name}`} close={() => {
      setHistory(null);
      requestAnimationFrame(() => history.trigger.focus());
    }}>
      <StrengthHistory exerciseId={history.id} revision={revision} refresh={refresh} />
    </Modal>}
  </section>;
}
