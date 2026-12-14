export const ticksPerDay = 2880;
export const maxTicks = 365 * ticksPerDay;
export function horizon(days) {
  if (days === null) return null;
  if (!Number.isInteger(days) || days < 1 || days > 365)
    throw RangeError("Choose 1–365 whole days or Unlimited.");
  return days * ticksPerDay;
}
export function extend(w, days) {
  const next = horizon(days);
  if (
    w.untilTick == null ||
    (next !== null && next <= Math.max(w.tick, w.untilTick))
  )
    throw RangeError("Choose a later end day or Unlimited.");
  w.untilTick = next;
}
export const complete = (w) => w.untilTick != null && w.tick >= w.untilTick;

// Progress is observational. A worker sends at most one update per day.
export function runDays(world, steps, onDay) {
  for (let i = 0; i < steps; i += ticksPerDay) {
    world.run(Math.min(ticksPerDay, steps - i));
    if (i + ticksPerDay < steps) onDay?.((i + ticksPerDay) / ticksPerDay);
  }
  return world;
}
