import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { remember, retrieve } from "../src/model/memory.js";
function choose(change) {
  const w = new Simulation({
    island: false,
    population: 1,
    seed: 17,
    config: { policy: "utility" },
  });
  const a = w.agents[0];
  a.next = 360;
  change(a, w);
  w.step();
  const t = a.traces.at(-1);
  assert.equal(t.selected, a.goal.id);
  assert.equal(
    Math.max(...t.rows.map((r) => r.utility)),
    t.rows.find((r) => r.target === t.selected).utility,
  );
  return t;
}
test("1 body, traits and local conditions independently affect choice", () => {
  const base = choose(() => {});
  const results = [
    (a) => (a.hunger = 99),
    (a) => Object.assign(a.personality, { sociability: 1, curiosity: 1 }),
    (a, w) => (w.environment[a.home.id] = 0),
  ].map(choose);
  console.log(
    "baseline and interventions",
    [base, ...results].map((t) => t.selected),
  );
  for (const t of results) assert.notEqual(t.selected, base.selected);
});
test("2 recall changes a decision at identical perception", () => {
  const base = choose((a, w) =>
    remember(a, 355, w.config.memory, {
      event: "experience",
      outcome: 0,
      crowd: 2,
      importance: 1,
      emotionalSignificance: 0,
    }),
  );
  const other = choose((a, w) =>
    remember(a, 355, w.config.memory, {
      event: "experience",
      outcome: -1,
      crowd: 2,
      importance: 1,
      emotionalSignificance: -1,
    }),
  );
  console.log("memory", base.selected, other.selected);
  assert.deepEqual(base.state.perception, other.state.perception);
  assert.notEqual(other.selected, base.selected);
  assert.equal(other.state.recalled[0].id, 1);
});
test("memory bounded, consolidated and forgotten", () => {
  const w = new Simulation({ island: false, population: 1 }),
    a = w.agents[0],
    c = w.config.memory;
  for (let t = 0; t < 60; t++)
    remember(a, t, c, { event: "experience", outcome: 0.6, crowd: 3 });
  assert.equal(a.memory.episodic.length, 32);
  assert.equal(a.memory.semantic[a.home.id].summary.n, 60);
  assert.equal(retrieve(a.memory, a.known, 60, c).length, 3);
  assert.equal(retrieve(a.memory, a.known, 3000, c).length, 0);
});
