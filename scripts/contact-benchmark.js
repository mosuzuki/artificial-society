import { Simulation } from "../src/model/engine.js";
import { summarize, matrix, network } from "../src/analysis.js";
import { snapshot, restore, version } from "../src/statistics.js";
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
const results = [];
for (const every of [1, 2, 4]) {
  const w = new Simulation({ config: { measure: { every } } });
  const start = performance.now();
  w.run(720);
  const ms = performance.now() - start;
  const rec = {
    every,
    ms,
    ticks: w.tick,
    starts: w.contacts.starts,
    minutes: w.contacts.minutes,
    boardings: w.transit.boardings,
    heap: process.memoryUsage().heapUsed,
    rng: w.random.state(),
  };
  results.push(rec);
  if (every === 2) {
    const r = restore(JSON.stringify(snapshot(w)));
    w.run(60);
    r.run(60);
    rec.reproduced = isDeepStrictEqual(snapshot(w), snapshot(r));
    assert(rec.reproduced);
    w.run(2100);
    const { population, edges } = summarize(w),
      n = network(1000, edges),
      m = matrix(w);
    rec.day = {
      ticks: w.tick,
      dropped: w.contacts.dropped,
      starts: w.contacts.starts,
      nearMinutes: w.contacts.minutes,
      sharedMinutes: w.contacts.sharedMinutes,
      boardings: w.transit.boardings,
      denied: w.transit.denied,
      alightings: w.transit.alightings,
      meanPartners: population.meanPartners,
      contexts: population.contexts,
      edges: edges.length,
      density: n.density,
      components: n.components,
      clustering: n.clustering,
      assortativity: n.assortativity,
      reciprocal: m.reciprocal,
      age: m.cells,
    };
    assert.equal(m.total, w.contacts.starts);
  }
}
assert.equal(new Set(results.map((r) => r.rng)).size, 1);
console.log(
  JSON.stringify(
    { version, seed: 42, population: 1000, node: process.version, results },
    null,
    2,
  ),
);
