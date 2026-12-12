import { Simulation } from "../src/model/engine.js";
import { snapshot, version } from "../src/statistics.js";
import { fork } from "../src/experiment.js";
import { summarize, network } from "../src/analysis.js";
import { metrics } from "../src/observation.js";
const base = new Simulation({ population: 240, seed: 42 }),
  cp = snapshot(base, "initial");
const changes = {
  control: {},
  A: { spacing: 0.87 },
  B: { vehicles: 1, headway: 30, capacity: 8 },
  C: { workStart: 570, schoolStart: 540, close: 1020 },
  D: { population: 360 },
  E: { policy: "utility" },
  E_crowded: { vehicles: 1, headway: 30, capacity: 8, policy: "utility" },
};
const arms = {};
for (const [key, settings] of Object.entries(changes)) {
  const w = fork(cp, key, settings).run(2880);
  const { population, edges } = summarize(w),
    graph = network(w.agents.length, edges);
  arms[key] = {
    meta: w.meta,
    seed: w.seed,
    area: w.island.c.area,
    density: w.island.density,
    ticks: w.tick,
    dropped: w.contacts.dropped,
    metrics: metrics(w),
    nearPartners: population.meanPartners,
    contexts: population.contexts,
    networkDensity: graph.density,
    clusters: graph.communities,
    clustering: graph.clustering,
  };
}
console.log(
  JSON.stringify(
    {
      version,
      seed: cp.seed,
      initialRng: cp.rng,
      area: cp.island.c.area,
      initialPopulation: cp.population,
      settings: cp.island.c,
      config: cp.config,
      measure: cp.contacts.c,
      arms,
    },
    null,
    2,
  ),
);
