/** Preserve the key supplied by the timetable; never extract or truncate its digits. */
export function normalizeGroupId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (/^[0-9]{4}$/.test(id)) return id;
  return id.length <= 20 && /\p{L}/u.test(id) && /[0-9]/.test(id) &&
    /^[\p{L}0-9]+(?:-[\p{L}0-9]+)*$/u.test(id) ? id : null;
}
