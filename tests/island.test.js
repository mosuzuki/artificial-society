import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { geography, land, elevation, path } from "../src/model/island.js";
import { snapshot, restore } from "../src/statistics.js";
import { fork, trial } from "../src/experiment.js";
import {
  events,
  contactState,
  sampleContacts,
  windowEvents,
} from "../src/model/contact.js";
import { summarize, network, matrix, axes } from "../src/analysis.js";
import { research, tableCSV } from "../src/data.js";
import { isDeepStrictEqual } from "node:util";
import { interact } from "../src/model/social.js";
test("coast, terrain, frontage and walking & bus graph connectivity", () => {
  for (const districts of [2, 3, 4]) {
    const g = geography(1000, {
      districts,
      spacing: 1.08,
      facilities: (districts + 1) * 32,
    });
    for (const p of g.places) {
      assert.ok(land(g, p.x, p.z));
      assert.ok(path(g, p.node, g.zones[0].stop).distance > 0);
      assert.equal(g.nodes[p.node].x, p.doorX);
    }
    for (const z of g.zones)
      assert.ok(
        Number.isFinite(path(g, z.stop, g.zones[0].stop, "bus").distance),
      );
    for (const e of g.edges) {
      const a = g.nodes[e.a],
        b = g.nodes[e.b];
      for (let k = 0; k <= 20; k++) {
        const x = a.x + ((b.x - a.x) * k) / 20,
          z = a.z + ((b.z - a.z) * k) / 20;
        assert.ok(land(g, x, z));
        assert.equal(elevation(g, x, z), 0);
        assert.ok(
          !g.places.some(
            (p) =>
              Math.abs(x - p.x) < p.width / 2 &&
              Math.abs(z - p.z) < p.depth / 2,
          ),
        );
      }
    }
  }
});
test("closed population, rooms, continuous travel, capacity and onboard measurement", () => {
  const w = new Simulation({
    population: 220,
    island: { capacity: 6, headway: 6 },
    config: { measure: { every: 1 } },
  });
  const g = w.island;
  let maxStep = 0;
  for (let t = 0; t < 540; t++) {
    const pos = w.agents.map((a) => [a.x, a.z]);
    w.step();
    const aboard = new Set();
    for (const b of w.transit.buses) {
      assert.ok(b.occupancy <= b.capacity);
      assert.equal(b.occupancy, b.passengers.length);
      for (const id of b.passengers) {
        assert.ok(!aboard.has(id));
        aboard.add(id);
        const a = w.agents[id];
        assert.equal(a.x, b.x);
        assert.equal(a.z, b.z);
        assert.equal(a.mode, "bus");
      }
    }
    const occupancy = g.places.map(() => 0);
    for (const a of w.agents) {
      if (["stay", "enter"].includes(a.mode)) occupancy[a.goal.id]++;
      assert.equal(aboard.has(a.i), a.mode === "bus");
      assert.ok(land(g, a.x, a.z));
      assert.ok(elevation(g, a.x, a.z) < 1e-9);
      const delta = Math.hypot(a.x - pos[a.i][0], a.z - pos[a.i][1]);
      maxStep = Math.max(maxStep, delta);
      assert.ok(delta <= 155 * 0.5 + 1e-8);
      if (a.mode === "walk") {
        for (const p of g.places)
          if (p.indoor && p.id !== a.trip.from)
            assert.ok(
              Math.abs(a.x - p.x) >= p.width / 2 - 1e-6 ||
                Math.abs(a.z - p.z) >= p.depth / 2 - 1e-6,
            );
      }
    }
    for (const p of g.places) {
      assert.equal(p.occupancy, occupancy[p.id]);
      assert.ok(p.occupancy <= p.capacity);
    }
  }
  for (const t of w.transit.trips) {
    const max = (t.duration - t.ride) * w.agents[t.id].speed + t.ride * 155;
    assert.ok(t.distance <= max + 1e-6, [t.id, t.distance, max]);
  }
  const t = w.transit;
  const contacts = Array.from(events(w.contacts));
  const bus = contacts.filter((e) => e.vehicle != null && e.type === "near");
  assert.ok(
    bus.length && contacts.some((e) => e.indoor && e.type === "shared"),
  );
  assert.ok(t.alightings > 0 && t.denied > 0);
  assert.ok(w.agents.some((a) => Object.keys(a.transport.penalty).length));
  console.log({
    board: t.boardings,
    alight: t.alightings,
    denied: t.denied,
    maxStep,
    nearBus: bus.length,
  });
});
function fixture(opts = {}) {
  const w = new Simulation({ population: 2 });
  w.contacts = contactState({ every: 1, ...opts });
  const [a, b] = w.agents;
  Object.assign(b, { goal: a.goal, room: a.room, x: a.x, z: a.z });
  const step = (d) => {
    b.x = a.x + d;
    w.minute += 0.5;
    sampleContacts(w);
  };
  return { w, a, b, step };
}
test("walls block proximity and room sharing, sustained near and separate shared bands", () => {
  const { w, a, b, step } = fixture();
  b.room = a.room + 1;
  step(0.1);
  assert.equal(w.contacts.starts, 0);
  b.room = a.room;
  for (const d of [0.5, 1.5, 1.5, 3, 6, 12]) step(d);
  const all = Array.from(events(w.contacts));
  const shared = all.find((e) => e.type === "shared"),
    near = all.filter((e) => e.type === "near");
  assert.equal(near.length, 1);
  assert.equal(near[0].duration, 1.5);
  assert.equal(near[0].min, 0.5);
  assert.ok(Math.abs(near[0].mean - 3.5 / 3) < 1e-9);
  assert.deepEqual(shared.bands, [0.5, 1, 0.5, 0.5, 0.5]);
  assert.equal(shared.duration, 3);
  step(0.5);
  interact(a, b, w, "exchange");
  assert.equal(w.contacts.physical, 1);
  assert.equal(summarize(w, { type: "physical" }).population.count, 1);
});
test("minimum duration, brief gaps and clipped windows", () => {
  const { w, step } = fixture({ minimum: 1, gap: 0.5 });
  step(1);
  step(4);
  step(1);
  step(4);
  step(4);
  step(0.5);
  const near = [...windowEvents(w.contacts, 360, 363)];
  assert.equal(near.length, 1);
  assert.equal(near[0].minutes, 1);
  assert.equal([...windowEvents(w.contacts, 360.5, 361.5)][0].minutes, 0.5);
  assert.equal(w.contacts.starts, 1);
});
test("matrix reciprocity, totals, weighted edges, exports and Brandes", () => {
  const w = new Simulation({ population: 80 }).run(440),
    r = summarize(w);
  assert.ok(r.edges.length);
  for (const axis of axes) {
    const m = matrix(w, axis);
    assert.ok(m.reciprocal);
    assert.equal(m.total, r.population.count);
    const cells = Object.values(m.cells).flatMap((row) => Object.values(row));
    assert.equal(
      cells.reduce((s, v) => s + v.count, 0),
      2 * r.population.count,
    );
    assert.equal(
      cells.reduce((s, v) => s + v.minutes, 0),
      2 * r.population.minutes,
    );
  }
  const n = network(4, [
    { a: 0, b: 1, minutes: 2 },
    { a: 1, b: 2, minutes: 3 },
  ]);
  assert.deepEqual(n.betweenness, [0, 1, 0, 0]);
  assert.equal(n.components, 2);
  assert.equal(n.weightedDegree[1], 5);
  for (const table of [
    "events",
    "network",
    "centrality",
    "matrix",
    "daily",
    "population",
    "metadata",
    "trips",
    "od",
    "rides",
    "occupancy",
    "trajectories",
  ]) {
    const data = research(w, table);
    assert.ok(data.rows.length, table);
    assert.match(tableCSV(data), /meta_modelVersion/);
  }
  console.log({
    count: r.population.count,
    minutes: r.population.minutes,
    edges: r.edges.length,
  });
});
test("JSON resumption with passengers, memory, contact windows, learning and forks", () => {
  const w = new Simulation({ population: 100 });
  while (w.tick < 500 && !w.transit.buses.some((b) => b.occupancy)) w.step();
  assert.ok(w.tick < 500);
  const cp = snapshot(w),
    r = restore(JSON.stringify(cp)),
    b = fork(cp, "alt", { capacity: 3, vehicles: 1, workStart: 540 });
  w.run(250);
  r.run(250);
  b.run(250);
  assert.ok(isDeepStrictEqual(snapshot(w), snapshot(r)));
  assert.notEqual(w.transit.buses.length, b.transit.buses.length);
  assert.ok(
    w.agents.some(
      (a) => a.history.length && a.traces.length && a.memory.episodic.length,
    ),
  );
  assert.throws(() => fork(cp, "resize", { area: 5 }));
  const init = snapshot(new Simulation({ population: 100 })),
    t = trial(
      init,
      { population: 120, area: 4, districts: 4, spacing: 0.9 },
      180,
    );
  assert.equal(t.metrics.population, 120);
  assert.equal(t.settings.island.area, 4);
});
test("midnight gap, minimum duration and event start attributed to original day", () => {
  const { w, step } = fixture({ minimum: 1, gap: 0.5 });
  w.minute = w.contacts.sampled = 1439.5;
  step(1);
  step(4);
  step(1);
  assert.equal(w.contacts.daily[0].minutes, 0.5);
  assert.equal(w.contacts.daily[1].minutes, 0.5);
  assert.equal(w.contacts.daily[0].count, 1);
  assert.equal(w.contacts.daily[1].count, 0);
});
test("contact definitions are passive and results are detached", () => {
  const a = new Simulation({ population: 80 }),
    b = new Simulation({
      population: 80,
      config: { measure: { every: 4, radius: 6 } },
    });
  a.run(242);
  b.run(242);
  assert.deepEqual(a.agents, b.agents);
  assert.equal(a.random.state(), b.random.state());
});
