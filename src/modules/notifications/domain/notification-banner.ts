import type { AppNotification } from './notification';

/** Observa las cabeceras de las dos consultas de TI4-90. No anuncia el historial inicial. */
export function createNotificationBannerDetector() {
  let initialized = false;
  let latest = -Infinity;
  return {
    reset() { initialized = false; latest = -Infinity; },
    observe(items: readonly AppNotification[]): AppNotification | null {
      const ordered = items.filter(n => n.status !== 'read' && Number.isFinite(Date.parse(n.createdAt)))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      const previous = latest;
      latest = Math.max(latest, ...ordered.map(n => Date.parse(n.createdAt)));
      if (!initialized) { initialized = true; return null; }
      return ordered.find(n => n.type === 'ALERT' && Date.parse(n.createdAt) > previous) ?? null;
    },
  };
}
