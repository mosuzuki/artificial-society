import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { introduce } from "../src/model/disease.js";
import {
  counts,
  daily,
  summary,
  surveillance,
} from "../src/model/surveillance.js";
import { snapshot, restore } from "../src/statistics.js";
import { observe, activityCounts } from "../src/observation.js";
import { fork, trial } from "../src/experiment.js";
import {
  tables,
  healthTable,
  replicate,
  repetitionCSV,
} from "../src/health-research.js";
import { tableCSV } from "../src/data.js";
import { scientist } from "../src/scientist.js";
import { inputFor } from "../src/ai.js";
import { statusColor, colors } from "../src/health-colors.js";
const world = (population = 40) => new Simulation({ population });
const clinical = {
  chance: 0,
  latent: 10,
  incubation: 15,
  infectious: 300,
  symptoms: 1,
  moderate: 1,
  severe: 1,
  critical: 1,
  testing: 1,
  detection: 1,
  report: 1,
  deathReport: 1,
  delay: 90,
  beds: 2,
};
function balance(w) {
  const c = counts(w);
  assert.equal(c.dead + c.alive, c.initial);
  assert.equal(c.S + c.E + c.I + c.R, c.alive);
  assert.equal(c.current + c.recoveries + c.dead, c.infections);
  assert.equal(c.current, w.epidemic.active);
  assert.equal(c.inpatients, w.epidemic.bedsUsed);
  assert.ok(c.inpatients <= w.epidemic.profile.beds);
  assert.equal(
    c.alive,
    Object.values(activityCounts(w.agents)).reduce((a, b) => a + b, 0),
  );
  assert.equal(
    w.island.places.reduce((n, p) => n + p.occupancy, 0),
    w.agents.filter((a) => ["stay", "enter"].includes(a.mode)).length,
  );
  for (const b of w.transit.buses)
    assert.ok(b.passengers.every((i) => w.agents[i].mode === "bus"));
}
test("H1 · passive before introduction, old island checkpoint, no invisible activity after extinction", () => {
  const w = world().run(190);
  assert.equal(w.epidemic, undefined);
  assert.deepEqual(daily(w), []);
  const cp = snapshot(w);
  cp.modelVersion = "0.4.0";
  assert.deepEqual(snapshot(restore(cp)), snapshot(w));
  const baseline = restore(cp);
  introduce(w, 4, { chance: 0, symptoms: 0, latent: 2, infectious: 8 });
  w.run(240);
  baseline.run(240);
  assert.equal(w.random.state(), baseline.random.state());
  assert.equal(summary(w).ended, true);
  assert.equal(summary(w).infections, 4);
  assert.deepEqual(w.transit, baseline.transit);
  assert.deepEqual(w.contacts, baseline.contacts);
  assert.equal(w.tick, 430);
});
test("H2 · separated states, waning, repeat episodes, daily balance, colors", () => {
  const w = world(1);
  introduce(w, 1, {
    latent: 5,
    incubation: 15,
    infectious: 30,
    symptoms: 1,
    immuneMinutes: 20,
  });
  const a = w.agents[0],
    h = a.disease;
  assert.equal(statusColor(a), colors.E);
  w.run(16);
  assert.equal(h.clinical, "none");
  assert.equal(statusColor(a), colors.I);
  w.run(26);
  assert.equal(h.clinical, "mild");
  w.run(48);
  assert.equal(statusColor(a), colors.R);
  assert.ok(h.immunity > 0 && h.immunity < 1);
  w.run(50);
  assert.equal(statusColor(a), colors.S);
  introduce(w, 1);
  assert.equal(h.episodes.length, 2);
  assert.equal(summary(w).ever, 1);
  assert.equal(summary(w).infections, 2);
  w.run(2300);
  balance(w);
  assert.equal(daily(w).length, 2);
  assert.equal(daily(w)[0].infections, 2);
  assert.equal(daily(w)[1].newInfections, 0);
  const fixed = world(1);
  introduce(fixed, 1, {
    symptoms: 0,
    latent: 1,
    infectious: 4,
    immuneMinutes: 3,
    waning: false,
  });
  fixed.run(40);
  assert.equal(counts(fixed).R, 1);
});
test("H3 · only sampled proximity can create secondary events; daily and person records reconcile", () => {
  const w = world(100);
  introduce(w, 3, { latent: 1, infectious: 90, symptoms: 0, chance: 1 });
  w.run(230);
  balance(w);
  const cases = healthTable(w, "infections").rows;
  assert.ok(cases.length > 3);
  for (const e of cases.filter((x) => x.source != null)) {
    const origin = w.agents[e.source].disease.episodes[0];
    assert.ok(origin.infectious < e.infected);
  }
  const x = summary(w);
  assert.equal(
    x.infections,
    daily(w).reduce((s, r) => s + r.newInfections, 0),
  );
  assert.equal(x.recoveries, healthTable(w, "recovery").rows.length);
  assert.equal(x.ever, cases.length);
});
test("H4 · clinical events, death stops every activity and delayed notification survives", () => {
  const w = world();
  introduce(w, 32, { ...clinical, fatal: 1 });
  const personal = ({ home, work, goal, ...state }) => ({
    ...state,
    home: home.id,
    work: work.id,
    goal: goal.id,
  });
  let beds = 0;
  const stopped = new Map();
  for (let i = 0; i < 1050; i++) {
    w.step();
    balance(w);
    beds = Math.max(beds, w.epidemic.bedsUsed);
    for (const a of w.agents)
      if (a.mode === "dead" && !stopped.has(a.i))
        stopped.set(a.i, structuredClone(personal(a)));
  }
  assert.ok(beds > 0);
  assert.equal(stopped.size, 32);
  for (const [i, a] of stopped) {
    assert.deepEqual(personal(w.agents[i]), a);
    assert.equal(statusColor(a), colors.D);
    assert.ok(
      !Object.values(w.contacts.active).some((e) => e.a === i || e.b === i),
    );
  }
  const s = summary(w);
  assert.equal(s.dead, 32);
  assert.equal(s.reportedDeaths, 32);
  assert.equal(healthTable(w, "deaths").rows.length, 32);
  assert.ok(w.epidemic.published.every((m) => m.minute - m.origin === 90));
  console.log("H4", s.dead, s.alive, "peak beds", beds, s.reports);
});
test("H5/H7 · exact JSON restart with pending reports and a running branch, discharge and testing", () => {
  const w = world();
  introduce(w, 28, { ...clinical, fatal: 0 });
  w.run(380);
  assert.ok(w.epidemic.pending.length > 0);
  const cp = JSON.stringify(snapshot(w)),
    r = restore(cp),
    other = fork(cp, "branch", { vehicles: 0 });
  w.run(630);
  r.run(630);
  balance(w);
  assert.deepEqual(snapshot(w), snapshot(r));
  assert.equal(other.tick, 380);
  assert.equal(other.epidemic.active, 28);
  assert.equal(summary(w).recoveries, 28);
  const row = surveillance(w)[0];
  assert.ok(row.admissions > 0);
  assert.equal(row.discharges, row.admissions);
  assert.equal(row.diagnoses, row.reports);
  assert.equal(trial(JSON.parse(cp), {}, 10).metrics.alive, 40);
  assert.throws(() => restore({ ...JSON.parse(cp), epidemic: null }));
  console.log("H5", row);
});
test("H6 · repeated seeds, bounded trials, right-censored waves excluded from completed durations", () => {
  const cp = snapshot(world(24)),
    cfg = { runs: 4, steps: 70, settings: { ...clinical, fatal: 0 } };
  const r = replicate(cp, cfg);
  assert.deepEqual(r, replicate(cp, cfg));
  assert.equal(r.distributions.duration.n, 0);
  assert.ok(new Set(r.results.map((x) => x.start.diseaseSeed)).size === 4);
  const longer = replicate(cp, {
    runs: 5,
    steps: 940,
    imports: 12,
    settings: { ...clinical, fatal: 0.5 },
  });
  assert.ok(new Set(longer.results.map((x) => x.dead)).size > 1);
  assert.ok(
    longer.daily[0].p05 <= longer.daily[0].median &&
      longer.daily[0].median <= longer.daily[0].p95,
  );
  assert.match(tableCSV(repetitionCSV(longer)), /meta_modelVersion/);
});
test("H8 · passive reporting, observed and privileged capabilities, all research tables", () => {
  const a = world(),
    b = world();
  for (const [w, report] of [
    [a, 0],
    [b, 1],
  ]) {
    introduce(w, 30, { ...clinical, report, fatal: 0 });
    w.run(960);
  }
  assert.deepEqual(counts(a), counts(b));
  assert.deepEqual(a.agents, b.agents);
  assert.equal(summary(a).reports, 0);
  assert.ok(summary(b).reports > 0);
  assert.equal("newInfections" in observe(b).surveillance[0], false);
  const read = scientist(b),
    admin = scientist(b, { truth: true });
  assert.throws(() => read({ op: "burden" }));
  assert.throws(() => read({ op: "replicate", runs: 2, steps: 5 }));
  assert.equal(admin({ op: "replicate", runs: 2, steps: 5 }).runs, 2);
  assert.equal(admin({ op: "burden" }).summary.ever, 30);
  assert.equal(read({ op: "surveillance" })[0].reports, summary(b).reports);
  for (const t of tables) {
    const x = healthTable(b, t);
    assert.match(tableCSV(x), /meta_experiment/);
    assert.deepEqual(x, JSON.parse(JSON.stringify(x)));
  }
});
test("H9/H10 · subjective input excludes infection status, actual symptoms influence choices and memories", () => {
  const w = world();
  introduce(w, 30, { ...clinical, fatal: 0 });
  w.run(240);
  const traces = w.agents
    .flatMap((a) => a.traces)
    .filter((t) => t.state.perception.healthSignals?.symptoms === "mild");
  assert.ok(traces.some((t) => t.rows.some((r) => r.components.illness > 0)));
  const signal = inputFor(traces[0].state).perception.healthSignals;
  assert.deepEqual(Object.keys(signal).sort(), [
    "admitted",
    "symptoms",
    "test",
  ]);
  assert.ok(
    w.agents.some((a) => a.memory.episodic.some((e) => e.event === "symptoms")),
  );
  assert.ok(w.transit.boardings > 0);
  assert.ok(w.contacts.starts > 0);
  assert.ok(w.agents.some((a) => a.learning.attempts > 0));
});
test("H11 · a passenger death releases the seat and cannot resume on alighting", () => {
  const w = world(120);
  while (w.tick < 600 && !w.transit.buses.some((b) => b.passengers.length))
    w.step();
  const bus = w.transit.buses.find((b) => b.passengers.length);
  assert.ok(bus);
  const id = bus.passengers[0],
    a = w.agents[id];
  introduce(w, 120, { ...clinical, fatal: 1 });
  // Fixture: put this passenger exactly one tick before the terminal transition.
  a.disease.infection = "I";
  a.disease.clinical = "critical";
  a.disease.episodes[0].infectious = w.minute;
  a.disease.due.end = w.minute + 0.5;
  w.step();
  assert.equal(a.mode, "dead");
  assert.ok(!bus.passengers.includes(id));
  const coordinates = [a.x, a.z];
  w.run(120);
  assert.deepEqual([a.x, a.z], coordinates);
  balance(w);
});
test("H12 · midnight snapshots, reporting delay crossing a day, and observer isolation", () => {
  const w = world(12);
  introduce(w, 12, { ...clinical, fatal: 1, delay: 1440 });
  w.run(2160);
  const x = surveillance(w);
  assert.equal(x[0].reportedDeaths, 0);
  assert.equal(daily(w)[0].alive, 0);
  assert.equal(daily(w)[1].dead, 12);
  assert.equal(x[1].reportedDeaths, 0);
  w.run(1800);
  assert.equal(surveillance(w)[1].reportedDeaths, 12);
  const api = scientist(w);
  assert.equal(api({ op: "results" }).metrics, undefined);
  assert.throws(() => api({ op: "evaluateHealth", estimate: { dead: 1 } }));
  const truth = scientist(w, { truth: true });
  assert.equal(
    truth({ op: "evaluateHealth", estimate: { dead: 10 } }).dead.absoluteError,
    2,
  );
  assert.throws(() =>
    truth({ op: "evaluateHealth", estimate: { profile: 0 } }),
  );
});
