/**
 * Evita nomes duplicados na iniciativa sem sufixo numerado:
 * "Arthur" -> "Arthur (2)" -> "Arthur (3)".
 */
export function resolveUniqueInitiativeLabel(
  baseName: string,
  existingLabels: string[]
): string {
  const clean = baseName.trim();
  const normalized = new Set(existingLabels.map((l) => l.trim().toLowerCase()));
  if (!normalized.has(clean.toLowerCase())) {
    return clean;
  }
  let idx = 2;
  while (normalized.has(`${clean.toLowerCase()} (${idx})`)) {
    idx += 1;
  }
  return `${clean} (${idx})`;
}
