import { ProgressBar } from "../ui";
import { annualStats, goalLabels, goalProgress, groupReadings, libraryTotals, type Goal, type Reading } from "./library-model";

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
export const metricNumber = (value: number) => decimal.format(value);
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

type Totals = ReturnType<typeof libraryTotals>;
type Annual = ReturnType<typeof annualStats>;
const totalsRows = (totals: Totals) => [
  ["Obras distintas", totals.books], ["Leituras concluídas", totals.cycles],
  ["Páginas registradas em sessões", totals.pages], ["Páginas das obras concluídas", totals.workPages],
  ["Horas registradas", totals.minutes / 60], ["Dias de leitura", totals.days],
] as const;
const annualRows = (totals: Totals) => [
  ...totalsRows(totals), ["Média mensal de conclusões", totals.cycles / 12],
  ["Autores", totals.authors], ["Categorias", totals.categories], ["Obras favoritas", totals.favorites],
  ["Maior avaliação", totals.topRating ? `${totals.topRating} de 5` : "—"],
] as const;

export function TotalMetrics({ totals, annual = false }: { totals: Totals; annual?: boolean }) {
  return <dl className="day-metrics library-metrics">
    {(annual ? annualRows(totals) : [...totalsRows(totals), ["Autores", totals.authors], ["Categorias", totals.categories]] as const)
      .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{typeof value === "number" ? metricNumber(value) : value}</dd></div>)}
  </dl>;
}

export function MonthlyStats({ stats }: { stats: Annual }) {
  if (!stats.totals.cycles && !stats.totals.days) return <p className="empty">Nenhuma atividade registrada neste ano.</p>;
  return <>
    <div className="library-table-wrap">
      <table className="library-table">
        <caption>Evolução mensal</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col">Conclusões</th><th scope="col">Páginas registradas</th>
          <th scope="col">Horas</th><th scope="col">Dias</th></tr></thead>
        <tbody>{stats.monthly.map(({ cycles, pages, minutes, days }, index) => <tr key={index}>
          <th scope="row">{monthName.format(new Date(Date.UTC(2020, index, 1)))}</th><td>{cycles}</td>
          <td>{metricNumber(pages)}</td><td>{metricNumber(minutes / 60)}</td><td>{days}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {stats.withoutMonth > 0 && <p className="date-caption">Conclusões com mês desconhecido · {stats.withoutMonth}</p>}
  </>;
}

export function CategoryStats({ readings, by }: { readings: Reading[]; by: "author" | "category" }) {
  const groups = groupReadings(readings, by);
  return <section className="section">
    <h3 className="section-heading">{by === "category" ? "Conclusões por categoria" : "Conclusões por autoria"}</h3>
    {groups.length ? <ul className="library-breakdown">{groups.map(([label, items]) => <li key={label}>{label} · {items.length}</li>)}</ul>
      : <p className="empty">Nenhuma conclusão para agrupar.</p>}
  </section>;
}

export function Goals({ year, totals, goal, today, edit, disabled }: {
  year: number; totals: Totals; goal?: Goal; today: string; edit: () => void; disabled: boolean;
}) {
  const metrics = goalProgress(year, totals, goal, today);
  return <section className="section">
    <div className="page-heading"><h3>Metas de {year}</h3>
      <button type="button" className="secondary" onClick={edit} disabled={disabled}>Editar metas</button>
    </div>
    {metrics.length ? <ul className="library-goals">{metrics.map(({ key, achieved, target, remaining, percent, pace }) => {
      const label = goalLabels[key];
      return <li key={key}>
        <strong>{label}</strong>
        <span>{metricNumber(achieved)} / {metricNumber(target)} · {metricNumber(percent)}%</span>
        <ProgressBar value={Math.min(100, Math.round(percent))} total={100} label={label} />
        <span>{remaining ? `Restante · ${metricNumber(remaining)}` : "Meta atingida"}</span>
        {pace !== null && <span>Ritmo necessário · {metricNumber(pace)} por semana</span>}
      </li>;
    })}</ul> : <p className="empty">Nenhuma meta definida para este ano.</p>}
  </section>;
}

export function AnnualComparison({ year, otherYear, stats, other }: {
  year: number; otherYear: number; stats: Annual; other: Annual;
}) {
  const otherRows = annualRows(other.totals);
  return <div className="library-table-wrap">
    <table className="library-table">
      <caption>Comparação anual</caption>
      <thead><tr><th scope="col">Indicador</th><th scope="col">{year}</th><th scope="col">{otherYear}</th></tr></thead>
      <tbody>{annualRows(stats.totals).map(([label, value], index) => {
        const otherValue = otherRows[index][1];
        return <tr key={label}><th scope="row">{label}</th>
          <td>{typeof value === "number" ? metricNumber(value) : value}</td>
          <td>{typeof otherValue === "number" ? metricNumber(otherValue) : otherValue}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function highlight(groups: [string, number][]) {
  const highest = Math.max(0, ...groups.map(([, count]) => count));
  return highest ? `${groups.filter(([, count]) => count === highest).map(([label]) => label).join(", ")} · ${highest}` : "—";
}

export function LifetimeHighlights({ readings }: { readings: Reading[] }) {
  const rereads = new Map<string, { title: string; count: number }>();
  for (const { book, cycle } of readings) {
    if (cycle.cycle_number > 1) rereads.set(book.id, { title: book.title, count: (rereads.get(book.id)?.count ?? 0) + 1 });
  }
  const counts = (by: "year" | "author", noLabel: string) => groupReadings(readings, by)
    .filter(([label]) => label !== noLabel).map(([label, items]): [string, number] => [label, items.length]);
  return <section className="section">
    <h3 className="section-heading">Destaques da trajetória</h3>
    <dl className="library-highlights">
      <div><dt>Ano com mais conclusões</dt><dd>{highlight(counts("year", "Ano desconhecido"))}</dd></div>
      <div><dt>Autoria com mais conclusões</dt><dd>{highlight(counts("author", "Sem autoria"))}</dd></div>
      <div><dt>Obra com mais releituras concluídas</dt><dd>{highlight([...rereads.values()].map(({ title, count }) => [title, count]))}</dd></div>
    </dl>
  </section>;
}
