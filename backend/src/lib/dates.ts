const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Tanggal hari ini (`YYYY-MM-DD`) menurut zona waktu toko, bukan UTC (docs/erd.md). */
export function todayIn(timeZone: string = process.env.TZ || 'Asia/Jakarta', now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

/** `YYYY-MM-DD` yang benar-benar ada di kalender (menolak 2026-02-30). */
export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
