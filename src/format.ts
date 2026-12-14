const HAS_TIMEZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` of an ISO 8601 string; a date without a timezone is UTC. Null if unreadable. */
export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  if (DATE_ONLY.test(iso)) return iso;
  const date = new Date(HAS_TIMEZONE.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}
