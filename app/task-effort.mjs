// @ts-check

export const effortMinutes = [15, 30, 60, 120, 180, 240, 360, 480];

/** @param {number} minutes */
export function formatEffort(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const remainder = minutes % 60;
  return `${Math.floor(minutes / 60)} h${remainder ? ` ${remainder} min` : ""}`;
}
