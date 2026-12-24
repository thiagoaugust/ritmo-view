import assert from "node:assert/strict";
import { test } from "node:test";
import { agendaRange, reportDays, reportMonths, reportWeeks, scoreTotals, shiftDate } from "../app/agenda.mjs";

test("navega entre semanas, meses e anos sem perder datas nas transições", () => {
  const week = agendaRange("week", "2027-01-03");
  assert.deepEqual(week, { start: "2026-12-28", end: "2027-01-03" });
  assert.deepEqual(agendaRange("week", shiftDate(week.end, 1)), { start: "2027-01-04", end: "2027-01-10" });
  assert.deepEqual(agendaRange("week", shiftDate(week.start, -1)), { start: "2026-12-21", end: "2026-12-27" });
  assert.deepEqual(agendaRange("month", "2028-02-29"), { start: "2028-02-01", end: "2028-02-29" });
  assert.deepEqual(agendaRange("month", "2027-02-28"), { start: "2027-02-01", end: "2027-02-28" });
  assert.deepEqual(agendaRange("year", "2028-02-29"), { start: "2028-01-01", end: "2028-12-31" });
  assert.equal(agendaRange("week", "9999-12-31").end, "9999-12-31");
});

test("lista os meses do ano atual desde o mês corrente e os anos anteriores desde dezembro", () => {
  assert.deepEqual(reportMonths("2027", "2027-03-15"), ["2027-03", "2027-02", "2027-01"]);
  assert.deepEqual(reportMonths("2027", "2027-01-01"), ["2027-01"]);
  const previousYear = reportMonths("2026", "2027-03-15");
  assert.equal(previousYear.length, 12);
  assert.equal(previousYear[0], "2026-12");
  assert.equal(previousYear.at(-1), "2026-01");
});

test("lista todos os dias da semana do domingo à segunda, mesmo na virada do ano", () => {
  const { start, end } = agendaRange("week", "2027-01-01");
  assert.deepEqual(reportDays(start, end), [
    "2027-01-03", "2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30", "2026-12-29", "2026-12-28",
  ]);
});

test("lista de segunda a domingo as semanas do mês, da mais recente à mais antiga", () => {
  assert.deepEqual(reportWeeks("2028-01-01", "2028-01-31"), [
    { start: "2028-01-31", end: "2028-02-06" },
    { start: "2028-01-24", end: "2028-01-30" },
    { start: "2028-01-17", end: "2028-01-23" },
    { start: "2028-01-10", end: "2028-01-16" },
    { start: "2028-01-03", end: "2028-01-09" },
    { start: "2027-12-27", end: "2028-01-02" },
  ]);
  assert.equal(reportWeeks("9999-12-01", "9999-12-31")[0].end, "9999-12-31");
});

test("soma pontos de todos os eventos e classifica somente as tarefas concluídas", () => {
  const scores = [
    { kind: "completed", half_points: 9, tasks: { priority: 2 } },
    { kind: "refined", half_points: 2, tasks: { priority: 2 } },
    { kind: "completed", half_points: 10, tasks: { priority: 0 } },
  ];
  assert.deepEqual(scoreTotals(scores), { halfPoints: 21, completed: 2, priorities: [1, 0, 1, 0, 0] });
  assert.deepEqual(scoreTotals([]), { halfPoints: 0, completed: 0, priorities: [0, 0, 0, 0, 0] });
});
