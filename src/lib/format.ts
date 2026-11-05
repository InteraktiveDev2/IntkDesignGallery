/** Deterministic es-style grouping (30.625) — Intl grouping data varies by runtime. */
export function formatCount(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "30.625 diseños" when unfiltered, "N de 30.625" when a filter is active. */
export function resultsLabel(shown: number, total: number, filtered: boolean): string {
  return filtered
    ? `${formatCount(shown)} de ${formatCount(total)}`
    : `${formatCount(total)} diseños`;
}
