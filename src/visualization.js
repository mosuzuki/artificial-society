import * as T from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
import { coast, elevation } from "./model/island.js";
import { randomStream } from "./model/random.js";
import { statusColor } from "./health-colors.js";
const palette = {
  airport: 0x658ca9,
  hotel: 0xcba97f,
  house: 0xf5d3a8,
  apartment: 0xf2e6cd,
  office: 0x87b0c7,
  school: 0xf7a962,
  market: 0xde7a56,
  shop: 0xe38a6c,
  restaurant: 0xdd8558,
  clinic: 0xf5faf4,
  administration: 0x9ab9c7,
  park: 0x649c62,
  square: 0xe0cea9,
  terminal: 0xedab51,
};
const dummy = new T.Object3D(),
  color = new T.Color();
function instance(mesh, i, x, y, z, w, h, d, tint) {
  dummy.position.set(x, y, z);
  dummy.scale.set(w, h, d);
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
  if (tint != null) mesh.setColorAt(i, color.set(tint));
}
function dirty(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
function batch(scene, geometry, items, mat = new T.MeshLambertMaterial()) {
  const mesh = new T.InstancedMesh(geometry, mat, items.length);
  mesh.frustumCulled = false;
  items.forEach((row, i) => instance(mesh, i, ...row));
  scene.add(mesh);
  return mesh;
}
function terrain(scene, g) {
  const pos = [],
    colors = [],
    idx = [],
    n = 192,
    r = g.radius;
  const rings = Array.from({ length: 34 }, (_, i) => (0.966 * i) / 33).concat([
    0.974, 0.995, 1, 1.018, 1.08, 1.22, 1.5, 6,
  ]);
  rings.forEach((q, i) => {
    for (let k = 0; k < n; k++) {
      const t = (2 * Math.PI * k) / n,
        x = r * q * coast(t) * Math.cos(t),
        z = r * q * coast(t) * Math.sin(t);
      const h = q < 0.974 ? elevation(g, x, z) : q < 1 ? -0.6 : -2;
      pos.push(x, h, z);
      const c = color.set(
        q > 1.5
          ? 0x10445e
          : q >= 1.22
            ? 0x16546b
            : q >= 1.08
              ? 0x1e7282
              : q >= 1.018
                ? 0x42abb0
                : q >= 1
                  ? 0x95d9ce
                  : q >= 0.974
                    ? 0xf5dfaf
                    : h > 65
                      ? 0x6f996b
                      : h > 15
                        ? 0x76aa73
                        : 0x9aba7a,
      );
      colors.push(c.r, c.g, c.b);
      if (i) {
        const a = (i - 1) * n + k,
          b = (i - 1) * n + ((k + 1) % n);
        idx.push(a, b, a + n, b, b + n, a + n);
      }
    }
  });
  const geom = new T.BufferGeometry();
  geom.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geom.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  scene.add(
    new T.Mesh(
      geom,
      new T.MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        side: T.DoubleSide,
      }),
    ),
  );
  const { rand } = randomStream(729),
    trees = [];
  for (let i = 0; i < 4000; i++) {
    const x = r * (rand() * 2 - 1),
      z = r * (rand() * 2 - 1),
      h = elevation(g, x, z);
    if (h < 2 || Math.hypot(x, z) > r * 0.935 * coast(Math.atan2(z, x)))
      continue;
    const size = (6 + rand() * 10) * g.scale;
    trees.push([
      x,
      h + size * 0.72,
      z,
      size,
      2.8 * size,
      size,
      rand() < 0.5 ? 0x276950 : 0x478355,
    ]);
  }
  batch(scene, new T.ConeGeometry(1, 1, 6), trees);
}
function layout(scene, g) {
  terrain(scene, g);
  const scale = g.scale,
    base = [],
    buildings = [],
    roofs = [],
    roads = [],
    markers = [];
  for (const e of g.edges) {
    const a = g.nodes[e.a],
      b = g.nodes[e.b],
      wide = e.modes.includes("bus"),
      size = (wide ? 12 : 6) * scale;
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2,
      w = Math.abs(a.x - b.x),
      d = Math.abs(a.z - b.z);
    base.push([
      x,
      0.25,
      z,
      w + size + 4 * scale,
      0.5,
      d + size + 4 * scale,
      0xded5bb,
    ]);
    roads.push([
      x,
      0.64,
      z,
      w + size,
      0.35,
      d + size,
      wide ? 0x425665 : 0x657277,
    ]);
    if (wide) markers.push([x, 0.89, z, w || 1.5, 0.1, d || 1.5, 0xfcc964]);
  }
  for (const p of g.places) {
    const { x, z, width: w, depth: d, height: h } = p,
      r = g.nodes[p.node],
      tone = palette[p.kind];
    base.push(
      [x, 0.1, z, w + 2, 0.4, d + 2, p.indoor ? 0xd2c3ac : tone],
      [
        x,
        0.8,
        (p.doorZ + r.z) / 2,
        3 * scale,
        0.14,
        Math.abs(p.doorZ - r.z),
        0xe6dfc8,
      ],
    );
    if (p.indoor) {
      buildings.push([x, h / 2, z, w, h, d, tone]);
      roofs.push([
        x,
        h + 0.5,
        z,
        w + 1,
        1.7,
        d + 1,
        p.kind === "house" ? 0xbb6448 : p.type === 0 ? 0xf6ddb3 : tone,
      ]);
      const cols = p.rooms === 1 ? 1 : 2,
        rows = Math.ceil(p.rooms / cols);
      if (cols === 2) base.push([x, 0.39, z, 2.2 * scale, 0.35, d, 0xf3ead6]);
      for (let j = 1; j < rows; j++)
        for (const sign of [-1, 1])
          base.push([
            x + sign * (w / 4 + 0.55 * scale),
            1,
            z - d / 2 + (j * d) / rows,
            w / 2 - 1.1 * scale,
            2,
            0.38,
            0x695948,
          ]);
    }
  }
  if (g.airport) {
    const box = (x, y, z, w, h, d, c) =>
      base.push([x * scale, y, z * scale, w * scale, h, d * scale, c]);
    box(-450, 0.35, -450, 565, 0.65, 46, 0xadc3aa);
    box(-450, 0.78, -450, 548, 0.65, 36, 0x344354);
    for (const off of [-15, 15])
      box(-450, 1.2, -450 + off, 530, 0.2, 1.4, 0xf5f4df);
    for (let i = -680; i <= -220; i += 30)
      box(i, 1.3, -450, 16, 0.24, 1.8, 0xffffff);
    for (const x of [-697, -201])
      for (let i = -10; i <= 10; i += 4)
        box(x, 1.25, -450 + i, 18, 0.24, 2, 0xf8f7ff);
    box(-400, 0.76, -401, 20, 0.6, 76, 0x626f78);
    box(-400, 0.8, -390, 107, 0.6, 59, 0x687989);
    box(-400, 1.2, -407, 1.8, 0.2, 62, 0xffda73);
    for (const x of [-430, -405, -380]) box(x, 3, -362, 7, 5, 20, 0xe7f1ec);
    box(-461, 12, -340, 10, 24, 10, 0xf1efe1);
    box(-461, 26, -340, 17, 6, 17, 0x345878);
    box(-461, 30, -340, 19, 2, 19, 0xf6e5b5);
    for (let x = -717; x <= -182; x += 36)
      for (const z of [-469, -431]) box(x, 1.8, z, 2, 2, 2, 0xffce42);
  }
  for (const z of g.zones) {
    markers.push(
      [z.x, 1.7, z.z, 17 * scale, 2, 17 * scale, 0xffb243],
      [z.x, 9, z.z, 4, 17, 4, 0xffe8ae],
    );
  }
  batch(scene, new T.BoxGeometry(), base);
  batch(scene, new T.BoxGeometry(), markers);
  return {
    roads: batch(scene, new T.BoxGeometry(), roads),
    walls: batch(scene, new T.BoxGeometry(), buildings),
    roofs: batch(scene, new T.BoxGeometry(), roofs),
  };
}
function aircraft() {
  const root = new T.Group();
  function piece(geom, c, x, y, z) {
    const m = new T.Mesh(geom, new T.MeshLambertMaterial({ color: c }));
    m.position.set(x, y, z);
    root.add(m);
    return m;
  }
  const white = 0xf7fafb,
    teal = 0x087f89;
  piece(new T.CapsuleGeometry(2.6, 28, 5, 16), white, 0, 0, 0).rotation.z =
    Math.PI / 2;
  piece(new T.SphereGeometry(2.2, 12, 7), 0x254259, 13, 1, 0);
  for (const side of [-1, 1]) {
    const wing = piece(new T.BoxGeometry(5, 1, 17), white, -2, 0, side * 9);
    wing.rotation.y = -0.34 * side;
    piece(new T.BoxGeometry(3, 0.8, 7), teal, -12, 1, side * 4).rotation.y =
      -0.25 * side;
    piece(
      new T.CylinderGeometry(1.4, 1.4, 5, 10),
      teal,
      1,
      -1.5,
      side * 7,
    ).rotation.z = Math.PI / 2;
    piece(new T.BoxGeometry(23, 0.85, 0.3), teal, 0, 0.45, side * 2.56);
  }
  piece(new T.BoxGeometry(4, 7, 1), teal, -13, 4, 0).rotation.z = 0.3;
  return root;
}
export function createView(view, onSelect) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(46, 1, 0.6, 40000);
  scene.background = new T.Color(0x12516b);
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  view.appendChild(renderer.domElement);
  scene.add(new T.HemisphereLight(0xfffdf5, 0x819687, 1.85));
  const sun = new T.DirectionalLight(0xffefcc, 1.65);
  sun.position.set(-380, 700, 260);
  scene.add(sun);
  const map = new T.Group();
  scene.add(map);
  let angle = 0.39,
    pitch = 1.06,
    dist = 2650,
    cx = 0,
    cz = 0,
    mesh,
    plane,
    g,
    art,
    buses,
    links,
    trail,
    hot,
    ring,
    labels = [];
  let down = null,
    dragged = false;
  const canvas = renderer.domElement;
  function resize() {
    const w = Math.max(1, view.clientWidth),
      h = Math.max(1, view.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(view);
  resize();
  const reset = () => {
    cx = cz = 0;
    dist = (g.radius * 2.73) / Math.min(1, camera.aspect);
    pitch = 1.06;
    angle = 0.39;
  };
  function init(world) {
    map.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
      obj.dispose?.();
    });
    detail = null;
    map.clear();
    labels.forEach((el) => el.remove());
    g = world.island;
    art = layout(map, g);
    reset();
    labels = g.zones.map((z) => {
      const el = document.createElement("button");
      el.className = "maptag";
      el.textContent = z.name;
      el.title = "Zoom to " + z.name;
      el.onclick = () => {
        if (z.id === g.airport?.district) detail = "airport";
        cx = z.x;
        cz = z.z;
        dist = 480 * g.scale;
        if (document.getElementById("follow").classList.contains("on"))
          document.getElementById("follow").click();
      };
      view.append(el);
      return el;
    });
    const make = (geom, n, mat = new T.MeshBasicMaterial()) => {
      const m = new T.InstancedMesh(geom, mat, n);
      m.frustumCulled = false;
      map.add(m);
      return m;
    };
    plane = aircraft();
    map.add(plane);
    mesh = make(
      new T.CapsuleGeometry(0.55, 1.05, 2, 5),
      world.agents.length + 64,
    );
    buses = make(
      new T.BoxGeometry(),
      64,
      new T.MeshBasicMaterial({ color: 0xffb221 }),
    );
    hot = make(
      new T.CylinderGeometry(1, 1, 1, 16),
      500,
      new T.MeshBasicMaterial({
        color: 0xff5345,
        opacity: 0.5,
        transparent: true,
        depthWrite: false,
      }),
    );
    ring = new T.Mesh(
      new T.TorusGeometry(1, 0.15, 6, 32),
      new T.MeshBasicMaterial({ color: 0xffef43, depthTest: false }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.renderOrder = 4;
    map.add(ring);
    links = new T.LineSegments(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({
        vertexColors: true,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
      }),
    );
    map.add(links);
    trail = new T.Line(
      new T.BufferGeometry(),
      new T.LineBasicMaterial({
        color: 0x00ffff,
        depthTest: false,
        transparent: true,
      }),
    );
    map.add(trail);
  }
  canvas.onpointerdown = (e) => {
    down = [e.clientX, e.clientY];
    dragged = false;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (!down) return;
    const dx = e.clientX - down[0],
      dy = e.clientY - down[1];
    if (Math.abs(dx) + Math.abs(dy) > 2) dragged = true;
    if (e.shiftKey || e.buttons === 2) {
      cx -=
        ((dx * Math.cos(angle) + dy * Math.sin(angle)) * dist) /
        view.clientHeight;
      cz -=
        ((dy * Math.cos(angle) - dx * Math.sin(angle)) * dist) /
        view.clientHeight;
    } else {
      angle -= dx * 0.008;
      pitch = Math.max(0.22, Math.min(1.54, pitch + dy * 0.008));
    }
    down = [e.clientX, e.clientY];
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointercancel = () => (down = null);
  const info = document.getElementById("mapInfo");
  const pins = ["clinic", "plane"].map((kind) => {
    const button = document.createElement("button");
    button.className = "maptag pin7 " + kind;
    button.onclick = () => {
      detail = kind;
    };
    view.append(button);
    return button;
  });
  let detail = null;
  info.onclick = () => {
    detail = null;
    info.hidden = true;
  };
  canvas.onpointerup = (e) => {
    down = null;
    if (dragged || !mesh) return;
    const r = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - r.left) * 2) / r.width - 1,
        1 - ((e.clientY - r.top) * 2) / r.height,
      ),
      camera,
    );
    if (plane.visible && ray.intersectObject(plane, true).length) {
      detail = "plane";
      return;
    }
    for (const b of g.places.filter((b) =>
      ["clinic", "airport"].includes(b.kind),
    )) {
      const hit = ray.ray.intersectBox(
        new T.Box3(
          new T.Vector3(b.x - b.width / 2, 0, b.z - b.depth / 2),
          new T.Vector3(b.x + b.width / 2, b.height, b.z + b.depth / 2),
        ),
        new T.Vector3(),
      );
      if (hit) {
        detail = b.kind;
        return;
      }
    }
    mesh.computeBoundingSphere();
    const hit = ray.intersectObject(mesh)[0];
    if (hit) onSelect(hit.instanceId);
  };
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (g)
        dist = Math.max(
          28,
          Math.min(g.radius * 6, dist * Math.exp(e.deltaY * 0.0013)),
        );
    },
    { passive: false },
  );
  const vec = new T.Vector3();
  function draw(w, selected, follow, options) {
    if (g !== w.island) init(w);
    const { agents, minute } = w,
      a = agents[selected],
      scale = Math.max(1, dist / 490);
    const { cut, mobility, contact, focus, context, type, heat } = options;
    if (agents.length > mesh.instanceMatrix.count) {
      map.remove(mesh);
      mesh.dispose();
      mesh = new T.InstancedMesh(
        mesh.geometry,
        mesh.material,
        agents.length + 128,
      );
      mesh.frustumCulled = false;
      map.add(mesh);
    }
    mesh.count = agents.length;
    const p = w.air?.aircraft;
    plane.visible = !!p && p.status !== "offshore";
    if (plane.visible) {
      plane.position.set(p.x, p.y, p.z);
      plane.scale.setScalar(g.scale * Math.max(1, Math.min(2, dist / 1300)));
      plane.rotation.y =
        p.status === "taxi in"
          ? -Math.PI / 2
          : p.status === "taxi out"
            ? Math.PI / 2
            : 0;
      plane.rotation.z =
        p.status === "climb" ? 0.19 : p.status === "approach" ? -0.12 : 0;
    }
    renderer.domElement.dataset.flight = p?.status ?? "closed";
    art.walls.visible = art.roofs.visible = !cut;
    for (const b of agents) {
      if (b.away || (b.mode === "dead" && !options.health)) {
        instance(mesh, b.i, b.x, -100, b.z, 0, 0, 0, 0x9da7af);
        continue;
      }
      const h =
        cut || (b.mode !== "stay" && b.mode !== "dead") ? 1 : b.goal.height + 1;
      instance(
        mesh,
        b.i,
        b.x,
        h + scale,
        b.z,
        scale,
        scale,
        scale,
        options.health
          ? statusColor(b)
          : b === a
            ? 0xffea19
            : b.mode === "bus"
              ? 0xff971d
              : b.mode === "wait"
                ? 0xd45036
                : b.mode === "walk"
                  ? 0xfefefb
                  : 0x2d4654,
      );
    }
    dirty(mesh);
    ring.visible = !a.away && a.mode !== "dead";
    ring.position.set(a.x, scale * 3 + 1, a.z);
    ring.scale.setScalar(2.1 * scale);
    buses.count = Math.min(64, w.transit.buses.length);
    for (let i = 0; i < buses.count; i++) {
      const b = w.transit.buses[i],
        east = b.routeId <= 2,
        l = Math.max(12, scale * 4);
      instance(
        buses,
        i,
        b.x,
        4 + scale,
        b.z,
        east ? l : l * 0.48,
        4 + scale,
        east ? l * 0.48 : l,
      );
    }
    dirty(buses);
    for (const e of g.edges)
      art.roads.setColorAt(
        e.id,
        color.set(
          mobility && e.load > 0
            ? e.load > 6
              ? 0xe25236
              : 0xf8b75a
            : e.modes.includes("bus")
              ? 0x425665
              : 0x657277,
        ),
      );
    art.roads.instanceColor.needsUpdate = true;
    trail.visible = mobility;
    if (mobility) {
      trail.geometry.dispose();
      trail.geometry = new T.BufferGeometry().setFromPoints(
        [...a.trail, [a.x, a.z]].map(([x, z]) => new T.Vector3(x, 6, z)),
      );
    }
    const pos = [],
      colors = [],
      cells = new Map();
    links.visible = contact;
    hot.count = 0;
    if (contact) {
      for (const k in w.contacts.active) {
        const e = w.contacts.active[k];
        if (
          e.end !== w.contacts.sampled ||
          e.duration < w.contacts.c.minimum ||
          e.type !== type ||
          (context !== "all" && e.context !== context) ||
          (focus && e.a !== selected && e.b !== selected)
        )
          continue;
        const u = w.contacts.positions[e.a],
          v = w.contacts.positions[e.b],
          x = (u.x + v.x) / 2,
          z = (u.z + v.z) / 2;
        const key = Math.floor(x / 30) + "," + Math.floor(z / 30);
        if (!cells.has(key)) cells.set(key, { x, z, n: 0 });
        cells.get(key).n++;
        if (pos.length >= 3600) continue;
        pos.push(u.x, 6, u.z, v.x, 6, v.z);
        const c = color.set(
          e.duration >= 15 ? 0xfb3f34 : e.duration >= 5 ? 0xff9712 : 0xffea70,
        );
        colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      if (heat)
        for (const { x, z, n } of cells.values()) {
          if (hot.count >= 500) break;
          const r = 4 + Math.sqrt(n) * 3;
          instance(hot, hot.count++, x, 7, z, r, 1, r);
        }
      dirty(hot);
      links.geometry.dispose();
      links.geometry = new T.BufferGeometry();
      links.geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(pos, 3),
      );
      links.geometry.setAttribute(
        "color",
        new T.Float32BufferAttribute(colors, 3),
      );
    }
    const x = follow ? a.x : cx,
      z = follow ? a.z : cz;
    camera.position.set(
      x + dist * Math.cos(pitch) * Math.sin(angle),
      dist * Math.sin(pitch),
      z + dist * Math.cos(pitch) * Math.cos(angle),
    );
    camera.lookAt(x, 0, z);
    sun.intensity =
      0.65 +
      Math.max(0, Math.sin((((minute % 1440) / 60 - 6) * Math.PI) / 12)) * 1.15;
    const hospital = g.places.find((b) => b.kind === "clinic");
    for (const [i, site] of [hospital, plane.visible ? p : null].entries()) {
      const pin = pins[i];
      pin.hidden = true;
      if (!site || (!i && !w.epidemic)) continue;
      vec.set(site.x, i ? p.y + 8 : site.height + 10, site.z).project(camera);
      if (Math.abs(vec.x) > 0.88 || Math.abs(vec.y) > 0.86 || vec.z > 1)
        continue;
      pin.hidden = false;
      pin.style.left = (vec.x * 0.5 + 0.5) * 100 + "%";
      pin.style.top = (-vec.y * 0.5 + 0.5) * 100 + "%";
      pin.textContent = i
        ? "✈ " +
          (minute < p.arrival
            ? "In"
            : minute < p.departure - 4
              ? "Parked"
              : "Out") +
          " · " +
          p.passengers.length
        : "✚ Hospital · " + w.epidemic.bedsUsed;
    }
    if (detail === "plane" && !plane.visible) detail = null;
    info.hidden = !detail;
    const day = w.air?.daily.at(-1);
    if (detail)
      info.textContent =
        (detail === "plane"
          ? "AS " +
            p.flightId +
            " · " +
            (minute < p.arrival
              ? "Arrival"
              : minute < p.departure - 4
                ? "Arrived · parked"
                : "Departure") +
            " · " +
            p.passengers.length +
            " aboard"
          : detail === "airport"
            ? "Airport today · " +
              day.arrivals +
              " in / " +
              day.departures +
              " out"
            : "Hospital · " + (w.epidemic?.bedsUsed ?? 0) + " inpatients") +
        " ×";
    renderer.render(scene, camera);
    renderer.domElement.dataset.tick = w.tick;
    renderer.domElement.dataset.layer = options.health ? "health" : "activity";
    g.zones.forEach((zone, i) => {
      vec.set(zone.x, 15, zone.z).project(camera);
      const el = labels[i];
      el.hidden =
        (i === 0 && w.epidemic && !pins[0].hidden) ||
        dist < g.radius * 0.85 ||
        Math.abs(vec.x) > 0.85 ||
        Math.abs(vec.y) > 0.86 ||
        vec.z > 1;
      el.style.left = (vec.x * 0.5 + 0.5) * 100 + "%";
      el.style.top = (-vec.y * 0.5 + 0.5) * 100 + "%";
    });
  }
  draw.airport = () => {
    if (!g?.airport) return;
    cx = -435 * g.scale;
    cz = -395 * g.scale;
    dist = 570 * g.scale;
  };
  draw.reset = () => {
    if (g) reset();
  };
  draw.zoom = (f) => {
    if (g) dist = Math.max(28, Math.min(g.radius * 6, dist * f));
  };
  return draw;
}
