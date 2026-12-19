/** Fold the local-time heatmap into hours or weekdays. Each cell is weighted by its delivery count. */
export function bestSendTime(heat: Record<string, unknown>[], field: "h" | "d") {
  const slots = new Map<number, { b: number; sent: number; opened: number }>();
  for (const row of heat) {
    const b = Number(row[field]);
    const slot = slots.get(b) ?? { b, sent: 0, opened: 0 };
    slot.sent += Number(row.sent);
    slot.opened += Number(row.opened);
    slots.set(b, slot);
  }
  // Match the report's one-decimal percentage and pick the earliest slot on ties.
  const rate = (slot: { sent: number; opened: number }) => Math.round((slot.opened / slot.sent) * 1000);
  return [...slots.values()].filter((s) => s.sent >= 20).sort((a, b) => rate(b) - rate(a) || a.b - b.b)[0];
}
