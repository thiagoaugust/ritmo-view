import { effortMinutes } from "./task-effort.mjs";

export type ProjectMilestone = { id: string; title: string; closed_on: string | null };

type ProgressTask = {
  status: "open" | "completed" | "canceled";
  project_milestone_id: string | null;
  effort_level: number | null;
};

export function projectProgress(tasks: ProgressTask[], milestones: ProjectMilestone[], finished: boolean) {
  const tasksByMilestone = new Map(milestones.map(({ id }) => [id, 0]));
  let unassigned = 0;
  let completed = 0;
  let estimatedMinutes = 0;
  for (const task of tasks) {
    if (task.status === "canceled") continue;
    if (task.status === "completed") {
      completed++;
      estimatedMinutes += effortMinutes[(task.effort_level ?? 0) - 1] ?? 0;
    }
    const id = task.project_milestone_id;
    const count = id ? tasksByMilestone.get(id) : undefined;
    if (id && count !== undefined) tasksByMilestone.set(id, count + 1);
    else unassigned++;
  }

  const taskMarks: number[] = [];
  let slot = 0;
  function addTaskMarks(count: number) {
    for (let index = 0; index < count; index++) taskMarks.push(++slot);
  }

  addTaskMarks(unassigned);
  const milestoneMarks = milestones.map((milestone) => {
    addTaskMarks(tasksByMilestone.get(milestone.id) ?? 0);
    return { milestone, slot: ++slot };
  });
  const finish = slot + 1;
  return {
    completed,
    estimatedMinutes,
    taskMarks,
    milestoneMarks,
    finish,
    position: finished ? finish : taskMarks[completed - 1] ?? 0,
  };
}
