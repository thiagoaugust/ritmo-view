// @ts-check

/** @typedef {{ id: string, name: string }} ReportCategory */
/** @typedef {{ id: string, title: string, category_id: string, status: string }} ReportProject */
/** @typedef {{ id: string, title: string, project_id: string | null, category_id: string | null, effort_level?: number | null, score_events: { day: string }[] }} ReportTask */
/** @typedef {{ id: string, title: string, projectTitle?: string, effortLevel?: number | null, completedOn?: string }} ReportTaskItem */
/** @typedef {{ id: string | null, name: string, tasks: ReportTaskItem[], projects: ReportProject[] }} CategoryReportGroup */

/** @param {ReportCategory[]} categories @param {ReportProject[]} projects @param {ReportTask[]} tasks */
export function groupCategoryReport(categories, projects, tasks) {
  /** @type {Map<string | null, CategoryReportGroup>} */
  const groups = new Map();
  for (const category of categories) {
    groups.set(category.id, { ...category, tasks: [], projects: [] });
  }
  /** @type {CategoryReportGroup} */
  const uncategorized = { id: null, name: "Sem categoria", tasks: [], projects: [] };
  const projectsById = new Map(projects.map((project) => [project.id, project]));
  for (const project of projects) {
    if (project.status === "completed") (groups.get(project.category_id) ?? uncategorized).projects.push(project);
  }
  for (const task of tasks) {
    const project = task.project_id ? projectsById.get(task.project_id) : undefined;
    const group = groups.get(project?.category_id ?? task.category_id) ?? uncategorized;
    group.tasks.push({
      id: task.id, title: task.title, projectTitle: project?.title, effortLevel: task.effort_level,
      completedOn: task.score_events[0]?.day,
    });
  }
  const completedGroups = [...groups.values(), uncategorized].filter((group) => group.tasks.length > 0 || group.projects.length > 0);
  for (const group of completedGroups) {
    group.tasks.sort((a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || a.title.localeCompare(b.title, "pt-BR"));
  }
  return completedGroups;
}
