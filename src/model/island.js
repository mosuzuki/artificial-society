// Metres, model minutes and km². The same radial polygon drives terrain and rendering.
export const districts = [
  "Central",
  "Westhaven",
  "Eastbank",
  "South Point",
  "Northwood",
];
export const defaults = {
  area: 3.6,
  districts: 3,
  facilities: 100,
  spacing: 1,
  headway: 12,
  vehicles: 2,
  capacity: 24,
  first: 360,
  last: 1320,
  fare: 1,
  rain: 0,
  workStart: 480,
  schoolStart: 480,
  close: 1260,
  lines: 4,
};
export function settings(population, params = {}) {
  const c = { ...defaults, ...params };
  if (params.density != null) c.area = population / params.density;
  delete c.density;
  for (const [k, min, max, integer] of [
    ["area", 2, 16],
    ["districts", 2, 4, 1],
    ["facilities", 12 + 8 * c.districts, 32 * (c.districts + 1), 1],
    ["spacing", 0.87, 1.08],
    ["headway", 3, 120],
    ["vehicles", 0, 6, 1],
    ["capacity", 1, 60, 1],
    ["first", 0, 1400],
    ["last", 1, 1439],
    ["rain", 0, 1],
    ["fare", 0, 20],
    ["workStart", 300, 900],
    ["schoolStart", 300, 900],
    ["close", 600, 1440],
    ["lines", 0, 4, 1],
  ]) {
    if (
      !Number.isFinite(c[k]) ||
      c[k] < min ||
      c[k] > max ||
      (integer && !Number.isInteger(c[k]))
    )
      throw RangeError(
        "Invalid island parameter " + k + " (" + min + "–" + max + ")",
      );
  }
  if (c.first >= c.last) throw RangeError("Service window");
  return c;
}
const tau = 2 * Math.PI;
export function coast(t) {
  return (
    1 +
    0.054 * Math.sin(3 * t + 0.2) +
    0.045 * Math.cos(5 * t) +
    0.024 * Math.sin(9 * t) +
    0.013 * Math.cos(17 * t) +
    0.009 * Math.sin(33 * t)
  );
}
export function land(g, x, z) {
  return Math.hypot(x, z) < g.radius * coast(Math.atan2(z, x));
}
export function elevation(g, x, z) {
  const r = Math.hypot(x, z) / g.radius,
    t = Math.atan2(z, x);
  if (r >= coast(t)) return -2;
  if (
    g.airport &&
    x / g.scale >= -786 &&
    x / g.scale <= -146 &&
    z / g.scale >= -518 &&
    z / g.scale <= -148
  )
    return 0;
  const outside = Math.min(Math.abs(x), Math.abs(z)) / g.radius;
  return (
    (Math.max(0, Math.min(1, (outside - 0.17) * 9, (coast(t) - r) * 10)) *
      (45 + 36 * Math.sin(t * 6 + r * 9) + 16 * Math.cos(t * 15 - r * 12)) **
        2) /
    90
  );
}
const services = {
  house: [0, "household"],
  apartment: [0, "household"],
  office: [1, "workplace"],
  school: [1, "school"],
  administration: [1, "workplace"],
  clinic: [3, "healthcare facility"],
  shop: [2, "retail"],
  market: [2, "retail"],
  restaurant: [2, "restaurant"],
  park: [3, "public space"],
  square: [3, "public space"],
  terminal: [3, "public space"],
};
export function hours(p, c) {
  switch (p.kind) {
    case "office":
    case "administration":
      return [c.workStart, c.workStart + 540];
    case "school":
      return [c.schoolStart, c.schoolStart + 420];
    case "clinic":
      return [420, 1200];
    default:
      return p.type === 2 ? [390, c.close] : [0, 1440];
  }
}
export function open(p, now) {
  const t = now % 1440;
  return t >= p.hours[0] && t < p.hours[1];
}
export function geography(population, params) {
  const c = settings(population, params);
  let area = 0;
  for (let i = 0; i < 512; i++)
    area +=
      (coast((tau * i) / 512) *
        coast((tau * (i + 1)) / 512) *
        Math.sin(tau / 512)) /
      2;
  const radius = Math.sqrt((c.area * 1e6) / area),
    scale = radius / 1060;
  const g = {
    c,
    radius,
    scale,
    population,
    density: population / c.area,
    nodes: [],
    edges: [],
    zones: [],
    places: [],
    households: [],
  };
  function node(x, z) {
    const id = g.nodes.length;
    g.nodes.push({ id, x: x * scale, z: z * scale, links: [] });
    return id;
  }
  function link(a, b, main = false) {
    const u = g.nodes[a],
      v = g.nodes[b],
      id = g.edges.length;
    const distance = Math.hypot(u.x - v.x, u.z - v.z);
    const modes = main
      ? ["walk", "bus", "bicycle", "car"]
      : ["walk", "bicycle", "car"];
    g.edges.push({
      id,
      a,
      b,
      distance,
      modes,
      limit: main ? 155 : 70,
      load: 0,
    });
    u.links.push([b, id]);
    v.links.push([a, id]);
  }
  const sizes = [12, ...Array(c.districts).fill(8)];
  for (
    let k = c.facilities - 12 - c.districts * 8, j = 0;
    k > 0;
    j = (j + 1) % sizes.length
  )
    if (sizes[j] < 32) {
      sizes[j]++;
      k--;
    }
  const positions = [
    [0, 0],
    [-500, 0],
    [625, 0],
    [0, 560],
    [0, -595],
  ];
  for (let d = 0; d <= c.districts; d++) {
    const [ox, oz] = positions[d].map((v) => v * c.spacing);
    const zone = {
      id: d,
      name: districts[d],
      x: ox * scale,
      z: oz * scale,
      buildings: [],
      population: 0,
    };
    g.zones.push(zone);
    const cells = [],
      lines = [];
    for (const z of [-132, -44, 0, 44, 132]) {
      const row = [];
      for (const x of z === 0
        ? [-142, 0, 142]
        : [-142, -119, -85, -51, -17, 0, 17, 51, 85, 119, 142]) {
        const n = node(ox + x, oz + z);
        if (row.length) link(row.at(-1), n, z === 0);
        row.push(n);
        if (z !== 0 && x && Math.abs(x) < 142)
          for (const side of [-1, 1]) cells.push({ n, x, z, side });
      }
      lines.push([row[0], row[(row.length - 1) / 2], row.at(-1)]);
    }
    for (let j = 1; j < 5; j++)
      for (let h = 0; h < 3; h++) link(lines[j - 1][h], lines[j][h], h === 1);
    zone.stop = lines[2][1];
    zone.gates = [lines[2][0], lines[2][2], lines[4][1], lines[0][1]];
    if (d) link(g.zones[0].gates[d - 1], zone.gates[[1, 0, 3, 2][d - 1]], true);
    const center = [
      "terminal",
      "market",
      "school",
      "office",
      "restaurant",
      "clinic",
      "administration",
      "park",
      "square",
      "shop",
      "office",
      "office",
    ];
    // Select one site per street frontage before filling the opposite side.
    const slots = cells
      .filter((q) => q.side === Math.sign(q.z))
      .sort(
        (a, b) => Math.abs(a.x) + Math.abs(a.z) - Math.abs(b.x) - Math.abs(b.z),
      );
    for (let i = 0; i < sizes[d]; i++) {
      const { n, x, z, side } = slots[i];
      const kind =
        d === 0
          ? (center[i] ??
            ["office", "restaurant", "office", "market", "school", "office"][
              i % 6
            ])
          : (["park", "shop", "house", "apartment"][i] ??
            (i % [0, 2, 4, 3, 2][d] === 0 ? "house" : "apartment"));
      const [type, context] = services[kind],
        indoor = !["park", "square", "terminal"].includes(kind);
      const width = (kind === "house" ? 18 : 27) * scale,
        depth = (kind === "house" ? 16 : 25) * scale;
      const id = g.places.length,
        rooms = type === 1 ? 6 : type === 2 ? 3 : indoor ? 2 : 4;
      const p = {
        id,
        kind,
        type,
        context,
        district: d,
        indoor,
        node: n,
        x: (ox + x) * scale,
        z: (oz + z + side * 23) * scale,
        width,
        depth,
        height:
          ({
            house: 8,
            apartment: 24,
            office: 38,
            school: 14,
            park: 0,
            square: 0,
            terminal: 0,
          }[kind] ?? 12) * scale,
        doorX: (ox + x) * scale,
        doorZ: (oz + z + side * 23) * scale - (side * depth) / 2,
        side,
        capacity:
          type === 1
            ? Math.max(48, Math.ceil(population * 0.23))
            : indoor
              ? 36
              : 72,
        rooms,
        households: [],
        residents: [],
        employees: [],
        occupancy: 0,
        services: [context, kind],
        spaces: indoor ? ["entrance", "lobby", "rooms"] : ["outdoor"],
      };
      p.hours = hours(p, c);
      p.floorArea = width * depth * (kind === "apartment" ? 4 : 1);
      p.entrance = p.exit = [p.doorX, p.doorZ];
      zone.buildings.push(id);
      g.places.push(p);
    }
  }
  const homes = g.places.filter((p) => !p.type),
    units = homes.reduce((s, p) => s + (p.kind === "house" ? 1 : 8), 0);
  const multiplier = Math.max(1, Math.ceil(population / (4 * units)));
  for (const p of homes) {
    p.rooms = multiplier * (p.kind === "house" ? 1 : 8);
    p.capacity = p.rooms * 4;
    for (let j = 0; j < p.rooms; j++) {
      const h = { id: g.households.length, home: p.id, room: j, members: [] };
      p.households.push(h.id);
      g.households.push(h);
    }
  }
  return g;
}
export function roomPoint(p, room, i) {
  const cols = p.rooms === 1 ? 1 : 2,
    rows = Math.ceil(p.rooms / cols);
  const dx = (((room % cols) + 0.5) / cols - 0.5) * p.width,
    dz = ((Math.floor(room / cols) + 0.5) / rows - 0.5) * p.depth;
  return [
    p.x +
      dx +
      (((i * 7) % 13) / 12 - 0.5) * Math.min(6, (p.width * 0.68) / cols),
    p.z +
      dz +
      (((i * 13) % 17) / 16 - 0.5) * Math.min(6, (p.depth * 0.55) / rows),
  ];
}
export function assign(w) {
  const g = w.island,
    rand = w.random.rand;
  const units = [...g.households];
  for (let i = units.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [units[i], units[j]] = [units[j], units[i]];
  }
  const offices = g.places.filter((p) => p.type === 1 && p.kind !== "school"),
    schools = g.places.filter((p) => p.kind === "school");
  for (const a of w.agents) {
    const h = units[Math.floor(a.i / 4)],
      p = g.places[h.home],
      student = a.i % 6 === 0;
    const work = w.random.pick(student ? schools : offices);
    a.home = a.goal = p;
    a.work = work;
    a.household = h.id;
    a.district = p.district;
    a.room = h.room;
    a.occupation = student
      ? "student"
      : work.kind === "administration"
        ? "civil service"
        : "office";
    if (student) a.age = 6 + rand() * 12;
    a.speed = 31 + rand() * 34;
    a.mode = "stay";
    a.trip = null;
    a.transport = { preference: rand(), penalty: {}, history: [] };
    [a.x, a.z] = roomPoint(p, h.room, a.i);
    a.trail = [[a.x, a.z]];
    h.members.push(a.i);
    p.residents.push(a.i);
    p.occupancy++;
    work.employees.push(a.i);
    g.zones[p.district].population++;
    const local = g.places.filter(
      (q) => q.district === p.district && q.type >= 2,
    );
    const center = g.places.filter((q) => !q.district && q.type >= 2);
    a.known = [
      p.id,
      work.id,
      ...local.map((q) => q.id),
      ...["market", "restaurant", "clinic", "square", "park", "terminal"].map(
        (k) => w.random.pick(center.filter((q) => q.kind === k)).id,
      ),
    ];
  }
}
// Cache only static graph searches, never world state.
const cache = new WeakMap();
function shortestTree(g, start, end, mode) {
  let paths = cache.get(g);
  if (!paths) {
    paths = new Map();
    cache.set(g, paths);
  }
  const key = start + ":" + mode;
  if (!paths.has(key)) {
    const dist = Array(g.nodes.length).fill(Infinity),
      parent = [],
      open = new Set([start]);
    dist[start] = 0;
    while (open.size) {
      let u;
      for (const i of open) if (u === undefined || dist[i] < dist[u]) u = i;
      open.delete(u);
      for (const [v, edge] of g.nodes[u].links) {
        const road = g.edges[edge];
        if (!road.modes.includes(mode)) continue;
        const d = dist[u] + road.distance;
        if (d < dist[v]) {
          dist[v] = d;
          parent[v] = [u, edge];
          open.add(v);
        }
      }
    }
    paths.set(key, { dist, parent });
  }
  const tree = paths.get(key);
  if (!Number.isFinite(tree.dist[end])) throw Error("No route");
  return tree;
}
// Candidate scoring only needs the distance, not a new route for every option.
export function routeDistance(g, start, end, mode = "walk") {
  return shortestTree(g, start, end, mode).dist[end];
}
export function path(g, start, end, mode = "walk") {
  const { dist, parent } = shortestTree(g, start, end, mode);
  const steps = [];
  for (let i = end; i !== start;) {
    const [prev, e] = parent[i],
      v = g.nodes[i];
    steps.push([v.x, v.z, e]);
    i = prev;
  }
  return { steps: steps.reverse(), distance: dist[end] };
}
