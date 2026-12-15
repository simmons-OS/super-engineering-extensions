// Pure helpers for the numbers and times Music reports and the view shows.

/** Music prints reals with the system's decimal mark, which is "," in many locales. */
export function parseNumber(value: string): number {
  return parseFloat((value || "0").replace(",", "."));
}

/** Elapsed or total track time as m:ss. */
export function formatClock(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Playlist length as "42 min" or "1 hr 5 min". */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
