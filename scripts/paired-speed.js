// Alternate execution order every 120 steps to share changing host load.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const entries = [];
for (const root of [process.argv[2], "."]) {
  const load = (file) => import(pathToFileURL(resolve(root, "src", file)));
  const { experiment } = await load("scenarios.js");
  const { snapshot } = await load("statistics.js");
  const world = experiment({
    population: 1000,
    seed: 42,
    hours: 24,
    disease: {
      r0: 2.5,
      latent: 4320,
      infectious: 7200,
      incubation: 180,
      severeShare: 0.1428,
      ifr: 0.02,
    },
  });
  entries.push({ world, snapshot, ms: 0, cpu: 0 });
}
for (let i = 0; i < 24; i++) {
  for (const j of i % 2 ? [1, 0] : [0, 1]) {
    const e = entries[j];
    const start = performance.now(),
      cpu = process.cpuUsage();
    e.world.run(120);
    e.ms += performance.now() - start;
    const delta = process.cpuUsage(cpu);
    e.cpu += (delta.user + delta.system) / 1000;
  }
}
const samples = entries.map(({ world, snapshot, ms, cpu }) => ({
  ms,
  cpu,
  hash: createHash("sha256")
    .update(JSON.stringify(snapshot(world)))
    .digest("hex"),
}));
assert.equal(samples[0].hash, samples[1].hash);
console.log(JSON.stringify(samples));
