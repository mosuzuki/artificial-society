import { places } from "./model/space.js";
import { stepMinutes } from "./model/engine.js";
export function activityCounts(agents) {
  const counts = { home: 0, work: 0, shop: 0, park: 0, moving: 0 };
  for (const a of agents) counts[a.route.length ? "moving" : a.act]++;
  return counts;
}
export function snapshot(model) {
  return {
    modelVersion: "0.3.0",
    seed: model.seed,
    stepMinutes,
    tick: model.tick,
    minute: model.minute,
    population: model.agents.length,
    activityCounts: activityCounts(model.agents),
    coPresentPairs: model.pairs,
    places: places.map((place) => ({ ...place })),
    residents: model.agents.map(({ home, work, goal, ...a }) => ({
      ...a,
      route: a.route.map((point) => [...point]),
      home: home.id,
      work: work.id,
      goal: goal.id,
    })),
  };
}
