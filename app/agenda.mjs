// @ts-check

/** @typedef {"week" | "month" | "year"} Period */

export const firstDate = "0001-01-01";
export const lastDate = "9999-12-31";

/** @param {string} date */
export const asDate = (date) => new Date(date + "T00:00:00Z");

/** @param {string} date @param {number} days */
export function shiftDate(date, days) {
  const day = asDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** @param {Period} period @param {string} date */
export function agendaRange(period, date) {
  const start = asDate(date);
  const end = asDate(date);
  if (period === "week") {
    const daysSinceMonday = (start.getUTCDay() + 6) % 7;
    start.setUTCDate(start.getUTCDate() - daysSinceMonday);
    end.setUTCDate(end.getUTCDate() + 6 - daysSinceMonday);
  } else if (period === "month") {
    start.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  } else {
    start.setUTCMonth(0, 1);
    end.setUTCMonth(11, 31);
  }

  return {
    start: start.toISOString().slice(0, 10),
    end: end.getUTCFullYear() > 9999 ? lastDate : end.toISOString().slice(0, 10),
  };
}

/** @param {string} year @param {string} today */
export function reportMonths(year, today) {
  const lastMonth = today.slice(0, 4) === year ? Number(today.slice(5, 7)) : 12;
  return Array.from({ length: lastMonth }, (_, index) => `${year}-${String(lastMonth - index).padStart(2, "0")}`);
}

/** @param {string} start @param {string} end */
export function reportDays(start, end) {
  const days = [];
  for (let day = end; day > start; day = shiftDate(day, -1)) days.push(day);
  days.push(start);
  return days;
}

/** @param {string} start @param {string} end */
export function reportWeeks(start, end) {
  const weeks = [];
  for (let day = end; day >= start;) {
    const week = agendaRange("week", day);
    weeks.push(week);
    day = shiftDate(week.start, -1);
  }
  return weeks;
}

/** @param {{ half_points: number, kind: string, tasks: { priority: number } | null }[]} scores */
export function scoreTotals(scores) {
  let halfPoints = 0;
  let completed = 0;
  const priorities = [0, 0, 0, 0, 0];
  for (const score of scores) {
    halfPoints += score.half_points;
    if (score.kind === "completed") {
      completed++;
      if (score.tasks) priorities[score.tasks.priority]++;
    }
  }
  return { halfPoints, completed, priorities };
}

