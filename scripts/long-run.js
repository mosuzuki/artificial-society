// Run identically on either revision. Long runs bypass the old UI stop.
import { experiment, outcomes } from "../src/scenarios.js";
import { snapshot } from "../src/statistics.js";
import { createHash } from "node:crypto";
const large = process.argv.includes("--large");
const w = experiment({
  hours: large ? 24 : 48,
  population: large ? 1000 : 10,
  initial: large ? 10 : 2,
  flights: large ? 3 : 0,
  seed: 42,
  disease: {
    latent: 4320,
    infectious: 7200,
    incubation: large ? 180 : 4380,
    ...(large ? { r0: 2.5, severeShare: 0.1428, ifr: 0.02 } : {}),
  },
});
let ms = 0;
for (let day = 1; day <= (large ? 1 : 365); day++) {
  const start = performance.now();
  w.run(2880);
  ms += performance.now() - start;
  if ([1, 7, 30, 100, 365].includes(day)) {
    const heap = process.memoryUsage().heapUsed;
    const json = JSON.stringify(snapshot(w));
    console.log(
      JSON.stringify({
        day,
        ms: Math.round(ms),
        tps: Math.round((w.tick * 1000) / ms),
        heap,
        bytes: Buffer.byteLength(json),
        balance: outcomes(w).balance,
        days: w.epidemic.days.length,
        hash: createHash("sha256").update(json).digest("hex"),
      }),
    );
  }
}
