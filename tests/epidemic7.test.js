import test from "node:test";
import assert from "node:assert/strict";
import { experiment, outcomes } from "../src/scenarios.js";
import { daily, counts } from "../src/model/surveillance.js";
import { snapshot, restore } from "../src/statistics.js";
import { statusColor, colors } from "../src/health-colors.js";
const disease = {
  r0: 0,
  ifr: 0.5,
  severeShare: 1,
  symptoms: 1,
  latent: 12,
  incubation: 15,
  infectious: 260,
  beds: 1,
};
test("hospital cohort, ambulance, discharge, inpatient death and offshore import at zero", () => {
  const w = experiment({
    population: 40,
    initial: 40,
    disease,
    external: "high",
    seats: 32,
  });
  let peak = 0;
  for (let i = 0; i < 800; i++) {
    w.step();
    const x = counts(w);
    assert.equal(x.severe, x.inpatients);
    assert.equal(x.inpatients, w.epidemic.bedsUsed);
    assert.equal(x.balance, 0);
    assert.equal(x.current, w.epidemic.active);
    peak = Math.max(peak, x.inpatients);
    for (const a of w.agents.filter((a) => a.disease.admitted)) {
      assert.equal(a.goal.kind, "clinic");
      assert.equal(a.mode, "stay");
      assert.equal(a.trip, null);
      assert.equal(statusColor(a), colors.H);
      assert.ok(Math.abs(a.x - a.goal.x) <= a.goal.width / 2);
      assert.ok(Math.abs(a.z - a.goal.z) <= a.goal.depth / 2);
      assert.ok(
        !w.interactions.some(
          (e) => e.minute === w.minute && [e.from, e.to].includes(a.i),
        ),
      );
    }
    if (i === 385)
      assert.deepEqual(
        snapshot(restore(JSON.stringify(snapshot(w)))),
        snapshot(w),
      );
  }
  const d = daily(w)[0];
  console.log({
    peak,
    admissions: d.admissions,
    discharges: d.discharges,
    deaths: d.dead,
    external: d.external,
    local: d.local,
  });
  assert.ok(peak > 1 && d.external > 0 && d.discharges > 0 && d.dead > 0);
  assert.equal(d.local, 0);
  assert.equal(d.inpatientDeaths, d.dead);
  assert.equal(d.admissions, d.discharges + d.dead + d.inpatients);
  assert.equal(outcomes(w).ever, 40 + d.external);
});
test("nominal R0 reference expectation, bounds and step", () => {
  for (const r0 of [0, 0.1, 2.5, 30]) {
    const p = experiment({ population: 12, disease: { ...disease, r0 } })
      .epidemic.profile;
    assert.ok(
      Math.abs(60 * (1 - (1 - p.chance) ** ((30 * p.infectious) / 720)) - r0) <
        1e-9,
    );
  }
  for (const r0 of [-1, 0.12, 31])
    assert.throws(() =>
      experiment({ population: 12, disease: { ...disease, r0 } }),
    );
});
