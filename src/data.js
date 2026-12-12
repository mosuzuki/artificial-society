import { snapshot } from "./statistics.js";
export function* records(s) {
  yield [
    "experiment",
    s.minute,
    null,
    {
      ...s.meta,
      checkpoint: s.checkpoint,
      config: s.config,
      rng: s.rng,
      environment: s.environment,
      places: s.places,
      counts: s.socialCounts,
    },
  ];
  for (const a of s.residents) {
    const { memory, traces, history, updates, ...state } = a;
    yield ["state", s.minute, a.i, state];
    for (const t of traces) yield ["decision", t.minute, a.i, t];
    for (const h of history) yield ["outcome", h.minute, a.i, h];
    for (const b of updates) yield ["belief", b.time, a.i, b];
    for (const e of memory.episodic) yield ["episode", e.timestamp, a.i, e];
    yield [
      "memory",
      s.minute,
      a.i,
      { semantic: memory.semantic, working: memory.working },
    ];
    for (const [to, r] of Object.entries(memory.social))
      yield ["tie", s.minute, a.i, { to: +to, ...r }];
  }
  for (const e of s.interactions) yield ["contact", e.minute, e.from, e];
  for (const f of s.frames) {
    yield [
      "frame",
      f.minute,
      null,
      { world: f.world, metrics: f.metrics, environment: f.environment },
    ];
    for (const [
      id,
      x,
      z,
      action,
      target,
      health,
      resources,
      moving,
    ] of f.trajectories ?? [])
      yield [
        "position",
        f.minute,
        id,
        { x, z, action, target, health, resources, moving },
      ];
  }
  for (const e of s.ai?.logs ?? []) yield ["ai", e.minute, e.id, e];
}
const quote = (x) =>
  '"' +
  String(x ?? "")
    .replace(/^[=+@-]/, "'$&")
    .replaceAll('"', '""') +
  '"';
export function csv(w) {
  const s = snapshot(w),
    chunks = ["model,experiment,seed,tick,minute,type,agent,json\r\n"];
  for (const [type, time, id, value] of records(s))
    chunks.push(
      [
        s.modelVersion,
        s.meta.id,
        s.seed,
        (time - 360) * 2,
        time,
        type,
        id,
        JSON.stringify(value),
      ]
        .map(quote)
        .join(",") + "\r\n",
    );
  return chunks.join("");
}
