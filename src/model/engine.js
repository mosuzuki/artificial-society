import { airport } from "./airport.js";
import { initializeAir, fly } from "./air.js";
import { startDay, activity } from "./population.js";
import { finishInterval } from "./surveillance.js";
import { progress, contactReceiver } from "./disease.js";
import { contactState, sampleContacts } from "./contact.js";
import { geography, assign } from "./island.js";
import { fleet, moveIsland } from "./mobility.js";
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
// Derived indexes never enter checkpoints. Keep original ID order and retain
// residents and arriving visitors, including those still aboard aircraft.
const rosters = new WeakMap();
function roster(w) {
  if (!w.air?.departures) return w.agents;
  let r = rosters.get(w);
  if (!r || r.n !== w.agents.length || r.out !== w.air.departures) {
    r = {
      n: w.agents.length,
      out: w.air.departures,
      list: w.agents.filter(
        (a) =>
          a.travel.role !== "visitor" ||
          !["left", "outbound"].includes(a.travel.status),
      ),
    };
    rosters.set(w, r);
  }
  return r.list;
}
export class Simulation {
  constructor({
    seed = 42,
    population = 1000,
    legacy = false,
    island = {},
    air = null,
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
      tripLimit: 16000,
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
    if (!legacy && island !== false) {
      this.island = geography(population, island);
      assign(this);
      if (air) airport(this.island);
      this.transit = fleet(this.island);
      this.contacts = contactState(config.measure);
      this.environment = this.island.places.map(() => 1);
    }
    this.frames = [];
    this.meta = { id: "Original", parent: null, changes: [] };
    this.interactions = [];
    this.socialCounts = Object.fromEntries(events.map((e) => [e, 0]));
    this.lost = 0;
    if (!legacy) seedTies(this);
    this.pairs = coPresence(this.agents);
    if (air && this.island) {
      initializeAir(this, air);
      startDay(this);
      activity(this);
    }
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

    if (this.air) startDay(this);
    if (this.epidemic) progress(this, roster(this));
    if (this.air) fly(this);
    const active = roster(this);
    const space = (a) =>
      this.island ? a.goal.id * 100000 + a.room : a.goal.id;
    let needRooms = this.tick % 30 === 0;
    const rooms = new Map();
    for (const a of active) {
      if (a.away || a.mode === "dead") continue;
      if (!a.route.length && a.next <= this.minute && !a.disease?.admitted)
        needRooms = true;
      metabolism(a, stepMinutes, this.minute, this.environment[a.goal.id]);
    }
    if (needRooms)
      for (const a of active) {
        if (
          !a.away &&
          a.mode !== "dead" &&
          !a.route.length &&
          !a.disease?.admitted
        ) {
          const key = space(a);
          if (!rooms.has(key)) rooms.set(key, []);
          rooms.get(key).push(a.i);
        }
      }
    if (this.tick % 30 === 0)
      socialize(
        this,
        this.island
          ? rooms.values()
          : [...rooms.keys()].sort((x, y) => x - y).map((id) => rooms.get(id)),
      );
    for (const a of active) {
      if (
        a.away ||
        a.travel?.phase ||
        a.mode === "dead" ||
        a.disease?.admitted ||
        a.disease?.test === "pending"
      )
        continue;
      if (!a.route.length && a.next <= this.minute) {
        const peers = rooms.get(space(a));
        settle(a, this, peers.length);
        decide(a, this, peers);
      }
      if (!this.island) move(a, stepMinutes);
    }
    if (this.island) {
      moveIsland(this, stepMinutes, active);
      if (this.tick % this.contacts.c.every === 0)
        sampleContacts(this, contactReceiver(this), active);
    }
    if (this.air) activity(this, active);
    if (this.epidemic) finishInterval(this);
    this.pairs = coPresence(active);
    if (this.tick) record(this);
  }
  run(steps) {
    for (let i = 0; i < steps; i++) this.step();
    return this;
  }
}
