// End-of-interval sampling. No agent random draws, and no dependence on the renderer.
import { near } from "./population.js";
export const contexts = [
  "airport",
  "household",
  "residential neighborhood",
  "workplace",
  "school",
  "retail",
  "restaurant",
  "healthcare facility",
  "public space",
  "walking",
  "bus stop",
  "public transport",
  "other",
];
export function contactState(config = {}) {
  const c = {
    radius: 2,
    minimum: 0.5,
    gap: 0,
    every: 2,
    bands: [1, 2, 5, 10],
    limit: 200000,
    ...config,
  };
  if (
    !Number.isFinite(c.radius) ||
    c.radius <= 0 ||
    !Number.isInteger(c.every) ||
    c.every < 1 ||
    !Number.isFinite(c.gap) ||
    c.gap < 0 ||
    !Number.isFinite(c.minimum) ||
    c.minimum < 0 ||
    !Number.isInteger(c.limit) ||
    c.limit < 100 ||
    !c.bands.length ||
    !c.bands.every((v, i) => Number.isFinite(v) && v > (c.bands[i - 1] ?? 0))
  )
    throw RangeError("Invalid contact definition");
  return {
    c,
    daily: {},
    active: {},
    events: [],
    serial: 0,
    dropped: 0,
    through: 360,
    sampled: 360,
    starts: 0,
    minutes: 0,
    physical: 0,
    sharedMinutes: 0,
    near: 0,
  };
}
function store(s, e) {
  s.events.push([
    e.end,
    e.start,
    e.duration,
    e.id,
    e.a,
    e.b,
    e.type,
    e.min,
    e.mean,
    e.location,
    e.space,
    e.kind,
    e.context,
    e.indoor,
    e.vehicle,
    ...e.activity,
    ...e.modes,
    e.interaction,
    e.physical,
    e.gaps ?? null,
    ...e.bands,
  ]);
  if (s.events.length > s.c.limit) {
    const n = Math.ceil(s.c.limit * 0.1);
    for (let i = 0; i < n; i++) s.through = Math.max(s.through, s.events[i][0]);
    s.events.splice(0, n);
    s.dropped += n;
  }
}
export function position(a, g) {
  if (a.mode === "stay") {
    const p = a.goal;
    return {
      key: "room:" + p.id + ":" + a.room,
      location: p.id,
      context: p.context,
      kind: p.kind,
      indoor: p.indoor,
      vehicle: null,
      x: a.x,
      z: a.z,
    };
  }
  if (a.mode === "bus") {
    const i = a.seat;
    return {
      key: "bus:" + a.trip.vehicle,
      location: "bus:" + a.trip.vehicle,
      context: "public transport",
      kind: "bus",
      indoor: true,
      vehicle: a.trip.vehicle,
      x: (i % 4) * 0.68,
      z: Math.floor(i / 4) * 0.85,
    };
  }
  if (a.mode === "wait") {
    const id = a.trip.origin;
    return {
      key: "stop:" + id,
      location: "stop:" + id,
      context: "bus stop",
      kind: "stop",
      indoor: false,
      vehicle: null,
      x: a.x + ((a.i % 13) - 6) * 1.1,
      z: a.z + ((Math.floor(a.i / 13) % 7) - 3) * 1.1,
    };
  }
  if (
    a.mode === "enter" ||
    (a.mode === "walk" &&
      a.trip &&
      Math.abs(a.x - g.places[a.trip.from].x) <
        g.places[a.trip.from].width / 2 &&
      Math.abs(a.z - g.places[a.trip.from].z) < g.places[a.trip.from].depth / 2)
  ) {
    const p = a.mode === "enter" ? a.goal : g.places[a.trip.from];
    return {
      key: "lobby:" + p.id,
      location: p.id,
      context: p.context,
      kind: p.kind,
      indoor: p.indoor,
      vehicle: null,
      x: a.x,
      z: a.z,
    };
  }
  const zone = g.zones.find(
    (h) =>
      h.id &&
      Math.abs(a.x - h.x) < 150 * g.scale &&
      Math.abs(a.z - h.z) < 150 * g.scale,
  );
  return {
    key: null,
    location: zone ? "street:" + zone.id : "street",
    context: zone ? "residential neighborhood" : "walking",
    kind: "street",
    indoor: false,
    vehicle: null,
    x: a.x,
    z: a.z,
  };
}
function event(s, a, b, loc, type, now, d) {
  return {
    id: ++s.serial,
    a: a.i,
    b: b.i,
    type,
    start: now,
    end: now,
    duration: 0,
    min: d,
    mean: d,
    location: loc.location,
    space: loc.key,
    kind: loc.kind,
    context: loc.context,
    indoor: loc.indoor,
    vehicle: loc.vehicle,
    activity: [a.act, b.act],
    modes: [a.mode, b.mode],
    interaction: null,
    physical: false,
    bands: Array(s.c.bands.length + 1).fill(0),
  };
}
// Keep a numeric index alongside the serializable object. Map preserves
// insertion order for simultaneous closures, including after restore.
const indexes = new WeakMap();
function pairId(a, b, type) {
  const sum = a + b;
  return sum * (sum + 1) + 2 * b + Number(type === "near");
}
function indexFor(s) {
  let map = indexes.get(s.active);
  if (!map) {
    map = new Map();
    for (const e of Object.values(s.active))
      map.set(pairId(e.a, e.b, e.type), e);
    indexes.set(s.active, map);
  }
  return map;
}
function close(s, k, e) {
  indexes.get(s.active)?.delete(pairId(e.a, e.b, e.type));
  if (e.duration >= s.c.minimum) store(s, e);
  delete s.active[k];
}
function addMinutes(record, start, end) {
  while (start < end) {
    const boundary = Math.min(end, (Math.floor(start / 1440) + 1) * 1440);
    record(start).minutes += boundary - start;
    start = boundary;
  }
}
function sample(s, a, b, loc, type, now, d, dt, index) {
  const id = pairId(a.i, b.i, type);
  let e = index.get(id);
  const start = now - dt;
  if (
    e &&
    (e.space !== loc.key ||
      e.location !== loc.location ||
      e.activity[0] !== a.act ||
      e.activity[1] !== b.act ||
      e.modes[0] !== a.mode ||
      e.modes[1] !== b.mode ||
      start - e.end > s.c.gap)
  ) {
    close(s, (type === "near" ? "n" : "s") + a.i + "-" + b.i, e);
    e = null;
  }
  if (!e) {
    const k = (type === "near" ? "n" : "s") + a.i + "-" + b.i;
    e = s.active[k] = event(s, a, b, loc, type, start, d);
    index.set(id, e);
  }
  if (start > e.end) (e.gaps ??= []).push([e.end, start]);
  e.end = now;
  e.min = Math.min(e.min, d);
  e.mean += ((d - e.mean) * dt) / (e.duration + dt);
  e.duration += dt;
  let bin = 0;
  while (bin < s.c.bands.length && d >= s.c.bands[bin]) bin++;
  e.bands[bin] += dt;
  if (e.duration >= s.c.minimum) {
    const first = e.duration === dt || e.duration - dt < s.c.minimum;
    if (type === "near") {
      const record = (minute) =>
        (s.daily[Math.floor(minute / 1440)] ??= {
          count: 0,
          minutes: 0,
          hours: Array(24).fill(0),
        });
      if (first) {
        const firstDay = record(e.start);
        firstDay.count++;
        firstDay.hours[Math.floor(e.start / 60) % 24]++;
      }
      let cursor = first ? e.start : start;
      for (const [gapStart, gapEnd] of first ? (e.gaps ?? []) : []) {
        addMinutes(record, cursor, gapStart);
        cursor = gapEnd;
      }
      addMinutes(record, cursor, now);
      s.near++;
      s.starts += Number(first);
      s.minutes += first ? e.duration : dt;
    } else s.sharedMinutes += first ? e.duration : dt;
  }
}
export function clearSight(p, q, sites) {
  for (const b of sites) {
    if (!b.indoor) continue;
    let lo = 0,
      hi = 1;
    for (const [k, r] of [
      ["x", b.width / 2],
      ["z", b.depth / 2],
    ]) {
      const delta = q[k] - p[k],
        v = b[k] - p[k];
      if (delta === 0) {
        if (Math.abs(v) >= r) {
          lo = 1;
          hi = 0;
          break;
        }
        continue;
      }
      const a = (v - r) / delta,
        c = (v + r) / delta;
      lo = Math.max(lo, Math.min(a, c));
      hi = Math.min(hi, Math.max(a, c));
      if (hi <= lo) break;
    }
    if (hi > lo) return false;
  }
  return true;
}
export function sampleContacts(w, onNear = null, active = w.agents) {
  const index = indexFor(w.contacts);
  const s = w.contacts,
    now = w.minute,
    c = s.c,
    dt = now - s.sampled;
  if (dt <= 0) return;
  s.sampled = now;
  s.positions ??= [];
  s.near = 0;
  const groups = new Map(),
    grid = new Map(),
    size = c.radius;
  function pair(a, b, p, q, shared) {
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (shared) sample(s, a, b, p, "shared", now, d, dt, index);
    if (
      d <= size &&
      (shared || size <= 5 || clearSight(p, q, w.island.places))
    ) {
      sample(s, a, b, p, "near", now, d, dt, index);
      if (w.air) near(w, a, b, dt);
      onNear?.(a, b, dt);
    }
  }
  for (const b of active) {
    if (b.away || b.mode === "dead") continue;
    const q = position(b, w.island);
    const pos = (s.positions[b.i] ??= {});
    pos.x = b.mode === "bus" ? b.x + q.x - 1 : q.x;
    pos.z = b.mode === "bus" ? b.z + q.z - 2 : q.z;
    if (q.key !== null) {
      if (!groups.has(q.key)) groups.set(q.key, []);
      const group = groups.get(q.key);
      for (const [a, p] of group) pair(a, b, p, q, true);
      group.push([b, q]);
    } else {
      const x = Math.floor(q.x / size),
        z = Math.floor(q.z / size);
      for (let u = x - 1; u <= x + 1; u++)
        for (let v = z - 1; v <= z + 1; v++) {
          const others = grid.get(u + "," + v);
          if (!others) continue;
          for (const [a, p] of others) pair(a, b, p, q, false);
        }
      const k = x + "," + z;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([b, q]);
    }
  }
  for (const e of index.values()) {
    if (now - e.end > c.gap)
      close(s, (e.type === "near" ? "n" : "s") + e.a + "-" + e.b, e);
  }
}
export function recordInteraction(w, a, b, kind) {
  if (!w.contacts) return;
  if (a.i > b.i) [a, b] = [b, a];
  const p = position(a, w.island),
    q = position(b, w.island);
  if (!p.key || p.key !== q.key) return;
  const d = Math.hypot(p.x - q.x, p.z - q.z);
  const e = event(w.contacts, a, b, p, "interaction", w.minute, d);
  e.interaction = kind;
  // A handoff at arm's length is the only explicit touch assumption.
  e.physical = kind === "exchange" && d < 1;
  w.contacts.physical += Number(e.physical);
  store(w.contacts, e);
}
export function* events(
  s,
  from = -Infinity,
  to = Infinity,
  filter = null,
  agent = null,
) {
  for (const row of s.events) {
    if (agent !== null && row[4] !== agent && row[5] !== agent) continue;
    if (row[0] <= from || row[1] > to || (filter != null && row[6] !== filter))
      continue;
    const [
      end,
      start,
      duration,
      id,
      a,
      b,
      type,
      min,
      mean,
      location,
      space,
      kind,
      context,
      indoor,
      vehicle,
      left,
      right,
      m1,
      m2,
      interaction,
      physical,
      gaps,
      ...bands
    ] = row;
    yield {
      id,
      a,
      b,
      type,
      start,
      end,
      duration,
      min,
      mean,
      location,
      space,
      kind,
      context,
      indoor,
      vehicle,
      activity: [left, right],
      modes: [m1, m2],
      interaction,
      physical,
      gaps,
      bands,
    };
  }
  for (const k in s.active) {
    const e = s.active[k];
    if (
      e.duration >= s.c.minimum &&
      e.end > from &&
      e.start < to &&
      (!filter || filter === e.type) &&
      (agent === null || agent === e.a || agent === e.b)
    )
      yield e;
  }
}
export function* windowEvents(s, from, to, type = "near", context = "all") {
  for (const e of events(
    s,
    from,
    to,
    type === "physical" ? "interaction" : type,
  )) {
    if (
      (type === "physical" ? !e.physical : e.type !== type) ||
      (context !== "all" && e.context !== context)
    )
      continue;
    if (e.type === "interaction") {
      if (e.start > from && e.start <= to) yield { e, minutes: 0, count: 1 };
      continue;
    }
    const start = Math.max(e.start, from),
      end = Math.min(e.end, to);
    if (start >= end) continue;
    let minutes = end - start;
    for (const [u, v] of e.gaps ?? [])
      minutes -= Math.max(0, Math.min(v, end) - Math.max(u, start));
    if (minutes > 0)
      yield { e, minutes, count: Number(e.start >= from && e.start < to) };
  }
}
export function endContacts(s, id) {
  for (const k in s.active) {
    const e = s.active[k];
    if (e.a === id || e.b === id) {
      if (e.type === "near" && e.end === s.sampled && e.duration >= s.c.minimum)
        s.near--;
      close(s, k, e);
    }
  }
}
