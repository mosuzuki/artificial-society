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
  for (const e of s.interactions) yield ["social", e.minute, e.from, e];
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
      mode,
    ] of f.trajectories ?? [])
      yield [
        "position",
        f.minute,
        id,
        { x, z, action, target, health, resources, moving, mode },
      ];
  }
  for (const e of s.ai?.logs ?? []) yield ["ai", e.minute, e.id, e];
}
const quote = (x) =>
  typeof x === "number"
    ? String(x)
    : '"' +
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

import { events } from "./model/contact.js";
import { summarize, network, matrix, trends } from "./analysis.js";
import { version } from "./statistics.js";
export function research(w, table, options = {}) {
  const {
    from = 360,
    to = w.minute,
    type = "near",
    context = "all",
    axis = "age",
    weight = "minutes",
  } = options;
  const meta = {
    modelVersion: version,
    experiment: w.meta.id,
    seed: w.seed,
    tick: w.tick,
    minute: w.minute,
    from,
    to,
    type,
    context,
    axis,
    weight,
    retainedAfter: w.contacts.through,
    dropped: w.contacts.dropped,
    definition: w.contacts.c,
  };
  let rows;
  switch (table) {
    case "events":
      rows = Array.from(events(w.contacts, from, to))
        .filter((e) => context === "all" || e.context === context)
        .map((e) => ({
          ...e,
          ongoing:
            w.contacts.active[(e.type === "near" ? "n" : "s") + e.a + "-" + e.b]
              ?.id === e.id,
        }));
      break;
    case "trips":
      rows = w.transit.trips;
      break;
    case "od":
      rows = Object.entries(w.transit.od).map(([pair, trips]) => ({
        pair,
        trips,
      }));
      break;
    case "rides":
      rows = w.transit.rides;
      break;
    case "occupancy":
      rows = w.frames.flatMap((f) =>
        f.occupancy.map((occupancy, id) => ({
          time: f.minute,
          id,
          occupancy,
          capacity: w.island.places[id].capacity,
        })),
      );
      break;
    case "trajectories":
      rows = w.frames.flatMap((f) =>
        (f.trajectories ?? []).map(
          ([id, x, z, activity, goal, health, resources, moving, mode]) => ({
            time: f.minute,
            id,
            x,
            z,
            activity,
            goal,
            health,
            resources,
            moving,
            mode,
          }),
        ),
      );
      break;
    case "network":
      rows = summarize(w, options).edges.map((e) => ({
        ...e,
        trustAB: w.agents[e.a].memory.social[e.b]?.trust ?? null,
        trustBA: w.agents[e.b].memory.social[e.a]?.trust ?? null,
      }));
      break;
    case "centrality": {
      const r = summarize(w, options),
        v = network(w.agents.length, r.edges, weight);
      rows = w.agents.map(({ i }) => ({
        id: i,
        degree: v.degree[i],
        strength: v.weightedDegree[i],
        component: v.component[i],
        community: v.community[i],
        betweenness: v.betweenness[i],
      }));
      break;
    }
    case "matrix": {
      const r = matrix(w, axis, options);
      rows = Object.entries(r.cells).flatMap(([i, row]) =>
        Object.entries(row).map(([j, v]) => ({
          i,
          j,
          ...v,
          denominator: r.denominator,
          n: r.population[i] ?? w.agents.length,
        })),
      );
      break;
    }
    case "daily": {
      rows = [];
      for (let d = Math.floor(from / 1440); d <= Math.floor(to / 1440); d++) {
        const start = Math.max(from, d * 1440),
          end = Math.min(to, (d + 1) * 1440);
        if (start >= end) continue;
        const r = summarize(w, { ...options, from: start, to: end });
        rows.push(
          ...r.people.map((p) => ({
            day: d + 1,
            start,
            end,
            partial: r.partial,
            ...p,
          })),
        );
      }
      break;
    }
    case "population":
      rows = [
        { ...summarize(w, options).population, allNearTrends: trends(w) },
      ];
      break;
    case "metadata":
      rows = [
        {
          ...w.meta,
          config: w.config,
          geography: w.island.c,
          initialPopulation: w.agents.length,
          density: w.island.density,
          rng: w.random.state(),
          routes: w.transit.routes,
        },
      ];
      break;
    default:
      throw Error("Unknown table");
  }
  return { meta, table, rows };
}
export function tableCSV({ meta, rows, columns = [] }) {
  const keys = Object.keys(meta),
    cols = rows.length
      ? Array.from(new Set(rows.flatMap((r) => Object.keys(r))))
      : columns;
  const cell = (v) => quote(typeof v === "object" ? JSON.stringify(v) : v);
  const prefix = Object.values(meta).map(cell).join(",") + ",";
  return [
    [...keys.map((k) => "meta_" + k), ...cols].join(","),
    ...rows.map((r) => prefix + cols.map((k) => cell(r[k])).join(",")),
  ].join("\r\n");
}
