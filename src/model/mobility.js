import { distance, unique } from "./population.js";
import { path, routeDistance, roomPoint, open, hours } from "./island.js";
import { types } from "./space.js";
import { append, remember } from "./memory.js";
export const modes = {
  walk: { active: true },
  bus: { active: true },
  bicycle: { active: false },
  car: { active: false },
};
const keep = (w, list, event) => append(list, event, w.config.tripLimit);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const stop = (g, d) => g.nodes[g.zones[d].stop];
function nextSlot(now, first, last, period) {
  const day = Math.floor(now / 1440) * 1440,
    slot =
      first + Math.max(0, Math.ceil((now - day - first) / period)) * period;
  return slot <= last ? day + slot : day + 1440 + first;
}
export function fleet(g) {
  const routes = [],
    buses = [],
    c = g.c;
  for (let d = 1; d < g.zones.length; d++) {
    const stops = [g.zones[d].stop, g.zones[0].stop],
      k = d === 2 ? 1.25 : d === 3 ? 0.9 : 1;
    const line = {
      id: d,
      stops,
      headway: c.headway * k,
      first: c.first,
      last: c.last,
      vehicles:
        d === g.airport?.district && c.lines
          ? Math.min(2, c.vehicles)
          : d <= c.lines
            ? c.vehicles
            : 0,
    };
    routes.push(line);
    for (let i = 0; i < line.vehicles; i++) {
      const { x, z } = stop(g, d),
        period = line.headway * line.vehicles;
      if (c.first + i * line.headway > c.last) break;
      buses.push({
        id: buses.length,
        routeId: d,
        capacity: c.capacity,
        passengers: [],
        occupancy: 0,
        speed: 0,
        x,
        z,
        route: [],
        at: d,
        nextStop: 0,
        timetable: { first: c.first + i * line.headway, last: c.last, period },
        depart: c.first + i * line.headway,
        boardings: 0,
        distance: 0,
      });
    }
  }
  return {
    routes,
    buses,
    trips: [],
    rides: [],
    od: {},
    denied: 0,
    rejected: 0,
    boardings: 0,
    alightings: 0,
  };
}
const footSpeed = (a, c) => a.speed * (1 - 0.25 * c.rain);
export function estimate(w, a, to) {
  const g = w.island,
    c = g.c,
    from = a.goal,
    walk = footSpeed(a, c);
  const direct = routeDistance(g, from.node, to.node);
  const doors = 23 * g.scale * 2;
  const walkDistance = direct + doors;
  const cost = walkDistance / walk,
    wet = 1 + 0.6 * c.rain + (0.9 * a.fatigue) / 100;
  const score = cost * wet;
  const result = {
    mode: "walk",
    distance: walkDistance,
    minutes: cost,
    walkCost: score,
    fare: 0,
    rain: c.rain,
    fatigue: a.fatigue,
    preference: a.transport.preference,
  };
  if (from === to) return { ...result, distance: 0, minutes: 0, walkCost: 0 };
  if ((from.district === 0) === (to.district === 0) || a.resources < c.fare)
    return result;
  const d = from.district || to.district,
    line = w.transit.routes[d - 1];
  if (!line.vehicles) return result;
  const left = routeDistance(g, from.node, g.zones[from.district].stop),
    right = routeDistance(g, g.zones[to.district].stop, to.node);
  const t = w.minute + (left + doors / 2) / walk;
  if (t % 1440 > line.last || t % 1440 < line.first - 20) return result;
  const ride = routeDistance(g, ...line.stops, "bus"),
    wait = line.headway / 2;
  const penalty = a.transport.penalty[d] ?? 0;
  const crowd =
    dist(a, stop(g, from.district)) <= 85 * g.scale
      ? w.agents.reduce(
          (n, b) =>
            n +
            Number(
              b.mode === "wait" &&
                b.trip.origin === from.district &&
                b.trip.line === d,
            ),
          0,
        ) / c.capacity
      : 0;
  const expected = (left + right + doors) / walk + ride / 140 + wait;
  const busCost =
    ((left + right + doors) / walk) * wet +
    ride / 140 +
    wait * (1.2 - 0.6 * a.personality.patience) +
    c.fare * (1 + 10 / (a.resources + 1)) +
    4 * crowd +
    penalty -
    13 * a.transport.preference;
  Object.assign(result, {
    line: d,
    busCost,
    crowd,
    wait,
    penalty,
    expected,
    walkMinutes: cost,
  });
  if (busCost < score)
    Object.assign(result, {
      mode: "bus",
      distance: left + right + doors + ride,
      minutes: expected,
      fare: c.fare,
    });
  return result;
}
export function alternatives(w, a) {
  const options = [];
  for (const id of a.known) {
    const p = w.island.places[id];
    if (!p || (p.type === 2 && a.resources <= 0)) continue;
    const mobility = estimate(w, a, p);
    if (!open(p, w.minute + mobility.minutes)) continue;
    const near = dist(a, p) < 85 * w.island.scale;
    const load = near
      ? p.occupancy / p.capacity
      : (a.memory.semantic[id]?.crowding ?? 0) / p.capacity;
    const activity = p.kind === "clinic" ? 1 - a.health / 100 : 0;
    const incentive =
      p.type === 1
        ? 32
        : p.kind === "clinic"
          ? activity * 100 - 15
          : p.kind === "restaurant"
            ? a.personality.sociability * 6
            : 0;
    options.push({
      ...(a.disease ? { clinic: p.kind === "clinic" } : {}),
      target: id,
      action: types[p.type],
      minutes: mobility.minutes,
      mobility,
      load,
      incentive,
    });
  }
  return options;
}
function edges(g, u, v) {
  return path(g, u, v).steps;
}
function approach(g, p) {
  return [g.nodes[p.node].x, g.nodes[p.node].z, -1];
}
function door(p) {
  return [p.doorX, p.doorZ, -1];
}
function finalLeg(g, p) {
  return [...edges(g, g.zones[p.district].stop, p.node), door(p)];
}
export function depart(w, a, choice) {
  const g = w.island,
    from = a.goal,
    to = g.places[choice.target],
    m = choice.mobility;
  if (from === to) return;
  const via = m.mode === "bus";
  if (w.air) unique(w, "outings", a.i);
  from.occupancy--;
  a.goal = to;
  a.mode = "walk";
  a.room = null;
  a.trip = {
    id: a.i,
    from: from.id,
    to: to.id,
    origin: from.district,
    destination: to.district,
    start: w.minute,
    distance: 0,
    requested: m.mode,
    line: via ? m.line : null,
    wait: 0,
    ride: 0,
    vehicle: null,
    forecast: m.minutes,
    learn: a.pending.learn,
  };
  a.route = [
    [from.x, a.z, -1],
    door(from),
    approach(g, from),
    ...edges(g, from.node, via ? g.zones[from.district].stop : to.node),
  ];
  if (!via) a.route.push(door(to));
}
function advance(g, obj, speed, dt) {
  let moved = 0;
  while (obj.route.length && dt > 1e-8) {
    const [x, z, e] = obj.route[0],
      road = g.edges[e];
    const v = road
      ? Math.min(speed, road.limit) / (1 + Math.min(0.35, road.load / 180))
      : speed;
    const d = Math.hypot(obj.x - x, obj.z - z),
      delta = Math.min(v * dt, d);
    if (delta >= d) {
      if (obj.trail) append(obj.trail, [x, z], 100);
      obj.x = x;
      obj.z = z;
      obj.route.shift();
    } else {
      obj.x += ((x - obj.x) * delta) / d;
      obj.z += ((z - obj.z) * delta) / d;
    }
    moved += delta;
    dt -= delta / v;
  }
  return moved;
}
function finish(w, a, success) {
  const t = a.trip;
  t.end = w.minute;
  t.duration = t.end - t.start;
  t.success = success;
  t.mode = t.vehicle == null ? "walk" : "bus";
  const od = t.origin + "→" + t.destination;
  if (success) w.transit.od[od] = (w.transit.od[od] ?? 0) + 1;
  if (t.line && t.learn) {
    const prev = a.transport.penalty[t.line] ?? 0;
    a.transport.penalty[t.line] =
      0.7 * prev +
      0.3 *
        Math.min(
          30,
          Math.max(-4, t.duration - t.forecast) + (t.denied ? 12 : 0),
        );
  }
  keep(w, w.transit.trips, t);
  append(a.transport.history, t, 96);
  a.trip = null;
}
function pedestrian(w, a, dt) {
  const g = w.island,
    t = a.trip,
    p = a.goal;
  if (!t || a.mode === "bus" || t.start === w.minute) return;
  if (a.mode === "wait") {
    t.wait = w.minute - t.queued;
    if (t.wait < 10 + 20 * a.personality.patience) return;
    a.mode = "walk";
    t.abandoned = true;
    a.route = finalFrom(g, t.origin, p);
  }
  const delta = advance(g, a, footSpeed(a, g.c), dt);
  t.distance += delta;
  if (w.air) distance(w, delta);
  if (a.route.length) return;
  if (a.mode === "enter") {
    if (w.air && p !== a.home) unique(w, "facilityUsers", a.i);
    finish(w, a, true);
    a.mode = "stay";
    a.next =
      w.minute +
      Math.max(10, a.intention.until - a.intention.since - t.forecast);
    a.intention.until = a.next;
    return;
  }
  if (t.line && t.vehicle == null && !t.abandoned) {
    a.mode = "wait";
    t.queued = w.minute;
    a.route = [[a.x, a.z, -1]];
    return;
  }
  if (p.type !== 0 && (!open(p, w.minute) || p.occupancy >= p.capacity)) {
    w.transit.rejected++;
    remember(a, w.minute, w.config.memory, {
      event: "refused",
      outcome: -1,
      emotionalSignificance: -1,
      importance: 1,
    });
    a.beliefs[p.id] = {
      quality: 0,
      safety: 0.6,
      time: w.minute,
      source: "self",
      confidence: 1,
    };
    if (a.pending?.learn) {
      const key = a.pending.context + "-" + p.id;
      a.learning.values[key] =
        (a.learning.values[key] ?? 0) * (1 - a.learning.rate) - a.learning.rate;
    }
    finish(w, a, false);
    a.pending = null;
    a.act = "home";
    a.goal = a.home;
    a.intention = {
      action: "home",
      target: a.home.id,
      since: w.minute,
      until: w.minute + 20,
    };
    a.trip = {
      id: a.i,
      from: p.id,
      to: a.home.id,
      origin: p.district,
      destination: a.district,
      start: w.minute,
      distance: 0,
      requested: "walk",
      line: null,
      wait: 0,
      ride: 0,
      vehicle: null,
      forecast: 0,
      learn: false,
    };
    a.route = [approach(g, p), ...edges(g, p.node, a.home.node), door(a.home)];
    return;
  }
  p.occupancy++;
  a.mode = "enter";
  a.room =
    p.kind === "airport"
      ? 1
      : p.type === 0
        ? g.households[a.household].room
        : a.i % p.rooms;
  const [x, z] = roomPoint(p, a.room, a.i);
  a.route = [
    [p.x, z, -1],
    [x, z, -1],
  ];
}
function finalFrom(g, d, p) {
  return [...edges(g, g.zones[d].stop, p.node), door(p)];
}
function vehicle(w, b, queue, dt) {
  const g = w.island,
    d = b.routeId;
  if (b.at != null) {
    b.speed = 0;
    if (w.minute < b.depart) return;
    for (const a of queue ?? []) {
      if (a.mode !== "wait" || a.trip.line !== d || a.trip.origin !== b.at)
        continue;
      if (a.resources < g.c.fare) continue;
      if (b.passengers.length >= b.capacity) {
        a.trip.denied = (a.trip.denied ?? 0) + 1;
        w.transit.denied++;
        continue;
      }
      a.resources = Math.max(0, a.resources - g.c.fare);
      a.mode = "bus";
      a.seat = b.passengers.length;
      a.trip.board = w.minute;
      a.trip.vehicle = b.id;
      a.trip.fare = g.c.fare;
      if (w.air) unique(w, "busUsers", a.i);
      b.passengers.push(a.i);
      b.boardings++;
      w.transit.boardings++;
    }
    b.occupancy = b.passengers.length;
    b.route = path(
      g,
      g.zones[b.at].stop,
      g.zones[b.nextStop].stop,
      "bus",
    ).steps;
    b.at = null;
    b.speed = 0;
    return;
  }
  const delta = advance(g, b, 155, dt);
  b.distance += delta;
  b.speed = delta / dt;
  for (const i of b.passengers) {
    const a = w.agents[i];
    a.x = b.x;
    append(a.trail, [b.x, b.z], 100);
    a.z = b.z;
    if (w.air) distance(w, delta);
    a.trip.distance += delta;
    a.trip.ride += dt;
    if (!b.route.length) {
      a.mode = "walk";
      a.seat = null;
      a.trip.alight = w.minute;
      a.route = finalLeg(g, a.goal);
      w.transit.alightings++;
    }
  }
  if (!b.route.length) {
    b.at = b.nextStop;
    b.nextStop = b.at === 0 ? d : 0;
    keep(w, w.transit.rides, {
      vehicle: b.id,
      line: d,
      arrival: w.minute,
      stop: b.at,
      passengers: b.passengers,
    });
    b.passengers = [];
    b.occupancy = 0;
    const { first, last, period } = b.timetable;
    b.depart =
      b.at === 0 ? w.minute + 1 : nextSlot(w.minute + 1, first, last, period);
  }
}
export function moveIsland(w, dt, active = w.agents) {
  const g = w.island,
    queue = [];
  for (const e of g.edges) e.load = 0;
  for (const a of active)
    if (a.trip && a.mode === "walk") {
      const edge = g.edges[a.route[0][2]];
      if (edge) edge.load++;
    }
  for (const a of active) {
    if (!a.trip) continue;
    pedestrian(w, a, dt);
    if (a.mode === "wait" && a.trip.queued < w.minute)
      (queue[a.trip.line] ??= []).push(a);
  }
  for (const list of queue)
    list?.sort((a, b) => a.trip.queued - b.trip.queued || a.i - b.i);
  for (const b of w.transit.buses) vehicle(w, b, queue[b.routeId], dt);
  w.transit.buses = w.transit.buses.filter((b) => !b.retire || b.at == null);
}
export function retime(w, changes) {
  const g = w.island;
  Object.assign(g.c, changes);
  for (const p of g.places) p.hours = hours(p, g.c);
  if (
    ["headway", "capacity", "vehicles", "first", "last", "lines"].some(
      (k) => k in changes,
    )
  ) {
    const next = fleet(g);
    // Preserve vehicles already en route until the next stop. Replacements start at a depot.
    const old = w.transit.buses.filter((b) => b.at == null);
    for (const b of old) b.retire = true;
    const offset = Math.max(-1, ...w.transit.buses.map((b) => b.id)) + 1;
    for (const b of next.buses) {
      b.id += offset;
      const t = b.timetable;
      b.depart = nextSlot(w.minute + 0.5, t.first, t.last, t.period);
    }
    w.transit.routes = next.routes;
    w.transit.buses = [...old, ...next.buses];
  }
}

// Release actual occupancy without completing or crediting an unfinished trip.
export function retireResident(w, a, reason = "death") {
  if (a.mode === "stay" || a.mode === "enter") a.goal.occupancy--;
  if (a.mode === "bus") {
    const bus = w.transit.buses.find((b) => b.id === a.trip.vehicle);
    bus.passengers = bus.passengers.filter((i) => i !== a.i);
    bus.occupancy = bus.passengers.length;
  }
  if (a.trip) {
    const t = {
      ...a.trip,
      end: w.minute,
      duration: w.minute - a.trip.start,
      success: false,
      interrupted: reason,
      mode: a.trip.vehicle == null ? "walk" : "bus",
    };
    keep(w, w.transit.trips, t);
    append(a.transport.history, t, 96);
  }
  Object.assign(a, {
    mode: reason === "death" ? "dead" : "stay",
    seat: null,
    room: null,
    trip: null,
    route: [],
    intention: null,
    pending: null,
    plan: [],
    sleeping: false,
  });
}
