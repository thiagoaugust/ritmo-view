import assert from "node:assert/strict";
import { test } from "node:test";
import { groupCategoryReport } from "../app/category-report.mjs";

test("agrupa conclusões por categoria, incluindo tarefas avulsas e projetos em andamento", () => {
  const categories = [{ id: "course", name: "Curso" }, { id: "health", name: "Saúde" }, { id: "unused", name: "Sonho" }];
  const projects = [
    { id: "english", title: "Aprender inglês", category_id: "course", status: "in_progress" },
    { id: "pilates", title: "Começar Pilates", category_id: "health", status: "completed" },
  ];
  const tasks = [
    { id: "t1", title: "Pesquisar cursos", project_id: "english", category_id: null, effort_level: 6, score_events: [{ day: "2026-12-21" }] },
    { id: "t2", title: "Revisar anotações", project_id: null, category_id: "course", score_events: [{ day: "2026-12-23" }] },
    { id: "t3", title: "Agendar aula", project_id: "pilates", category_id: null, score_events: [{ day: "2026-12-23" }] },
    { id: "t4", title: "Organizar a mesa", project_id: null, category_id: null, score_events: [] },
  ];

  const groups = groupCategoryReport(categories, projects, tasks);
  assert.deepEqual(groups.map(({ name, tasks, projects }) => [name, tasks.map(({ id }) => id), projects.map(({ id }) => id)]), [
    ["Curso", ["t2", "t1"], []], ["Saúde", ["t3"], ["pilates"]], ["Sem categoria", ["t4"], []],
  ]);
  assert.equal(groups[0].tasks[1].projectTitle, "Aprender inglês");
  assert.equal(groups[0].tasks[1].effortLevel, 6);
  assert.equal(groups[0].tasks[1].completedOn, "2026-12-21");
  assert.deepEqual(groupCategoryReport(categories, [], []), []);
});
