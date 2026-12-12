export const unit = (x) => Math.max(0, Math.min(1, x));
export function append(list, value, limit) {
  list.push(value);
  if (list.length > limit) list.splice(0, list.length - limit);
}
export function memory() {
  return {
    working: {},
    episodic: [],
    semantic: {},
    social: {},
    serial: 0,
    byPlace: {},
    forgotten: 0,
  };
}
export const memoryDefaults = {
  capacity: 32,
  halfLife: 720,
  retention: 2880,
  consolidate: 3,
  recall: 4,
};
export function forget(m, now, c) {
  while (
    m.episodic.length &&
    (m.episodic.length > c.capacity ||
      now - m.episodic[0].timestamp > c.retention)
  ) {
    const old = m.episodic.shift();
    m.byPlace[old.location].shift();
    m.forgotten++;
  }
}
export function remember(a, now, c, event) {
  const m = a.memory,
    e = {
      id: ++m.serial,
      timestamp: now,
      location: a.goal.id,
      agents: [],
      action: a.act,
      source: "self",
      confidence: 1,
      importance: 0.5,
      emotionalSignificance: 0,
      ...event,
    };
  append((m.byPlace[e.location] ??= []), e.id, c.capacity + 1);
  m.episodic.push(e);
  forget(m, now, c);
  if (e.event === "experience") {
    const s = (m.semantic[e.location] ??= {
      visits: 0,
      mean: 0,
      crowding: 0,
      summary: null,
    });
    s.mean += (e.outcome - s.mean) / ++s.visits;
    s.crowding += (e.crowd - s.crowding) / s.visits;
    if (s.visits % c.consolidate === 0)
      s.summary = { n: s.visits, value: s.mean, density: s.crowding };
  }
  return e;
}
// IDs are contiguous in the bounded FIFO. Read at most three recent candidates per place.
export function retrieve(m, targets, now, c) {
  forget(m, now, c);
  const start = m.episodic[0]?.id,
    candidates = [];
  for (const id of targets)
    for (const key of (m.byPlace[id] ?? []).slice(-3)) {
      const e = m.episodic[key - start];
      const relevance = e.event === "experience" ? 1 : 0.5;
      const weight =
        relevance *
        e.confidence *
        e.importance *
        2 ** (-(now - e.timestamp) / c.halfLife);
      candidates.push({ ...e, weight });
    }
  return candidates.sort((a, b) => b.weight - a.weight).slice(0, c.recall);
}
