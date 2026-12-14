import { surveillance } from "./model/surveillance.js";
import { append } from "./model/memory.js";
import { communities } from "./model/social.js";
export function activityCounts(agents) {
  const counts = { home: 0, work: 0, shop: 0, park: 0, moving: 0 };
  for (const a of agents)
    if (!a.away && a.mode !== "dead")
      if (a.disease?.admitted) counts.hospital = (counts.hospital ?? 0) + 1;
      else counts[a.route.length ? "moving" : a.act]++;
  return counts;
}
export function metrics(w) {
  const alive =
    w.air || w.epidemic
      ? w.agents.filter((a) => !a.away && a.mode !== "dead")
      : w.agents;
  const n = alive.length;
  let health = 0,
    resources = 0,
    squares = 0,
    age = 0,
    reward = 0,
    attempts = 0,
    success = 0,
    links = 0,
    trust = 0;
  for (const a of alive) {
    health += a.health;
    resources += a.resources;
    squares += a.resources ** 2;
    age += a.age;
    reward += a.learning.total;
    attempts += a.learning.attempts;
    success += a.learning.successes;
    for (const edge of Object.values(a.memory.social)) {
      links++;
      trust += edge.trust;
    }
  }
  return {
    population: n,
    ...activityCounts(w.agents),
    health: health / (n || 1),
    resources: resources / (n || 1),
    resourceSD: Math.sqrt(
      Math.max(0, squares / (n || 1) - (resources / (n || 1)) ** 2),
    ),
    age: age / (n || 1),
    reward: reward / (n || 1),
    attempts,
    success,
    links,
    trust: links ? trust / links : null,
    groups: communities(w.agents).length,
    ...(w.transit
      ? {
          boardings: w.transit.boardings,
          refused: w.transit.denied,
          completedTrips: Object.values(w.transit.od).reduce(
            (s, n) => s + n,
            0,
          ),
        }
      : {}),
    ...(w.contacts
      ? {
          nearEvents: w.contacts.starts,
          nearMinutes: w.contacts.minutes,
          sharedMinutes: w.contacts.sharedMinutes,
          touches: w.contacts.physical,
        }
      : {}),
    interactions: Object.values(w.socialCounts).reduce((s, x) => s + x, 0),
  };
}
export function record(w) {
  const { interval, frames, aggregate } = w.config;
  if (w.tick % interval !== 0) return;
  const frame = {
    tick: w.tick,
    minute: w.minute,
    world: w.meta.id,
    environment: [...w.environment],
    metrics: metrics(w),
    ...(w.island
      ? {
          occupancy: w.island.places.map((p) => p.occupancy),
          vehicles: w.transit.buses.map((b) => [b.id, b.x, b.z, b.occupancy]),
        }
      : {}),
  };
  if (!aggregate)
    frame.trajectories = w.agents
      .filter((a) => !a.away && a.mode !== "dead")
      .map((a) => [
        a.i,
        a.x,
        a.z,
        a.disease?.admitted ? "hospital" : a.act,
        a.goal.id,
        a.health,
        a.resources,
        !!a.route.length,
        a.mode ?? null,
      ]);
  append(w.frames, frame, frames);
}
// Deterministic systematic sample. Observation never consumes the simulation RNG.
export function observe(w, stride = 10) {
  if (!Number.isInteger(stride) || stride < 2 || stride > 1000)
    throw RangeError("Invalid sample stride");
  const sample = [];
  for (
    let i = w.seed % Math.min(stride, w.agents.length);
    i < w.agents.length;
    i += stride
  ) {
    const a = w.agents[i];
    if (a.away || a.mode === "dead") continue;
    sample.push({
      id: i,
      activity: a.disease?.admitted
        ? "hospital"
        : a.route.length
          ? "moving"
          : a.act,
      health: Math.round(a.health),
      x: Math.round(a.x / 10) * 10,
      z: Math.round(a.z / 10) * 10,
    });
  }
  return {
    tick: w.tick,
    minute: w.minute,
    stride,
    sample,
    ...(w.epidemic ? { surveillance: surveillance(w) } : {}),
  };
}
export function evaluateEstimate(w, estimate) {
  const m = metrics(w),
    errors = {};
  for (const [key, value] of Object.entries(estimate)) {
    if (
      !["health", "resources", "moving", "links", "population"].includes(key) ||
      !Number.isFinite(value)
    )
      throw RangeError("Invalid estimate");
    errors[key] = {
      estimate: value,
      truth: m[key],
      absoluteError: Math.abs(m[key] - value),
    };
  }
  return errors;
}
