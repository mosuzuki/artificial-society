import { Simulation } from "../src/model/engine.js";
import { snapshot } from "../src/statistics.js";
import { replicate } from "../src/health-research.js";
const cp = snapshot(new Simulation());
const experiment = replicate(cp, { runs: 3, steps: 8640, imports: 10 }, (n) =>
  console.error("Run", n),
);
console.log(JSON.stringify(experiment, null, 2));
