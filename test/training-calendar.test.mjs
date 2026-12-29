import assert from "node:assert/strict";
import { test } from "node:test";
import { availabilityFor, calendarConflicts, taskCoincides } from "../app/(workspace)/treinos/training-calendar.ts";

test("exceções substituem a semana e conflitos usam apenas dados conhecidos", () => {
  const monday = "2026-12-28";
  const weekly = { weekday: 1, on_date: null, starts_at: "08:00", ends_at: "10:00", max_minutes: 70,
    allow_two: true, unavailable: false };
  const exception = { ...weekly, weekday: null, on_date: monday, unavailable: true };
  const run = { id: "run", scheduled_time: "08:15", planned_duration_minutes: 50, status: "planned" };
  const strength = { id: "strength", scheduled_time: "08:55", planned_duration_minutes: 30, status: "planned" };
  assert.equal(availabilityFor(monday, [weekly, exception]), exception);
  assert.equal(availabilityFor("2027-01-04", [weekly, exception]), weekly);
  assert.deepEqual(calendarConflicts([run, strength], weekly), [
    "A duração prevista excede o limite do dia.", "Há treinos com horários sobrepostos.",
  ]);
  assert.deepEqual(calendarConflicts([run, { ...strength, scheduled_time: "10:00", planned_duration_minutes: null }], weekly),
    ["Há treino fora da janela de disponibilidade."]);
  assert.deepEqual(calendarConflicts([run, { ...strength, scheduled_time: null, planned_duration_minutes: null }], weekly), []);
  assert.deepEqual(calendarConflicts([{ ...run, status: "canceled" }], exception), []);
  assert.deepEqual(calendarConflicts([run], exception), ["Há treino em um dia indisponível."]);
});

test("compara o horário pontual da tarefa com a agenda dos treinos", () => {
  const run = { scheduled_time: "08:15:30", planned_duration_minutes: 45, status: "planned" };
  assert.equal(taskCoincides("08:15:30", [run]), true);
  assert.equal(taskCoincides("09:00:29", [run]), true);
  assert.equal(taskCoincides("09:00:30", [run]), false);
  assert.equal(taskCoincides("08:15:29", [run]), false);
  assert.equal(taskCoincides(null, [run]), false);
  assert.equal(taskCoincides("08:15:30", [{ ...run, scheduled_time: null }]), false);
  assert.equal(taskCoincides("08:15:30", [{ ...run, planned_duration_minutes: null }]), true);
  assert.equal(taskCoincides("08:16", [{ ...run, planned_duration_minutes: null }]), false);
  assert.equal(taskCoincides("08:30", [{ ...run, status: "canceled" }, { ...run, status: "not_done" }]), false);
});
