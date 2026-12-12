// Unordered pairs stationary at the same destination at this tick boundary.
export function coPresence(agents) {
  const occupancy = new Map();
  let pairs = 0;
  for (const a of agents) {
    if (a.route.length) continue;
    const n = occupancy.get(a.goal.id) ?? 0;
    pairs += n;
    occupancy.set(a.goal.id, n + 1);
  }
  return pairs;
}
