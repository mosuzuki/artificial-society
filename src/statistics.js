import { places, types } from "./model/space.js";
import { randomStream } from "./model/random.js";
import { Simulation, stepMinutes } from "./model/engine.js";
import { activityCounts } from "./observation.js";
export { activityCounts };
export const version = "0.3.0";
export function snapshot(w, id = w.meta.id + "-" + w.seed + "-" + w.tick) {
  const { agents, random, pairs, ...world } = w;
  return structuredClone({
    ...world,
    modelVersion: version,
    checkpoint: id,
    stepMinutes,
    population: agents.length,
    rng: random.state(),
    activityCounts: activityCounts(agents),
    coPresentPairs: pairs,
    places,
    residents: agents.map(({ home, work, goal, ...a }) => ({
      ...a,
      home: home.id,
      work: work.id,
      goal: goal.id,
    })),
  });
}
const uint = (x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
const check = (test) => {
  if (!test) throw Error("Invalid or incompatible checkpoint");
};
export function restore(input) {
  const s =
    typeof input === "string" ? JSON.parse(input) : structuredClone(input);
  check(
    s?.modelVersion === version &&
      s.stepMinutes === stepMinutes &&
      uint(s.seed) &&
      uint(s.rng) &&
      uint(s.tick) &&
      s.minute === 360 + s.tick * stepMinutes,
  );
  check(
    JSON.stringify(s.places) === JSON.stringify(places) &&
      s.environment.length === places.length &&
      s.environment.every((x) => Number.isFinite(x) && x >= 0 && x <= 1),
  );
  check(
    s.residents.length === s.population &&
      s.population > 0 &&
      Array.isArray(s.frames) &&
      Array.isArray(s.meta.changes),
  );
  const w = Object.create(Simulation.prototype);
  for (const k of [
    "tick",
    "seed",
    "minute",
    "legacy",
    "config",
    "environment",
    "interactions",
    "socialCounts",
    "lost",
    "meta",
    "frames",
    "ai",
  ])
    if (Object.hasOwn(s, k)) w[k] = s[k];
  w.random = randomStream(s.rng);
  w.pairs = s.coPresentPairs;
  const policy = (x) =>
    ["utility", "learning", "rule", "llm", "hybrid"].includes(x);
  check(policy(w.config.policy));
  w.agents = s.residents.map((a, i) => {
    check(
      a.i === i &&
        Number.isFinite(a.x) &&
        Number.isFinite(a.z) &&
        Math.abs(a.x) <= 120 &&
        Math.abs(a.z) <= 120 &&
        a.y === 0 &&
        Number.isFinite(a.next) &&
        a.speed > 0 &&
        a.speed <= 1.4,
    );
    check(
      places[a.home]?.type === 0 &&
        places[a.work]?.type === 1 &&
        types[places[a.goal]?.type] === a.act &&
        a.route.length <= 5 &&
        a.route.every(
          (p) =>
            p.length === 2 &&
            p.every((x) => Number.isFinite(x) && Math.abs(x) <= 120),
        ),
    );
    if (!s.legacy)
      check(
        (!a.policy || policy(a.policy)) &&
          a.known.every((id) => Number.isInteger(id) && places[id]) &&
          a.memory.episodic.every((e) => Number.isFinite(e.timestamp)) &&
          Object.keys(a.memory.social).every(
            (k) => uint(+k) && +k < s.population,
          ) &&
          a.learning &&
          a.history,
      );
    return {
      ...a,
      home: places[a.home],
      work: places[a.work],
      goal: places[a.goal],
    };
  });
  return w;
}
