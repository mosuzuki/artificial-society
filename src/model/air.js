import { movement, unique } from "./population.js";
import { randomStream } from "./random.js";
import { residents } from "./agents.js";
import { initialize } from "./cognition.js";
import { depart, estimate } from "./mobility.js";
import { settle } from "./learning.js";
import { endContacts } from "./contact.js";
import { roomPoint } from "./island.js";
import { healthy, arrivalExposure } from "./disease.js";
import {
  applyPolicies,
  configurePolicies,
  affect,
  protection,
} from "./interventions.js";

export const outside = { none: 0, low: 0.02, medium: 0.08, high: 0.2 };
export function initializeAir(w, config) {
  const {
    stayDays = 1,
    flights = 3,
    seats = 12,
    external = "none",
    policies = {},
  } = config;
  if (
    !Number.isFinite(stayDays) ||
    stayDays < 0.1 ||
    stayDays > 30 ||
    !Number.isInteger(flights) ||
    flights < 0 ||
    flights > 8 ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > 48 ||
    !Object.hasOwn(outside, external)
  )
    throw Error("Invalid flight settings");
  w.air = {
    initial: w.agents.length,
    seed: w.seed,
    rng: (w.seed ^ 0x73ffcc) >>> 0,
    mobilitySeed: (w.seed ^ 0x8237ab) >>> 0,
    config: { flights, seats, external, stayDays },
    next: flights ? 360 : null,
    flights: [],
    movements: [],
    log: [],
    active: {},
    affected: {},
    vaccinations: [],
    restrictedDecisions: 0,
    aircraft: {
      id: "AS-1",
      flightId: null,
      status: "offshore",
      x: 0,
      z: 0,
      y: 0,
      capacity: seats,
      passengers: [],
    },
    daily: [],
    arrivals: 0,
    departures: 0,
    planned: 0,
    denied: 0,
    peak: 0,
    minutesActive: 0,
  };
  for (const a of w.agents)
    a.travel = { role: "resident", status: "permanent" };
  configurePolicies(w, policies);
}
const hub = (w) => w.island.places[w.island.airport.terminal];
function visitor(w, r) {
  const g = w.island,
    s = w.air,
    i = w.agents.length,
    a = residents(1, w.minute, r)[0];
  a.i = i;
  initialize(a, r.rand);
  const home = g.places[g.airport.hotel],
    work = r.pick(g.places.filter((x) => x.kind === "office"));
  const h = {
    id: g.households.length,
    home: home.id,
    room: (i - s.initial) % home.rooms,
    members: [i],
  };
  g.households.push(h);
  home.households.push(h.id);
  home.residents.push(i);
  Object.assign(a, {
    home,
    work,
    goal: home,
    act: "home",
    household: h.id,
    district: home.district,
    occupation: "visitor",
    room: null,
    x: home.x,
    y: 0,
    z: home.z,
    mode: "air",
    away: true,
    speed: 31 + 34 * r.rand(),
    trip: null,
    trail: [],
    transport: { preference: r.rand(), penalty: {}, history: [] },
    known: [
      home.id,
      work.id,
      ...g.places.filter((p) => !p.district && p.type >= 2).map((p) => p.id),
    ],
    travel: {
      role: "visitor",
      status: "inbound",
      stay: Math.round(1440 * (s.config.stayDays ?? 1)),
    },
  });
  if (w.epidemic) a.disease = healthy();
  w.agents.push(a);
  return a;
}
function prepare(w, t) {
  const s = w.air,
    c = s.config,
    r = randomStream(s.rng),
    plane = s.aircraft;
  const id = s.flights.length + 1;
  const inbound = w.agents
    .filter((a) => a.travel.status === "absent" && a.travel.returnAt <= t + 30)
    .sort((a, b) => a.travel.returnAt - b.travel.returnAt);
  const f = {
    id,
    aircraft: plane.id,
    start: t,
    arrival: t + 30,
    departure: t + 90,
    capacity: c.seats,
    planned: c.seats,
    denied: [],
    inbound: [],
    booked: [],
    outbound: [],
    status: "approach",
  };
  // Defer new visitor demand when previous visitors are overdue.
  const backlog = w.agents.filter(
    (a) =>
      a.travel.role === "visitor" &&
      !a.away &&
      a.mode !== "dead" &&
      a.travel.leaveAt < f.arrival,
  ).length;
  f.planned = Math.min(c.seats, Math.max(inbound.length, c.seats - backlog));
  s.planned += f.planned;
  for (let k = 0; k < f.planned; k++) {
    const a = inbound[k];
    const denied = s.active.border && r.rand() < s.policy.border.rate / 100;
    if (denied) {
      const ref = a?.i ?? "request-" + id + "-" + k;
      f.denied.push(ref);
      s.denied++;
      affect(w, "border", ref);
      continue;
    }
    const b = a ?? visitor(w, r);
    b.travel.status = a ? "returning" : "inbound";
    b.mode = "air";
    f.inbound.push(b.i);
  }
  const eligible = (a) =>
    !a.away &&
    a.mode === "stay" &&
    !a.disease?.admitted &&
    a.disease?.test !== "pending" &&
    !a.travel.phase;
  const due = w.agents
    .filter(
      (a) =>
        a.travel.role === "visitor" &&
        a.travel.leaveAt <= f.departure &&
        a.goal !== hub(w) &&
        eligible(a),
    )
    .sort((a, b) => a.travel.leaveAt - b.travel.leaveAt);
  const available = w.agents.filter(
    (a) =>
      a.travel.role === "resident" &&
      a.travel.status === "permanent" &&
      a.goal !== hub(w) &&
      eligible(a),
  );
  const parties = due.slice(0, c.seats);
  for (
    let k = 0;
    k < Math.ceil(c.seats / 4) && available.length && parties.length < c.seats;
    k++
  ) {
    const i = Math.floor(r.rand() * available.length);
    parties.push(available[i]);
    available[i] = available.at(-1);
    available.pop();
  }
  for (const a of parties) {
    const p = hub(w),
      m = estimate(w, a, p);
    settle(a, w, Math.max(1, a.goal.occupancy));
    a.act = "park";
    a.intention = {
      action: "depart",
      target: p.id,
      since: w.minute,
      until: f.departure,
    };
    a.pending = { learn: false };
    a.travel.phase = "toGate";
    a.travel.flight = id;
    if (a.travel.role === "resident") a.travel.status = "departing";
    depart(w, a, { target: p.id, mobility: m });
    a.pending = null;
    f.booked.push(a.i);
  }
  Object.assign(plane, {
    flightId: id,
    arrival: f.arrival,
    departure: f.departure,
    passengers: [...f.inbound],
  });
  s.rng = r.state();
  s.flights.push(f);
  s.next =
    360 +
    1440 * Math.floor(id / c.flights) +
    Math.floor((960 * (id % c.flights)) / c.flights);
}
const infected = (a) => ["I", "E"].includes(a.disease?.infection);
function enter(w, f, a, r) {
  const s = w.air,
    h = a.disease,
    p = hub(w),
    v = a.travel;
  unique(w, "facilityUsers", a.i);
  unique(w, "outings", a.i);
  a.away = false;
  a.mode = "stay";
  a.goal = p;
  a.act = "park";
  a.room = 0;
  p.occupancy++;
  a.y = 0;
  a.trail = [[a.x, a.z]];
  a.next = w.minute + 5;
  v.status = v.role === "visitor" ? "visitor" : "returning";
  v.arrival = w.minute;
  v.phase = "arrivals";
  v.flight = f.id;
  if (v.role === "visitor") v.leaveAt = w.minute + v.stay;
  if (h) {
    if (h.infection === "R")
      h.pausedImmune = (h.pausedImmune ?? 0) + w.minute - v.left;
    if (infected(a)) {
      for (const k of Object.keys(h.due))
        if (h.due[k] != null) h.due[k] += w.minute - v.left;
      if (w.epidemic.active++ === 0)
        w.epidemic.waves.push({ start: w.minute, end: null });
    }
    if (
      h.infection === "S" &&
      r.rand() < outside[s.config.external] * protection(a)
    )
      arrivalExposure(w, a);
  }
  s.arrivals++;
  movement(w, {
    minute: w.minute,
    flight: f.id,
    id: a.i,
    role: v.role,
    type: "arrival",
    status: h?.infection ?? null,
    external: h?.episodes.at(-1)?.infected === w.minute,
    plannedExit: v.leaveAt ?? null,
  });
}
function leave(w, f, a) {
  const s = w.air,
    v = a.travel;
  hub(w).occupancy--;
  endContacts(w.contacts, a.i);
  if (infected(a)) w.epidemic.active--;
  a.away = true;
  a.mode = "air";
  a.room = null;
  v.phase = null;
  v.left = w.minute;
  v.status = "outbound";
  if (v.role === "resident") v.returnAt = f.arrival + 1440;
  f.outbound.push(a.i);
  s.departures++;
  movement(w, {
    minute: w.minute,
    flight: f.id,
    id: a.i,
    role: v.role,
    type: "departure",
    status: a.disease?.infection ?? null,
    stay: v.arrival == null ? null : w.minute - v.arrival,
    returnAt: v.returnAt ?? null,
  });
}
function interpolate(obj, t, points) {
  for (let j = 1; j < points.length; j++) {
    const [a, x, y, z] = points[j - 1],
      [b, u, v, h] = points[j];
    if (t <= b) {
      const k = Math.max(0, (t - a) / (b - a));
      obj.x = x + (u - x) * k;
      obj.y = y + (v - y) * k;
      obj.z = z + (h - z) * k;
      return;
    }
  }
}
function flight(w, f, t) {
  const s = w.air,
    p = s.aircraft,
    k = w.island.scale;
  const points = [
    [0, -1510, 240, -450],
    [16, -704, 4, -450],
    [23, -400, 4, -450],
    [30, -400, 4, -386],
    [90, -400, 4, -386],
    [96, -400, 4, -450],
    [103, -205, 4, -450],
    [118, 1400, 295, -450],
  ];
  const status =
    t < 16
      ? "approach"
      : t < 23
        ? "landing"
        : t < 30
          ? "taxi in"
          : t < 34
            ? "disembark"
            : t < 86
              ? "parked"
              : t < 90
                ? "boarding"
                : t < 96
                  ? "taxi out"
                  : t < 103
                    ? "takeoff"
                    : t < 118
                      ? "climb"
                      : "offshore";
  p.status = f.status = status;
  interpolate(
    p,
    t,
    points.map(([m, x, y, z]) => [m, x * k, y * k, z * k]),
  );
  for (const i of p.passengers) {
    const a = w.agents[i];
    a.x = p.x;
    a.y = p.y;
    a.z = p.z;
  }
  if (t === 30) {
    const r = randomStream(s.rng);
    for (const i of f.inbound) enter(w, f, w.agents[i], r);
    s.rng = r.state();
    p.passengers = [];
    f.actual = f.inbound.length;
  }
  const b = hub(w);
  if (t >= 30 && t <= 34)
    for (const i of f.inbound) {
      const a = w.agents[i],
        [x, z] = roomPoint(b, 0, i);
      if (a.mode === "dead" || a.disease?.admitted) continue;
      interpolate(a, t, [
        [30, p.x, 0, p.z],
        [32, b.x, 0, b.z - b.depth / 2],
        [34, x, 0, z],
      ]);
      if (t === 34) {
        a.travel.phase = null;
        if (a.travel.role === "resident") a.travel.status = "permanent";
        delete a.travel.returnAt;
        a.next = w.minute;
      }
    }
  for (const id of f.booked) {
    const a = w.agents[id],
      v = a.travel;
    if (a.mode === "dead" || a.away || a.goal !== b || a.mode !== "stay")
      continue;
    if (v.phase === "toGate") {
      v.phase = "departures";
      v.gateAt = w.minute;
      a.room = 1;
    }
    if (v.phase === "departures" && w.minute - v.gateAt >= 2) {
      v.phase = "lounge";
      a.room = 2;
    }
    if (v.phase === "lounge") {
      const [x, z] = roomPoint(b, 2, id);
      interpolate(a, Math.min(4, w.minute - v.gateAt), [
        [2, ...[roomPoint(b, 1, id)[0], 0, roomPoint(b, 1, id)[1]]],
        [4, x, 0, z],
      ]);
      if (t === 86 && w.minute - v.gateAt >= 4) v.phase = "boarding";
    }
    if (v.phase === "boarding") {
      const [x, z] = roomPoint(b, 2, id);
      interpolate(a, t, [
        [86, x, 0, z],
        [88, b.x, 0, b.z - b.depth / 2],
        [90, p.x, 0, p.z],
      ]);
      if (t === 90) leave(w, f, a);
    }
  }
  if (t === 90) {
    p.passengers = [...f.outbound];
    for (const i of f.booked) {
      const a = w.agents[i];
      if (a.away || a.mode === "dead") continue;
      a.travel.phase = null;
      if (a.travel.role === "resident") a.travel.status = "permanent";
      if (!a.trip) a.next = w.minute;
    }
  }
  if (t === 118) {
    for (const i of p.passengers) {
      const a = w.agents[i];
      a.mode = "offshore";
      a.y = 0;
      a.travel.status = a.travel.role === "visitor" ? "left" : "absent";
    }
    p.passengers = [];
    f.status = "complete";
  }
}
export function fly(w) {
  const s = w.air;
  applyPolicies(w);
  if (s.next != null && s.next < w.minute) prepare(w, s.next);
  const f = s.flights.at(-1);
  if (f && f.status !== "complete") flight(w, f, w.minute - f.start);
}
