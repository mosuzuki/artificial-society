import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { snapshot, restore } from "../src/statistics.js";
import { fork, intervene, trial, difference } from "../src/experiment.js";
import { observe } from "../src/observation.js";
import { csv } from "../src/data.js";
test("5 resume JSON during travel, including pending rewards and RNG", () => {
  const w = new Simulation({ island: false, population: 100 }).run(417),
    cp = snapshot(w);
  const moving = cp.activityCounts.moving;
  assert.ok(moving > 0);
  const r = restore(JSON.stringify(cp));
  w.run(1000);
  r.run(1000);
  console.log({
    moving,
    tick: r.tick,
    rng: r.random.state(),
    bytes: JSON.stringify(cp).length,
  });
  assert.deepEqual(snapshot(w), snapshot(r));
  assert.throws(() => restore({ ...cp, modelVersion: "bad" }));
  assert.throws(() => restore({ ...cp, rng: -1 }));
  assert.match(csv(r), /position/);
});
test("6 three forks, two paired replicates", () => {
  const w = new Simulation({ island: false, population: 60 }).run(210),
    cp = snapshot(w);
  const siblings = [
    fork(cp, "A"),
    fork(cp, "B", { supply: 0 }),
    fork(cp, "C", { contact: 0 }),
  ];
  siblings[0].agents[0].memory.social = {};
  siblings[0].agents[0].health = 0;
  assert.ok(siblings[1].agents[0].health > 0);
  assert.deepEqual(cp, snapshot(w));
  assert.throws(() => intervene(w, { supply: 0.4, tick: 5 }));
  assert.deepEqual(cp, snapshot(w));
  for (const i of [0, 1]) {
    const a = trial(cp, {}, 1300, i, "A"),
      b = trial(cp, { supply: 0 }, 1300, i);
    assert.equal(a.meta.startRng, b.meta.startRng);
    const delta = difference(a, b);
    assert.ok(delta.changedGoals > 0);
    console.log({ i, changed: delta.changedGoals, resources: delta.resources });
  }
});
test("Observation cannot modify the world", () => {
  const w = new Simulation({ island: false, population: 100 }).run(75),
    initial = snapshot(w);
  const data = observe(w);
  assert.equal(data.sample.length, 10);
  data.sample[0].health = 0;
  assert.deepEqual(snapshot(w), initial);
});
