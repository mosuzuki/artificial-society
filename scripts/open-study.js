import {
  compare,
  design,
  experiment,
  outcomes,
  presets,
} from "../src/scenarios.js";
import { snapshot, restore, version } from "../src/statistics.js";
import { counts } from "../src/model/surveillance.js";
import assert from "node:assert/strict";
const spec = {
  population: 1000,
  flights: 3,
  seats: 12,
  initial: 10,
  seed: 42,
  hours: 48,
  external: "medium",
  disease: presets.standard,
};
const w = experiment(spec);
const start = performance.now(),
  points = [];
for (let i = 0; i < 8; i++) {
  w.run(720);
  const x = counts(w);
  assert.equal(x.balance, 0);
  assert.equal(x.current, w.epidemic.active);
  assert.equal(x.S + x.E + x.I + x.R, x.present);
  points.push({
    tick: w.tick,
    elapsed: performance.now() - start,
    heap: process.memoryUsage().heapUsed,
    ...x,
  });
  console.error(w.tick, x.present, x.current);
}
const result = outcomes(w);
const cp = JSON.stringify(snapshot(w));
const r = restore(cp);
r.run(12);
w.run(12);
assert.deepEqual(snapshot(w), snapshot(r));
const study = compare(
  { ...spec, population: 120, hours: 36, initial: 4 },
  design(),
  3,
  (n) => console.error("Study", n),
);
console.log(
  JSON.stringify(
    {
      version,
      node: process.version,
      spec,
      points,
      result,
      bytes: cp.length,
      resumed: true,
      study,
    },
    null,
    2,
  ),
);
