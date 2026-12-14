import { population } from "./model/population.js";
import { controls, validatePolicies } from "./model/interventions.js";
import { checkDisease } from "./model/disease.js";
import { places, types } from "./model/space.js";
import { randomStream } from "./model/random.js";
import { Simulation, stepMinutes } from "./model/engine.js";
import { activityCounts } from "./observation.js";
export { activityCounts };
export const version = "0.7.0";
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
    places: w.island?.places ?? places,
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
    (s?.modelVersion === version ||
      s?.modelVersion === "0.6.0" ||
      s?.modelVersion === "0.5.0" ||
      s?.modelVersion === "0.4.0" ||
      (s?.modelVersion === "0.3.0" && !s.island)) &&
      s.stepMinutes === stepMinutes &&
      uint(s.seed) &&
      uint(s.rng) &&
      uint(s.tick) &&
      (s.untilTick == null ||
        (Number.isInteger(s.untilTick) &&
          s.untilTick > 0 &&
          s.untilTick <= 365 * 2880)) &&
      s.minute === 360 + s.tick * stepMinutes,
  );
  check(
    JSON.stringify(s.places) === JSON.stringify(s.island?.places ?? places) &&
      s.environment.length === s.places.length &&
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
    "island",
    "transit",
    "contacts",
    "epidemic",
    "air",
    "untilTick",
  ])
    if (Object.hasOwn(s, k)) w[k] = s[k];
  w.random = randomStream(s.rng);
  w.pairs = s.coPresentPairs;
  const policy = (x) =>
    ["utility", "learning", "rule", "llm", "hybrid"].includes(x);
  check(policy(w.config.policy));
  const map = w.island?.places ?? places,
    limit = w.island ? w.island.radius * 1.25 : 120;
  w.agents = s.residents.map((a, i) => {
    check(
      a.i === i &&
        Number.isFinite(a.x) &&
        Number.isFinite(a.z) &&
        Math.abs(a.x) <= (a.away ? limit * 2 : limit) &&
        Math.abs(a.z) <= limit &&
        (a.away ? Number.isFinite(a.y) : a.y === 0) &&
        Number.isFinite(a.next) &&
        a.speed > 0 &&
        a.speed <= (w.island ? 65 : 1.4),
    );
    check(
      map[a.home]?.type === 0 &&
        map[a.work]?.type === 1 &&
        types[map[a.goal]?.type] === a.act &&
        a.route.length <= (w.island ? 256 : 5) &&
        a.route.every(
          (p) =>
            p.length === (w.island ? 3 : 2) &&
            p
              .slice(0, 2)
              .every((x) => Number.isFinite(x) && Math.abs(x) <= limit),
        ),
    );
    if (!s.legacy)
      check(
        (!a.policy || policy(a.policy)) &&
          a.known.every((id) => Number.isInteger(id) && map[id]) &&
          a.memory.episodic.every((e) => Number.isFinite(e.timestamp)) &&
          Object.keys(a.memory.social).every(
            (k) => uint(+k) && +k < s.population,
          ) &&
          a.learning &&
          a.history,
      );
    return {
      ...a,
      home: map[a.home],
      work: map[a.work],
      goal: map[a.goal],
    };
  });
  checkDisease(w);
  if (w.air) {
    const s = w.air,
      p = s.aircraft;
    validatePolicies(s.policy);
    check(
      w.island?.airport &&
        uint(s.initial) &&
        s.initial > 0 &&
        s.initial <= w.agents.length &&
        uint(s.rng) &&
        uint(s.mobilitySeed) &&
        Array.isArray(s.daily) &&
        s.daily.length > 0 &&
        controls.every(
          (k) =>
            s.policy[k] && (!s.active[k] || s.log[s.active[k] - 1]?.name === k),
        ) &&
        [p.x, p.y, p.z].every(Number.isFinite) &&
        p.capacity === s.config.seats &&
        p.passengers.length <= p.capacity &&
        new Set(p.passengers).size === p.passengers.length &&
        p.passengers.every(
          (i) => uint(i) && w.agents[i]?.mode === "air" && w.agents[i].away,
        ) &&
        w.agents.every(
          (a) =>
            a.travel?.role === (a.i < s.initial ? "resident" : "visitor") &&
            !!a.away === ["air", "offshore"].includes(a.mode),
        ) &&
        s.arrivals === s.movements.filter((m) => m.type === "arrival").length &&
        s.departures ===
          s.movements.filter((m) => m.type === "departure").length &&
        population(w).balance === 0,
    );
  } else check(!w.island?.airport && !w.agents.some((a) => a.away));
  return w;
}
