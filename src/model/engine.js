import { record } from "../observation.js";
import { randomStream } from "./random.js";
import { residents } from "./agents.js";
import { updateNeeds, metabolism } from "./health.js";
import { initialize } from "./cognition.js";
import { memoryDefaults } from "./memory.js";
import { decide } from "./decision.js";
import { decide as legacyDecision } from "./legacy.js";
import { places, move } from "./space.js";
import { weights, settle } from "./learning.js";
import { coPresence, seedTies, socialize, events } from "./social.js";
export const stepMinutes = 0.5;
export class Simulation {
  constructor({
    seed = 42,
    population = 1000,
    legacy = false,
    config = {},
  } = {}) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
      throw RangeError("Seed must be a uint32");
    if (!Number.isSafeInteger(population) || population < 1)
      throw RangeError("Invalid population");
    this.seed = seed;
    this.random = randomStream(seed);
    this.minute = 360;
    this.tick = 0;
    this.legacy = legacy;
    this.config = {
      interval: 120,
      frames: 24,
      aggregate: false,
      policy: "learning",
      contact: 0.5,
      events: 1500,
      history: 24,
      tieLifetime: 1440,
      traces: 3,
      ...config,
      reward: { ...weights, ...config.reward },
      memory: { ...memoryDefaults, ...config.memory },
    };
    this.environment = places.map(() => 1);
    this.agents = residents(population, this.minute, this.random);
    if (!legacy) for (const a of this.agents) initialize(a, this.random.rand);
    this.frames = [];
    this.meta = { id: "Original", parent: null, changes: [] };
    this.interactions = [];
    this.socialCounts = Object.fromEntries(events.map((e) => [e, 0]));
    this.lost = 0;
    if (!legacy) seedTies(this);
    this.pairs = coPresence(this.agents);
    if (this.tick) record(this);
  }
  step() {
    this.tick++;
    this.minute += stepMinutes;
    if (this.legacy) {
      for (const a of this.agents) {
        updateNeeds(a, stepMinutes);
        legacyDecision(a, this.minute, this.random);
        move(a, stepMinutes);
      }
      this.pairs = coPresence(this.agents);
      return;
    }
    const occupied = [];
    for (const a of this.agents) {
      if (!a.route.length) (occupied[a.goal.id] ??= []).push(a.i);
      metabolism(a, stepMinutes, this.minute, this.environment[a.goal.id]);
    }
    if (this.tick % 30 === 0) socialize(this, occupied);
    for (const a of this.agents) {
      if (!a.route.length && a.next <= this.minute) {
        const peers = occupied[a.goal.id];
        settle(a, this, peers.length);
        decide(a, this, peers);
      }
      move(a, stepMinutes);
    }
    this.pairs = coPresence(this.agents);
    if (this.tick) record(this);
  }
  run(steps) {
    for (let i = 0; i < steps; i++) this.step();
    return this;
  }
}
