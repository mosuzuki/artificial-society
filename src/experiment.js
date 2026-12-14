import { runDays, maxTicks } from "./duration.js";
import { reseed } from "./model/disease.js";
import { summary } from "./model/surveillance.js";
import { summarize } from "./analysis.js";
import { Simulation } from "./model/engine.js";
import { settings } from "./model/island.js";
import { retime } from "./model/mobility.js";
const controls = [
  "headway",
  "vehicles",
  "lines",
  "capacity",
  "rain",
  "fare",
  "workStart",
  "schoolStart",
  "close",
  "first",
  "last",
];
const initial = [
  "population",
  "area",
  "districts",
  "spacing",
  "facilities",
  "density",
];
import { restore, version } from "./statistics.js";
import { places } from "./model/space.js";
import { randomStream } from "./model/random.js";
import { metrics } from "./observation.js";
export function intervene(w, changes) {
  const entries = Object.entries(changes);
  const extra = Object.fromEntries(
    entries.filter(([k]) => controls.includes(k)),
  );
  const list = w.island?.places ?? places;
  if (w.island) settings(w.agents.length, { ...w.island.c, ...extra });
  for (const [key, value] of entries) {
    let ok = !!w.island && controls.includes(key);
    if (key === "policy") ok = ["learning", "utility", "rule"].includes(value);
    if (["contact", "supply"].includes(key))
      ok = Number.isFinite(value) && value >= 0 && value <= 1;
    if (key === "facility")
      ok = Number.isInteger(value) && list[value]?.type === 2;
    if (!ok) throw RangeError("Invalid intervention: " + key);
  }
  if ("facility" in changes && !("supply" in changes))
    throw RangeError("Supply required");
  if ("supply" in changes)
    for (const p of list.filter((p) => p.type === 2))
      if (changes.facility == null || changes.facility === p.id)
        w.environment[p.id] = changes.supply;
  for (const key of ["policy", "contact"])
    if (key in changes) w.config[key] = changes[key];
  if (w.island && Object.keys(extra).length) retime(w, extra);
  w.meta.changes.push({ tick: w.tick, conditions: structuredClone(changes) });
}
export function fork(checkpoint, id, changes = {}, seed) {
  const cp =
    typeof checkpoint === "string" ? JSON.parse(checkpoint) : checkpoint;
  const setup = Object.fromEntries(
    Object.entries(changes).filter(([k]) => initial.includes(k)),
  );
  const restart = Object.keys(setup).length > 0;
  if (restart && (!cp.island || cp.tick !== 0))
    throw Error(
      "Geometry and population require a tick-zero island checkpoint",
    );
  const { population = cp.population, ...geography } = setup;
  if (
    restart &&
    (!Number.isInteger(population) || population < 1 || population > 3000)
  )
    throw RangeError("Invalid population");
  const w = restart
    ? new Simulation({
        seed: cp.seed,
        population,
        config: cp.config,
        island: { ...cp.island.c, ...geography },
      })
    : restore(cp);
  if (restart) {
    if (
      cp.air ||
      cp.epidemic ||
      cp.environment.some((x) => x !== 1) ||
      cp.ai ||
      cp.meta.changes.length
    )
      throw Error("Use a fresh reset for structural comparisons");
    w.meta.changes.push({ tick: 0, regenerated: true, conditions: setup });
  }
  if (typeof id !== "string" || !id.length || id.length > 96)
    throw Error("World name required");
  w.meta = {
    id,
    parent:
      typeof checkpoint === "string"
        ? JSON.parse(checkpoint).checkpoint
        : checkpoint.checkpoint,
    changes: [...w.meta.changes],
    branchTick: w.tick,
    modelVersion: version,
  };
  if (seed !== undefined) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
      throw Error("Invalid seed");
    w.seed = seed;
    w.random = randomStream(seed);
    if (w.epidemic) reseed(w, seed);
  }
  w.meta.startRng = w.random.state();
  intervene(
    w,
    Object.fromEntries(
      Object.entries(changes).filter(([k]) => !initial.includes(k)),
    ),
  );
  return w;
}
export function result(w, { health = true } = {}) {
  return {
    modelVersion: version,
    seed: w.seed,
    tick: w.tick,
    minute: w.minute,
    meta: structuredClone(w.meta),
    metrics: { ...metrics(w), ...(health && w.epidemic ? summary(w) : {}) },
    settings: structuredClone({
      config: w.config,
      island: w.island?.c,
      initialPopulation: w.air?.initial ?? w.agents.length,
    }),
    ...(w.island
      ? {
          od: { ...w.transit.od },
          contactDefinition: structuredClone(w.contacts.c),
        }
      : {}),
    agents: w.agents.map((a) => [
      a.i,
      a.act,
      a.goal.id,
      a.resources,
      a.health,
      a.contacts,
      Object.keys(a.memory.social).length,
    ]),
  };
}
export function difference(a, b) {
  const delta = {};
  for (const k in a.metrics)
    if (k !== "waves")
      delta[k] =
        a.metrics[k] == null || b.metrics[k] == null
          ? null
          : b.metrics[k] - a.metrics[k];
  delta.changedGoals =
    b.meta.changes.some((c) => c.regenerated) ||
    a.agents.length !== b.agents.length
      ? null
      : a.agents.filter(([i, , target]) => b.agents[i]?.[2] !== target).length;
  return delta;
}
export function trial(
  checkpoint,
  conditions,
  steps,
  index = 0,
  arm = "B",
  reportDay,
) {
  if (
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > maxTicks ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 99
  )
    throw Error("Invalid trial");
  const seed =
    index === 0
      ? undefined
      : (checkpoint.rng + Math.imul(index, 2654435761)) >>> 0;
  const w = fork(checkpoint, arm + (index + 1), conditions, seed);
  const from = w.minute;
  const output = result(runDays(w, steps, reportDay));
  if (w.contacts) {
    const window = summarize(w, { from });
    output.window = {
      from,
      to: w.minute,
      partial: window.partial,
      contexts: window.population.contexts,
    };
    const n = w.agents.length;
    Object.assign(output.metrics, {
      windowPartners: window.population.meanPartners,
      windowNearMinutesPerPerson: (window.population.minutes * 2) / n,
      windowDensity: n > 1 ? (2 * window.edges.length) / (n * (n - 1)) : 0,
    });
  }
  return output;
}
