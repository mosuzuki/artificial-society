import { contactReceiver } from "../src/model/disease.js";
import test from "node:test";
import assert from "node:assert/strict";
import { snapshot, restore } from "../src/statistics.js";
import {
  compare,
  design,
  experiment,
  outcomes,
  exportOpen,
  datasets,
} from "../src/scenarios.js";
import { events } from "../src/model/contact.js";
import { population, days } from "../src/model/population.js";
import { counts, daily } from "../src/model/surveillance.js";
import { configurePolicies, restrict } from "../src/model/interventions.js";
import { tableCSV } from "../src/data.js";

const spec = {
  population: 48,
  seed: 42,
  seats: 8,
  flights: 2,
  initial: 0,
  hours: 3,
};
const block = { on: true, day: 1, rate: 100 };
test("aircraft manifest, terminal, city transit, outbound and exact in-flight replay", () => {
  const w = experiment(spec).run(16),
    s = w.air,
    f = s.flights[0];
  assert.equal(s.aircraft.status, "approach");
  assert.equal(population(w).present, 48);
  for (const i of f.inbound) {
    const a = w.agents[i];
    assert.equal(a.away, true);
    for (const k of ["x", "y", "z"]) assert.equal(a[k], s.aircraft[k]);
  }
  const copy = restore(JSON.stringify(snapshot(w)));
  w.run(44);
  assert.equal(s.aircraft.status, "disembark");
  assert.equal(s.arrivals, 8);
  for (const i of f.inbound) assert.equal(w.agents[i].goal.kind, "airport");
  w.run(114);
  assert.equal(s.aircraft.status, "boarding");
  assert.ok(f.booked.some((id) => w.agents[id].travel.phase === "boarding"));
  w.run(34);
  assert.deepEqual(s.aircraft.passengers, f.outbound);
  assert.equal(f.outbound.length, 2);
  for (const i of f.outbound) assert.equal(w.agents[i].x, s.aircraft.x);
  w.run(32);
  assert.equal(s.aircraft.status, "offshore");
  assert.equal(population(w).balance, 0);
  assert.ok([...events(w.contacts)].some((e) => e.context === "airport"));
  assert.ok(
    w.transit.trips.some(
      (t) =>
        t.origin === w.island.airport.district &&
        t.destination === 0 &&
        t.mode === "bus" &&
        t.success,
    ),
  );
  copy.run(224);
  assert.deepEqual(snapshot(w), snapshot(copy));
});
test("residents retain ID, memory, ties and health offshore and after delayed return", () => {
  const w = experiment({ ...spec, flights: 1 }).run(240);
  const id = w.air.flights[0].outbound[0],
    a = w.agents[id],
    memory = structuredClone(a.memory),
    health = structuredClone(a.disease);
  assert.equal(a.travel.status, "absent");
  configurePolicies(w, { border: block }, "live");
  w.run(2880);
  assert.equal(a.travel.status, "absent");
  assert.deepEqual(a.memory, memory);
  assert.deepEqual(a.disease, health);
  assert.ok(w.air.flights[1].denied.includes(id));
  assert.equal(w.air.flights[1].actual, 0);
  configurePolicies(w, {}, "live");
  w.run(2700);
  assert.equal(w.agents[id], a);
  assert.equal(a.travel.status, "returning");
  assert.equal(a.away, false);
  assert.deepEqual(a.memory, memory);
  assert.deepEqual(a.disease, health);
  assert.equal(
    w.air.movements.filter((m) => m.id === id && m.type === "arrival").length,
    1,
  );
  assert.equal(population(w).balance, 0);
});
test("zero rates leave actions, manifests, random streams and epidemic unchanged", () => {
  const base = { ...spec, initial: 4, external: "high" };
  const a = experiment(base),
    b = experiment({
      ...base,
      policies: Object.fromEntries(
        ["border", "mobility", "vaccine"].map((k) => [
          k,
          { ...block, rate: 0 },
        ]),
      ),
    });
  for (const w of [a, b]) w.run(400);
  assert.deepEqual(outcomes(a), outcomes(b));
  assert.deepEqual(a.air.movements, b.air.movements);
  assert.deepEqual(a.epidemic, b.epidemic);
  assert.deepEqual(a.agents, b.agents);
});
test("scheduled day 2 activation, vaccination denominator, closed entry and movement ledger survive restore", () => {
  const on = { ...block, day: 2 };
  const w = experiment({
    ...spec,
    policies: {
      vaccine: { ...on, rate: 60, effect: 100 },
      mobility: on,
      border: on,
    },
  }).run(2159);
  assert.equal(w.air.log.filter((e) => e.type === "start").length, 0);
  const n = population(w).present;
  w.step();
  const s = w.air;
  assert.equal(
    s.log.filter((e) => e.type === "start" && e.minute === 1440).length,
    3,
  );
  assert.equal(s.vaccinations.length, Math.round(0.6 * n));
  assert.equal(population(w).vaccinated, s.vaccinations.length);
  assert.ok(
    w.agents
      .filter((a) => a.vaccine)
      .every(
        (a) =>
          !a.disease.immunity &&
          a.disease.vaccinations.length === 1 &&
          a.vaccine.severeEffect === null,
      ),
  );
  assert.throws(() => configurePolicies(w, {}));
  const r = restore(JSON.stringify(snapshot(w)));
  r.run(930);
  w.run(930);
  assert.deepEqual(snapshot(w), snapshot(r));
  assert.equal(s.flights.at(-1).actual, 0);
  assert.equal(s.denied, 8);
  assert.ok(s.restrictedDecisions > 0);
  for (const d of days(w)) assert.equal(d.balance, 0);
  assert.equal(population(w).present, 48 + s.arrivals - s.departures);
});
test("optional choices only, food and care remain available", () => {
  const w = experiment({ ...spec, policies: { mobility: block } });
  const a = w.agents[0],
    clinic = w.island.places.find((p) => p.kind === "clinic"),
    shop = w.island.places.find((p) => p.type === 2),
    park = w.island.places.find((p) => p.kind === "park");
  const options = [a.home, a.work, clinic, shop, park].map((p) => ({
    target: p.id,
  }));
  a.hunger = a.thirst = 0;
  assert.deepEqual(restrict(w, a, options), options.slice(0, 3));
  a.hunger = 60;
  assert.deepEqual(restrict(w, a, options), options.slice(0, 4));
});
test("open stocks, origins, deaths, ledgers and daily files agree with individual histories", () => {
  const w = experiment({
    ...spec,
    initial: 12,
    seats: 32,
    external: "high",
    disease: {
      latent: 120,
      infectious: 720, // Short course to exercise deaths within 2300 ticks.
      chance: 0,
      symptoms: 1,
      moderate: 1,
      severe: 1,
      critical: 1,
      fatal: 1,
    },
  }).run(2300);
  const x = counts(w),
    rows = daily(w),
    all = w.agents.flatMap((a) => a.disease.episodes);
  assert.ok(x.dead > 0);
  assert.equal(x.dead, all.filter((e) => e.death != null).length);
  assert.equal(x.infections, all.length);
  assert.equal(
    x.ever,
    w.agents.filter((a) => a.disease.episodes.length).length,
  );
  assert.equal(x.current, w.epidemic.active);
  assert.equal(x.S + x.E + x.I + x.R, x.present);
  assert.equal(x.balance, 0);
  assert.equal(x.present, x.registered - x.absent + x.visitorsOnIsland);
  assert.ok(rows[0].external > 0);
  assert.equal(
    rows.reduce((t, d) => t + d.external + d.initialCases + d.local, 0),
    x.infections,
  );
  for (const key of datasets) {
    const t = exportOpen(w, key);
    assert.ok(tableCSV(t).includes("meta_seed"));
    assert.equal(t.meta.tick, w.tick);
  }
});
test("five independent arms paired within each seed", () => {
  const arms = design();
  arms.B.border.rate = 100;
  arms.D.vaccine.rate = 100;
  const result = compare({ ...spec, initial: 3 }, arms, 2);
  assert.equal(result.rows.length, 10);
  for (const i of [1, 2]) {
    const group = result.rows.filter((r) => r.replicate === i);
    for (const r of group) {
      assert.deepEqual(r.initialIds, group[0].initialIds);
      assert.equal(r.balance, 0);
    }
    assert.equal(group[0].arrivals, 8);
    assert.equal(group[1].arrivals, 0);
    assert.equal(group[2].doses, 0);
    assert.equal(group[3].doses, 48);
  }
  assert.notEqual(result.rows[0].seed, result.rows[5].seed);
  assert.equal(result.distribution.B.arrivals.max, 0);
});
test("outside scenario none with zero seeds generates no disease, high generates external events", () => {
  const w = experiment({ ...spec, seats: 32, external: "none" }).run(400);
  const v = experiment({ ...spec, seats: 32, external: "high" }).run(400);
  assert.equal(counts(w).ever, 0);
  assert.equal(w.air.arrivals, 32);
  assert.ok(v.air.total.external > 0);
  assert.equal(v.air.total.initialCases, 0);
  assert.equal(
    v.air.total.external,
    v.air.movements.filter((x) => x.external).length,
  );
});
test("vaccine protection is applied independently from recovery and severity", () => {
  const base = {
    ...spec,
    flights: 0,
    population: 20,
    initial: 1,
    disease: { chance: 1, latent: 1 },
  };
  const a = experiment({
    ...base,
    policies: { vaccine: { ...block, effect: 100 } },
  }).run(3);
  const b = experiment({
    ...base,
    policies: { vaccine: { ...block, effect: 0 } },
  }).run(3);
  // Present both arms with the very same synthetic near interval.
  for (const w of [a, b]) {
    const source = w.agents.find((a) => a.disease.infection === "I");
    const other = w.agents.find((a) => a.disease.infection === "S");
    assert.equal(counts(w).ever, 1);
    contactReceiver(w)(source, other, 0.5);
  }
  assert.equal(counts(a).vaccinated, 20);
  assert.equal(counts(a).ever, 1);
  assert.equal(counts(b).ever, 2);
  assert.equal(counts(a).immune, 0);
});
test("invalid open population ledgers, manifest and policies fail before loading", () => {
  const w = experiment(spec).run(4);
  for (const invalidate of [
    (s) => s.arrivals++,
    (s) => s.aircraft.passengers.push(0),
    (s) => (s.policy.border.day = -1),
  ]) {
    const cp = snapshot(w);
    invalidate(cp.air);
    assert.throws(() => restore(cp));
  }
});
