import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { configure, validate, replay } from "../src/ai.js";
import { scientist } from "../src/scientist.js";
import { snapshot } from "../src/statistics.js";
const make = () =>
  new Simulation({ island: false, population: 1, config: { policy: "llm" } });
const wait = () => new Promise((resolve) => setTimeout(resolve, 15));
test("7 bounded provider, revalidation, fallback, deterministic applied-action replay", async () => {
  const w = make();
  configure(w, { count: 1, interval: 1 });
  w.run(60);
  await wait();
  const { input, output } = w.ai.logs[0];
  assert.ok(
    !("environment" in input) && !("agents" in input) && !("seed" in input),
  );
  assert.equal(Object.keys(input.beliefs).length, 1);
  for (const bad of [
    { target: 999 },
    { action: "fly" },
    { plan: [100] },
    { agents: [] },
    { message: 999 },
    { belief: { id: 999, quality: 1 } },
  ])
    assert.throws(() => validate({ ...output, ...bad }, input));
  w.run(300);
  await wait();
  assert.ok(w.ai.applied > 0);
  const r = make();
  replay(r, w.ai);
  r.run(360);
  assert.deepEqual(r.agents, w.agents);
  console.log({
    calls: w.ai.calls,
    applied: w.ai.applied,
    tokens: w.ai.tokens,
  });
  for (const decide of [
    async () => ({ target: -2 }),
    async () => {
      throw Error("private");
    },
    () => new Promise(() => {}),
  ]) {
    const x = make();
    configure(x, { timeout: 5 }, { decide });
    x.run(60);
    await wait();
    assert.equal(x.ai.failures, 1);
    assert.equal(x.agents[0].traces[0].policy, "learning");
    assert.ok(!JSON.stringify(x.ai).includes("private"));
  }
});
test("bounded scientist commands, detached data, root is protected", () => {
  const w = new Simulation({ island: false, population: 10 }),
    s = scientist(w),
    cp = snapshot(w);
  s({ op: "checkpoint", key: "start" });
  s({ op: "fork", other: "start", key: "B" });
  s({ op: "set", id: "B", changes: { contact: 0 } });
  s({ op: "run", id: "B", steps: 400 });
  const data = s({ op: "results", id: "B" });
  data.agents[0][1] = "x";
  assert.notEqual(s({ op: "results", id: "B" }).agents[0][1], "x");
  assert.equal(s({ op: "compare", other: "B" }).population, 0);
  assert.throws(() => s({ op: "set", changes: { supply: 0 } }));
  assert.throws(() => s({ op: "run", id: "B", steps: Infinity }));
  assert.throws(() => s({ op: "export" }));
  assert.deepEqual(snapshot(w), cp);
});
