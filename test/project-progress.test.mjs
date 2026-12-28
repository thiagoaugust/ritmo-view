import assert from "node:assert/strict";
import { test } from "node:test";
import { projectProgress } from "../app/project-progress.ts";

test("avança por contagem, distingue marcos e só cruza com o projeto concluído", () => {
  const milestones = [
    { id: "draft", title: "Rascunho", closed_on: "2026-12-27" },
    { id: "review", title: "Revisão", closed_on: null },
  ];
  const tasks = [
    { status: "open", project_milestone_id: null },
    { status: "open", project_milestone_id: "draft" },
    { status: "completed", project_milestone_id: "review" },
    { status: "canceled", project_milestone_id: "review" },
  ];

  const progress = projectProgress(tasks, milestones, false);
  assert.equal(progress.completed, 1);
  assert.deepEqual(progress.taskMarks, [1, 2, 4]);
  assert.deepEqual(progress.milestoneMarks.map(({ slot }) => slot), [3, 5]);
  assert.equal(progress.position, 1);

  tasks[0].status = tasks[1].status = "completed";
  assert.equal(projectProgress(tasks, milestones, false).position, 4);
  assert.equal(projectProgress(tasks, milestones, true).position, 6);
  assert.equal(projectProgress([], [], false).position, 0);
  assert.deepEqual(projectProgress([], milestones, false).milestoneMarks.map(({ slot }) => slot), [1, 2]);
});
