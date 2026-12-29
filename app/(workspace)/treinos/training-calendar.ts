export const modalities = {
  running: "Corrida",
  strength: "Musculação",
  running_strength: "Fortalecimento para corrida",
};

export type Modality = keyof typeof modalities;

export type Availability = {
  weekday: number | null;
  on_date: string | null;
  starts_at: string | null;
  ends_at: string | null;
  max_minutes: number | null;
  allow_two: boolean;
  prefer_rest: boolean;
  unavailable: boolean;
  modality: Modality | null;
};

export type CalendarSession = {
  scheduled_time: string | null;
  planned_duration_minutes: number | null;
  status: string;
};

export function availabilityFor(day: string, rules: Availability[]) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
  return rules.find((rule) => rule.on_date === day) ?? rules.find((rule) => rule.weekday === weekday);
}

function seconds(time: string) {
  const [hours, minutes, seconds = 0] = time.split(":").map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

export function taskCoincides(time: string | null, sessions: CalendarSession[]) {
  if (time === null) return false;
  const point = seconds(time);
  return sessions.some(({ scheduled_time, planned_duration_minutes, status }) => {
    if (!scheduled_time || status === "canceled" || status === "not_done") return false;
    const start = seconds(scheduled_time);
    return point === start || (point > start && point < start + (planned_duration_minutes ?? 0) * 60);
  });
}

export function calendarConflicts(sessions: CalendarSession[], rule?: Availability) {
  const scheduled = sessions.filter(({ status }) => status !== "canceled" && status !== "not_done");
  const knownTimes = scheduled.flatMap((session) => session.scheduled_time ? [{
    ...session,
    start: seconds(session.scheduled_time),
  }] : []);
  const conflicts: string[] = [];

  if (rule?.unavailable && scheduled.length) conflicts.push("Há treino em um dia indisponível.");
  if (rule && !rule.unavailable) {
    if (scheduled.length > (rule.allow_two ? 2 : 1)) conflicts.push("Há mais sessões do que o previsto para o dia.");
    const minutes = scheduled.reduce((total, session) => total + (session.planned_duration_minutes ?? 0), 0);
    if (rule.max_minutes !== null && minutes > rule.max_minutes) conflicts.push("A duração prevista excede o limite do dia.");
    if (rule.starts_at && rule.ends_at) {
      const opens = seconds(rule.starts_at);
      const closes = seconds(rule.ends_at);
      if (knownTimes.some(({ start, planned_duration_minutes }) => start < opens || start >= closes
        || (planned_duration_minutes !== null && start + planned_duration_minutes * 60 > closes))) {
        conflicts.push("Há treino fora da janela de disponibilidade.");
      }
    }
  }
  const intervals = knownTimes.flatMap(({ start, planned_duration_minutes }) => planned_duration_minutes
    ? [{ start, end: start + planned_duration_minutes * 60 }] : []).sort((a, b) => a.start - b.start);
  if (intervals.some((interval, index) => index > 0 && interval.start < intervals[index - 1].end)) {
    conflicts.push("Há treinos com horários sobrepostos.");
  }
  return conflicts;
}
