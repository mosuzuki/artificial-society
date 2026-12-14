import { experiment, outcomes } from "../src/scenarios.js";
import assert from "node:assert/strict";
const w = experiment({ population: 100, initial: 0, external: "none" });
for (let day = 1; day <= 14; day++) {
  w.run(2880);
  const { present, arrivals, departures, balance, visitorsOnIsland, absent } =
    outcomes(w);
  console.log({
    day,
    present,
    arrivals,
    departures,
    balance,
    visitorsOnIsland,
    absent,
  });
  assert.equal(balance, 0);
  assert.equal(
    departures,
    w.air.flights.reduce((n, f) => n + f.outbound.length, 0),
  );
  assert.equal(
    arrivals,
    w.air.flights.reduce((n, f) => n + f.inbound.length, 0),
  );
  assert.ok(present < 172);
}
