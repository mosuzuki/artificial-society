import { Simulation } from "../src/model/engine.js";
import { snapshot, version } from "../src/statistics.js";
import { introduce } from "../src/model/disease.js";
import { daily, summary, surveillance } from "../src/model/surveillance.js";
import { replicate } from "../src/health-research.js";
import assert from "node:assert/strict";
const w = new Simulation(),
  start = performance.now();
introduce(w, 10);
const points = [];
for (let i = 0; i < 8; i++) {
  w.run(720);
  const x = summary(w);
  assert.equal(x.alive + x.dead, 1000);
  assert.equal(x.S + x.E + x.I + x.R, x.alive);
  assert.equal(x.infections, x.current + x.recoveries + x.dead);
  assert.equal(w.epidemic.active, x.current);
  assert.equal(x.inpatients, w.epidemic.bedsUsed);
  points.push({
    tick: w.tick,
    elapsedMs: performance.now() - start,
    heap: process.memoryUsage().heapUsed,
    ...x,
  });
  console.error(w.tick, x.current, x.ever, x.dead);
}
const cohort = new Simulation({ population: 120 });
const repeated = replicate(snapshot(cohort), {
  runs: 5,
  steps: 8640,
  imports: 5,
});
console.log(
  JSON.stringify(
    {
      version,
      node: process.version,
      population: 1000,
      seed: w.seed,
      profile: w.epidemic.profile,
      introductions: w.epidemic.introductions,
      points,
      daily: daily(w),
      observed: surveillance(w),
      repeated,
    },
    null,
    2,
  ),
);
