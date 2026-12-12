export const types = ["home", "work", "shop", "park"];
export const roadCenters = [-100, -60, -20, 20, 60, 100];
export const townWidth = 240,
  roadWidth = 8;
export const places = [];
for (let x = -80; x <= 80; x += 40)
  for (let z = -80; z <= 80; z += 40) {
    for (let j = 0; j < 4; j++) {
      let px = x + (j % 2 ? 9 : -9),
        pz = z + (j > 1 ? 9 : -9),
        type =
          j === 0 || j === 3 ? 0 : (x + z + j) % 3 === 0 ? 2 : j === 1 ? 1 : 3;
      places.push({
        id: places.length,
        width: 11,
        depth: 11,
        height: type === 3 ? 0.25 : 5 + (j % 2) * 4,
        x: px,
        z: pz,
        type,
        doorX: px,
        doorZ: pz + (j > 1 ? 7 : -7),
        roadZ: z + (j > 1 ? 20 : -20),
      });
    }
  }
export const groups = types.map((_, i) => places.filter((p) => p.type === i));
export function route(a, p) {
  let x = Math.round((a.x + 100) / 40) * 40 - 100;
  return [
    [a.x, a.goal.roadZ],
    [x, a.goal.roadZ],
    [x, p.roadZ],
    [p.doorX, p.roadZ],
    [p.doorX, p.doorZ],
  ];
}
export function move(a, dt) {
  let s = dt * a.speed;
  while (a.route.length && s > 0) {
    let [x, z] = a.route[0],
      dx = x - a.x,
      dz = z - a.z,
      l = Math.hypot(dx, dz);
    if (l <= s) {
      a.x = x;
      a.z = z;
      a.route.shift();
      s -= l;
    } else {
      a.x += (dx / l) * s;
      a.z += (dz / l) * s;
      s = 0;
    }
  }
}

// Geometry is shared; changing resource conditions belong to individual worlds.
places.forEach(Object.freeze);
Object.freeze(places);
export function travel(a, p) {
  if (a.goal === p) return 0;
  let { x, z } = a,
    d = 0;
  for (const [u, v] of route(a, p)) {
    d += Math.hypot(x - u, z - v);
    x = u;
    z = v;
  }
  return d / a.speed;
}
