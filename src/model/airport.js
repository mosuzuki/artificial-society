// Public road through the west district. Coordinates are unscaled island metres.
export function airport(g) {
  const s = g.scale,
    d = g.zones.length,
    west = g.zones[1],
    z = -300;
  function link(from, x, z) {
    const u = g.nodes[from],
      v = { id: g.nodes.length, x: x * s, z: z * s, links: [] };
    const id = g.edges.length;
    g.nodes.push(v);
    g.edges.push({
      id,
      a: from,
      b: v.id,
      distance: Math.hypot(v.x - u.x, v.z - u.z),
      modes: ["walk", "bus", "bicycle", "car"],
      limit: 155,
      load: 0,
    });
    u.links.push([v.id, id]);
    v.links.push([from, id]);
    return v.id;
  }
  const bend = link(west.gates[3], west.x / s, z),
    stop = link(bend, -400, z),
    hotel = link(stop, -296, z);
  const zone = {
    id: d,
    name: "Airport",
    stop,
    x: -400 * s,
    z: z * s,
    buildings: [],
    population: 0,
  };
  g.zones.push(zone);
  function site(node, kind, type, side, width, depth, rooms) {
    const id = g.places.length,
      x = g.nodes[node].x,
      y = (z + side * (12 + depth / 2)) * s,
      doorZ = (z + side * 12) * s;
    const p = {
      id,
      kind,
      type,
      context: type ? "airport" : "household",
      district: d,
      indoor: true,
      node,
      x,
      z: y,
      width: width * s,
      depth: depth * s,
      height: 13 * s,
      doorX: x,
      doorZ,
      side,
      capacity: rooms * 8,
      rooms,
      households: [],
      residents: [],
      employees: [],
      occupancy: 0,
      services: [kind],
      spaces: type ? ["arrivals", "departures", "lounge"] : ["guest rooms"],
      hours: [0, 1440],
      floorArea: width * depth * s * s,
      entrance: [x, doorZ],
      exit: [x, doorZ],
    };
    zone.buildings.push(id);
    g.places.push(p);
    return id;
  }
  const terminal = site(stop, "airport", 3, -1, 92, 46, 3);
  g.places[terminal].capacity = 256;
  g.airport = {
    district: d,
    terminal,
    hotel: site(hotel, "hotel", 0, 1, 50, 38, 96),
    runway: [-724, -450, -176],
    apron: [-400, -386],
  };
}
