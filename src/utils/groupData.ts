/** Файл считается загруженным, если содержит непустой словарь групп со списками. */
export function hasGroupData(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.every(([, items]) => Array.isArray(items));
}
