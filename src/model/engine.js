import { randomStream } from "./random.js";
import { residents } from "./agents.js";
import { updateNeeds } from "./health.js";
import { decide } from "./decision.js";
import { move } from "./space.js";
import { coPresence } from "./social.js";
export const stepMinutes = 0.5;
export class Simulation {
  constructor({ seed = 42, population = 1000 } = {}) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
      throw RangeError("Seed must be a uint32");
    if (!Number.isSafeInteger(population) || population < 1)
      throw RangeError("Invalid population");
    this.seed = seed;
    this.random = randomStream(seed);
    this.minute = 360;
    this.tick = 0;
    this.agents = residents(population, this.minute, this.random);
    this.pairs = coPresence(this.agents);
  }
  step() {
    this.tick++;
    this.minute += stepMinutes;
    for (const a of this.agents) {
      updateNeeds(a, stepMinutes);
      decide(a, this.minute, this.random);
      move(a, stepMinutes);
    }
    this.pairs = coPresence(this.agents);
  }
}
