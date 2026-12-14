import test from "node:test";
import assert from "node:assert/strict";
import { experiment, compare } from "../src/scenarios.js";
import { horizon, complete, extend, ticksPerDay } from "../src/duration.js";
import { snapshot, restore } from "../src/statistics.js";
import { daily } from "../src/model/surveillance.js";

const spec = { population: 8, initial: 2, flights: 0, seed: 42 };
test("duration boundaries, unlimited and finite comparisons", () => {
  for (const days of [1, 7, 14, 30, 60, 100, 180, 365]) {
    assert.equal(
      experiment({ ...spec, hours: days * 24 }).untilTick,
      horizon(days),
    );
  }
  const w = experiment(spec);
  assert.equal(w.untilTick, 100 * ticksPerDay);
  assert.equal(w.epidemic.profile.latent, 4320);
  assert.equal(w.epidemic.profile.infectious, 7200);
  for (const d of [0, 1.5, 366, Infinity, NaN]) assert.throws(() => horizon(d));
  assert.throws(() => experiment({ ...spec, hours: 8761 }));
  assert.throws(() => compare({ ...spec, hours: null }));
});
test("extension and checkpoint yield the same state as uninterrupted execution", () => {
  const w = experiment({ ...spec, hours: 24 }).run(300);
  extend(w, 2);
  assert.throws(() => extend(w, 1));
  const copy = restore(snapshot(w));
  copy.run(horizon(2) - copy.tick);
  assert.ok(complete(copy));
  const ref = experiment({ ...spec, hours: 48 }).run(horizon(2));
  assert.deepEqual(snapshot(copy), snapshot(ref));
  extend(copy, null);
  const resumed = restore(snapshot(copy)).run(1);
  assert.equal(resumed.untilTick, null);
  assert.ok(!complete(resumed));
  assert.equal(daily(resumed).length, 3);
});
import { replicate } from "../src/health-research.js";
import { runDays } from "../src/duration.js";
test("worker day batches and repeat progress preserve fixed steps", () => {
  const w = experiment({ ...spec, hours: 48 });
  const days = [],
    runs = [];
  const r = replicate(
    snapshot(w),
    { runs: 2, steps: horizon(2) },
    (n) => runs.push(n),
    (d) => days.push(d),
  );
  assert.deepEqual(days, [1, 1]);
  assert.deepEqual(runs, [1, 2]);
  assert.deepEqual(r.results[0].daily, daily(runDays(w, horizon(2))));
});
test("visitor detail retention leaves disease, traffic and contact totals intact", () => {
  const spec2 = { ...spec, flights: 2, seats: 4 };
  const a = experiment(spec2),
    b = experiment(spec2);
  a.config.visitorLogDays = 1;
  b.config.visitorLogDays = 0;
  a.run(horizon(4));
  b.run(horizon(4));
  assert.ok(
    a.agents.some((x) => x.travel?.logsExpired && x.history.length === 0),
  );
  assert.deepEqual(a.air, b.air);
  assert.deepEqual(a.epidemic, b.epidemic);
  assert.deepEqual(a.contacts, b.contacts);
  assert.equal(a.random.state(), b.random.state());
});
