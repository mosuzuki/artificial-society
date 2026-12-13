import { windowEvents } from "./model/contact.js";
export const axes = [
  "age",
  "occupation",
  "district",
  "household",
  "activity",
  "facility",
  "mode",
];
export const weights = [
  "count",
  "minutes",
  "frequency",
  "average",
  "last",
  "interactions",
];
const bump = (map, k, n = 1) => (map[k] = (map[k] ?? 0) + n);
const age = (a) =>
  a.age < 18 ? "0–17" : a.age < 40 ? "18–39" : a.age < 65 ? "40–64" : "65+";
function label(a, axis, e, side) {
  switch (axis) {
    case "age":
      return age(a);
    case "occupation":
    case "district":
    case "household":
      return String(a[axis]);
    case "activity":
      return e.activity[side];
    case "mode":
      return e.modes[side];
    case "facility":
      return e.kind;
    default:
      throw RangeError("Unknown matrix dimension");
  }
}
function analysisWindow(w, options) {
  const { from = 360, to = w.minute, type = "near", context = "all" } = options;
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    to < from ||
    from < 360 ||
    to > w.minute
  )
    throw RangeError("Invalid interval");
  return {
    from,
    to,
    type,
    context,
    partial: from < w.contacts.through,
    retainedAfter: w.contacts.through,
  };
}
// Distinct people present during a window, including a partial stay.
function peopleInWindow(w, from, to) {
  if (!w.air) return w.agents;
  const ids = new Set(),
    entered = new Map();
  for (let i = 0; i < w.air.initial; i++) entered.set(i, 360);
  for (const m of w.air.movements) {
    if (m.minute > to) break;
    if (m.type === "arrival") entered.set(m.id, m.minute);
    else {
      if (m.minute > from) ids.add(m.id);
      entered.delete(m.id);
    }
  }
  for (const id of entered.keys()) ids.add(id);
  return w.agents.filter(
    (a) => ids.has(a.i) && (a.disease?.death ?? Infinity) > from,
  );
}
// Directed exposure counts, two endpoints per unordered pair. Use sparse cells for households.
export function matrix(w, axis = "age", options = {}) {
  const meta = analysisWindow(w, options),
    { from, to, type, context } = meta,
    days = (to - from) / 1440;
  const fixed = axes.slice(0, 4).includes(axis),
    population = {},
    cells = {};
  const cohort = peopleInWindow(w, from, to);
  if (fixed) for (const a of cohort) bump(population, label(a, axis));
  let total = 0,
    duration = 0;
  for (const { e, count, minutes } of windowEvents(
    w.contacts,
    from,
    to,
    type,
    context,
  )) {
    const x = label(w.agents[e.a], axis, e, 0),
      y = label(w.agents[e.b], axis, e, 1);
    for (const [i, j] of [
      [x, y],
      [y, x],
    ]) {
      const cell = ((cells[i] ??= {})[j] ??= { count: 0, minutes: 0 });
      cell.count += count;
      cell.minutes += minutes;
    }
    total += count;
    duration += minutes;
  }
  let reciprocal = true;
  for (const [i, row] of Object.entries(cells))
    for (const [j, v] of Object.entries(row)) {
      if (v.count !== cells[j][i].count || v.minutes !== cells[j][i].minutes)
        reciprocal = false;
      const n = fixed ? population[i] : cohort.length;
      v.countPerPerson = v.count / n;
      v.minutesPerPerson = v.minutes / n;
      v.dailyRate = days ? v.count / n / days : null;
      v.dailyMinutes = days ? v.minutes / n / days : null;
      v.standardized =
        fixed && population[j] - (i === j ? 1 : 0) > 0
          ? v.count / n / (population[j] - (i === j ? 1 : 0))
          : null;
    }
  return {
    ...meta,
    axis,
    population,
    denominator:
      (fixed ? "row population" : "whole population") +
      (w.air ? " present during window" : ""),
    total,
    duration,
    reciprocal,
    cells,
  };
}
const distribution = (xs) =>
  xs.reduce((s, x) => {
    bump(s, x);
    return s;
  }, {});
export function summarize(w, options = {}) {
  const meta = analysisWindow(w, options),
    { from, to, type, context } = meta;
  const days = (to - from) / 1440;
  const people = w.agents.map((a) => ({
    id: a.i,
    count: 0,
    minutes: 0,
    places: {},
    partners: [],
    newPartners: 0,
    repeated: 0,
  }));
  const edges = new Map(),
    prior = new Set();
  const population = {
    count: 0,
    minutes: 0,
    hours: {},
    contexts: {},
    locations: {},
    districts: {},
    occupations: {},
    ages: {},
    modes: {},
    durationDistribution: {},
  };
  if (from > 360)
    for (const { e } of windowEvents(w.contacts, 360, from, type, context))
      prior.add(e.a + "-" + e.b);
  for (const { e, count, minutes } of windowEvents(
    w.contacts,
    from,
    to,
    type,
    context,
  )) {
    const key = e.a + "-" + e.b;
    if (!edges.has(key))
      edges.set(key, {
        a: e.a,
        b: e.b,
        count: 0,
        minutes: 0,
        last: 0,
        interactions: 0,
      });
    const edge = edges.get(key);
    edge.count += count;
    edge.minutes += minutes;
    edge.last = Math.max(edge.last, Math.min(e.end, to));
    population.count += count;
    population.minutes += minutes;
    if (count) {
      bump(population.hours, Math.floor(e.start / 60) % 24);
      bump(population.contexts, e.context);
      bump(population.locations, e.location);
      bump(population.durationDistribution, minutes);
    }
    for (const [side, i] of [e.a, e.b].entries()) {
      const p = people[i],
        a = w.agents[i];
      p.count += count;
      p.minutes += minutes;
      bump(p.places, e.context, minutes);
      if (count) {
        bump(population.districts, a.district);
        bump(population.occupations, a.occupation);
        bump(population.ages, age(a));
        bump(population.modes, e.modes[side]);
      }
    }
  }
  for (const { e } of windowEvents(
    w.contacts,
    from,
    to,
    "interaction",
    context,
  )) {
    const edge = edges.get(e.a + "-" + e.b);
    if (edge) edge.interactions++;
  }
  for (const [key, e] of edges) {
    e.average = e.count ? e.minutes / e.count : null;
    e.frequency = days ? e.count / days : 0;
    for (const i of [e.a, e.b]) {
      const p = people[i];
      p.partners.push(i === e.a ? e.b : e.a);
      if (!prior.has(key) && e.count) p.newPartners++;
      if (e.count > 1) p.repeated++;
    }
  }
  let sum = 0;
  for (const p of people) {
    p.unique = p.partners.length;
    sum += p.unique;
    p.average = p.count ? p.minutes / p.count : null;
    p.repeatFraction = p.unique ? p.repeated / p.unique : 0;
  }
  const included = peopleInWindow(w, from, to).map((a) => people[a.i]);
  population.meanPartners = sum / (included.length || 1);
  population.degreeDistribution = distribution(included.map((p) => p.unique));
  population.frequencyDistribution = distribution(included.map((p) => p.count));
  return { ...meta, people, population, edges: [...edges.values()] };
}
// Exact undirected unweighted Brandes paths. Selected weight only changes node strength.
export function network(n, edges, weight = "minutes") {
  if (!weights.includes(weight)) throw RangeError("Unknown edge weight");
  const adj = Array.from({ length: n }, () => new Set()),
    strength = Array(n).fill(0),
    between = Array(n).fill(0);
  for (const e of edges) {
    adj[e.a].add(e.b);
    adj[e.b].add(e.a);
    strength[e.a] += e[weight] ?? 0;
    strength[e.b] += e[weight] ?? 0;
  }
  const degree = adj.map((s) => s.size),
    component = Array(n).fill(-1),
    groups = degree.map((_, i) => i);
  let components = 0,
    clustering = 0,
    xx = 0,
    xy = 0,
    mean = 0;
  for (let i = 0; i < n; i++) {
    const k = degree[i];
    let triangles = 0;
    for (const j of adj[i]) {
      mean += k;
      xx += k * k;
      xy += k * degree[j];
      for (const h of adj[j]) if (adj[i].has(h)) triangles++;
    }
    if (k > 1) clustering += triangles / (k * (k - 1));
    if (component[i] < 0) {
      component[i] = components++;
      const q = [i];
      for (const u of q)
        for (const v of adj[u])
          if (component[v] < 0) {
            component[v] = component[i];
            q.push(v);
          }
    }
    if (!k) continue;
    const q = [i],
      dist = new Int32Array(n).fill(-1),
      paths = new Float64Array(n),
      delta = new Float64Array(n);
    dist[i] = 0;
    paths[i] = 1;
    for (const u of q)
      for (const v of adj[u]) {
        if (dist[v] === -1) {
          q.push(v);
          dist[v] = dist[u] + 1;
        }
        if (dist[v] === dist[u] + 1) paths[v] += paths[u];
      }
    for (let j = q.length - 1; j > 0; j--) {
      const u = q[j];
      between[u] += delta[u] / 2;
      for (const v of adj[u])
        if (dist[v] === dist[u] - 1)
          delta[v] += (paths[v] / paths[u]) * (1 + delta[u]);
    }
  }
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      const votes = {};
      let best = groups[i],
        max = 0;
      for (const j of adj[i]) bump(votes, groups[j]);
      for (const [k, v] of Object.entries(votes))
        if (v > max) {
          max = v;
          best = +k;
        }
      if (best !== groups[i]) {
        groups[i] = best;
        changed = true;
      }
    }
    if (!changed) break;
  }
  const m = edges.length * 2,
    den = m * xx - mean * mean;
  return {
    weight,
    degree,
    weightedDegree: strength,
    density: n > 1 ? m / (n * (n - 1)) : 0,
    clustering: clustering / n,
    components,
    component,
    communities: new Set(groups).size,
    community: groups,
    assortativity: den ? (xy * m - mean * mean) / den : null,
    betweenness: between,
  };
}
export function trends(w) {
  const daily = w.contacts.daily,
    weekly = {};
  for (const [d, r] of Object.entries(daily)) {
    const week = (weekly[Math.floor(+d / 7)] ??= { count: 0, minutes: 0 });
    week.count += r.count;
    week.minutes += r.minutes;
  }
  return { daily, weekly };
}
