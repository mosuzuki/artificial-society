import { restore, version } from "./statistics.js";
import { groups, places } from "./model/space.js";
import { randomStream } from "./model/random.js";
import { metrics } from "./observation.js";
export function intervene(w, changes) {
  const entries = Object.entries(changes);
  for (const [key, value] of entries) {
    let ok = false;
    if (key === "policy") ok = ["learning", "utility", "rule"].includes(value);
    if (["contact", "supply"].includes(key))
      ok = Number.isFinite(value) && value >= 0 && value <= 1;
    if (key === "facility")
      ok = Number.isInteger(value) && places[value]?.type === 2;
    if (!ok) throw RangeError("Invalid intervention: " + key);
  }
  if ("facility" in changes && !("supply" in changes))
    throw RangeError("Supply required");
  if ("supply" in changes)
    for (const p of groups[2])
      if (changes.facility == null || changes.facility === p.id)
        w.environment[p.id] = changes.supply;
  for (const key of ["policy", "contact"])
    if (key in changes) w.config[key] = changes[key];
  w.meta.changes.push({ tick: w.tick, conditions: structuredClone(changes) });
}
export function fork(checkpoint, id, changes = {}, seed) {
  const w = restore(checkpoint);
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
  }
  w.meta.startRng = w.random.state();
  intervene(w, changes);
  return w;
}
export function result(w) {
  return {
    modelVersion: version,
    seed: w.seed,
    tick: w.tick,
    minute: w.minute,
    meta: structuredClone(w.meta),
    metrics: metrics(w),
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
    delta[k] =
      a.metrics[k] == null || b.metrics[k] == null
        ? null
        : b.metrics[k] - a.metrics[k];
  delta.changedGoals = a.agents.filter(
    ([i, , target]) => b.agents[i]?.[2] !== target,
  ).length;
  return delta;
}
export function trial(checkpoint, conditions, steps, index = 0, arm = "B") {
  if (
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > 100000 ||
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
  return result(w.run(steps));
}
