import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { projectProgress, type ProjectMilestone } from "../project-progress";
import { formatEffort } from "../task-effort.mjs";

export function ProjectProgress({ tasks, milestones, finished, celebrations, onCelebrationEnd }: {
  tasks: Parameters<typeof projectProgress>[0];
  milestones: ProjectMilestone[];
  finished: boolean;
  celebrations: string[];
  onCelebrationEnd: (taskId: string) => void;
}) {
  const { completed, estimatedMinutes, taskMarks, milestoneMarks, finish, position } = projectProgress(tasks, milestones, finished);
  const viewport = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const progress = position / finish;
  const offset = (slot: number) => `${slot / finish * 100}%`;
  const latestCelebration = celebrations.at(-1);

  useLayoutEffect(() => {
    const scroll = viewport.current;
    const line = rail.current;
    if (!scroll || !line) return;

    if (latestCelebration && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      scroll.scrollIntoView({ block: "nearest" });
    }
    const destination = line.offsetLeft + line.clientWidth * progress;
    if (destination - 18 < scroll.scrollLeft || destination + 18 > scroll.scrollLeft + scroll.clientWidth) {
      scroll.scrollLeft = destination - scroll.clientWidth / 2;
    }
  }, [progress, finish, latestCelebration]);

  return <section className="section project-progress" aria-labelledby="project-progress-heading">
    <header className="project-progress-heading">
      <h2 id="project-progress-heading">Progresso do projeto</h2>
      <p role="status">{completed} de {taskMarks.length} {taskMarks.length === 1 ? "tarefa concluída" : "tarefas concluídas"}
        {finished && " · Linha de chegada cruzada"}
        {" · Tempo total estimado: "}{completed && !estimatedMinutes ? "sem estimativas" : formatEffort(estimatedMinutes)}</p>
    </header>
    <div ref={viewport} className="project-track-viewport" role="region" aria-label="Pista da tartaruga" tabIndex={0}>
      <div className="project-track" style={{ minWidth: finish * 20 + 48 }} aria-hidden="true">
        <div ref={rail} className="project-track-rail" data-finished={finished}
          style={{ "--track-progress": offset(position) } as CSSProperties}>
          <span className="project-track-dot project-track-start" />
          {taskMarks.map((slot, index) => <span className="project-track-dot" key={slot}
            data-reached={index < completed} style={{ left: offset(slot) }} />)}
          {milestoneMarks.map(({ milestone, slot }) => <span className="project-track-milestone" key={milestone.id}
            data-closed={Boolean(milestone.closed_on)} style={{ left: offset(slot) }} title={milestone.title} />)}
          <span className="project-track-finish" title="Linha de chegada">🏁</span>
          <span className="project-track-turtle">🐢</span>
        </div>
      </div>
    </div>
    {milestones.length > 0 && <ul className="project-track-legend">
      {milestones.map(({ id, title, closed_on }) => <li key={id}>
        <span aria-hidden="true">{closed_on ? "◆" : "◇"}</span> {title} · {closed_on ? "Fechado" : "Aberto"}
      </li>)}
    </ul>}
    {celebrations.map((taskId) => <div className="project-fireworks" key={taskId} aria-hidden="true">
      <span /><span /><span onAnimationEnd={() => onCelebrationEnd(taskId)} />
    </div>)}
  </section>;
}
