import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Simulation } from "../src/model/engine.js";
import { snapshot, activityCounts } from "../src/statistics.js";
import { coPresence } from "../src/model/social.js";

test("default population reproduces the pre-refactor trajectory at noon", () => {
  const model = new Simulation({ island: false, legacy: true });
  for (let tick = 0; tick < 720; tick++) model.step();
  assert.equal(model.minute, 720);
  const states = model.agents.map((a) => [
    a.i,
    a.x,
    a.z,
    a.hunger,
    a.fatigue,
    a.act,
    a.route.length,
  ]);
  assert.equal(
    createHash("sha256").update(JSON.stringify(states)).digest("hex"),
    "0952cf0f2c2b4fc5ac69d0ba7128f1014350fe91a219bb2b697f5b681050559a",
  );
});
test("replay, bounds and conservation across a day boundary", () => {
  const first = new Simulation({ island: false, population: 30, seed: 7 }),
    second = new Simulation({ island: false, population: 30, seed: 7 });
  assert.notDeepEqual(
    first.agents,
    new Simulation({ island: false, population: 30, seed: 8 }).agents,
  );
  for (let t = 0; t < 2880; t++) {
    first.step();
    second.step();
    assert.equal(
      Object.values(activityCounts(first.agents)).reduce((a, b) => a + b),
      30,
    );
    for (const a of first.agents) {
      assert.ok(Math.abs(a.x) <= 120 && Math.abs(a.z) <= 120 && a.y === 0);
      assert.ok(
        a.hunger >= 0 && a.hunger <= 100 && a.fatigue >= 0 && a.fatigue <= 100,
      );
    }
  }
  assert.deepEqual(snapshot(first), snapshot(second));
});
test("co-presence counts unordered stationary pairs", () => {
  const resident = (id, moving = false) => ({
    goal: { id },
    route: moving ? [[0, 0]] : [],
  });
  assert.equal(
    coPresence([
      resident(0),
      resident(0),
      resident(0),
      resident(1),
      resident(0, true),
    ]),
    3,
  );
});
