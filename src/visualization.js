import * as T from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js";
import {
  places,
  types,
  townWidth,
  roadCenters,
  roadWidth,
} from "./model/space.js";
const colors = [0xb6a18a, 0x7799ad, 0xd0a36b, 0x729e64];
export function createView(view, population, onSelect) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x9bafb6);
  const camera = new T.PerspectiveCamera(48, 1, 1, 1000);
  let angle = 0.75,
    pitch = 0.85,
    dist = 390;
  const renderer = new T.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.appendChild(renderer.domElement);
  scene.add(new T.HemisphereLight(0xffffff, 0x62705b, 2));
  const sun = new T.DirectionalLight(0xfff2d4, 2);
  sun.position.set(80, 150, 60);
  scene.add(sun);
  function box(x, z, w, d, h, color, y = 0) {
    const m = new T.Mesh(
      new T.BoxGeometry(w, h, d),
      new T.MeshStandardMaterial({ color }),
    );
    m.position.set(x, y + h / 2, z);
    scene.add(m);
    return m;
  }
  box(0, 0, townWidth, townWidth, 1, 0x8ba57a, -1);
  for (const i of roadCenters) {
    box(i, 0, roadWidth, townWidth, 0.05, 0x52616a);
    box(0, i, townWidth, roadWidth, 0.05, 0x52616a);
  }
  for (const p of places)
    box(p.x, p.z, p.width, p.depth, p.height, colors[p.type]);
  const mesh = new T.InstancedMesh(
    new T.CapsuleGeometry(0.48, 1.1, 3, 6),
    new T.MeshStandardMaterial(),
    population,
  );
  scene.add(mesh);
  mesh.frustumCulled = false;
  const dummy = new T.Object3D(),
    color = new T.Color();
  let dragging = false,
    lastX = 0,
    lastY = 0,
    dragged = false;
  renderer.domElement.onpointerdown = (e) => {
    dragging = true;
    dragged = false;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.domElement.setPointerCapture(e.pointerId);
  };
  renderer.domElement.onpointermove = (e) => {
    if (dragging) {
      let dx = e.clientX - lastX,
        dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) dragged = true;
      angle -= dx * 0.008;
      pitch = Math.max(0.18, Math.min(1.5, pitch + dy * 0.008));
      lastX = e.clientX;
      lastY = e.clientY;
    }
  };
  renderer.domElement.onpointercancel = () => (dragging = false);
  renderer.domElement.onpointerup = (e) => {
    dragging = false;
    if (!dragged) {
      let r = renderer.domElement.getBoundingClientRect(),
        ray = new T.Raycaster();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          (-(e.clientY - r.top) / r.height) * 2 + 1,
        ),
        camera,
      );
      let hit = ray.intersectObject(mesh)[0];
      if (hit) onSelect(hit.instanceId);
    }
  };
  renderer.domElement.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      dist = Math.max(35, Math.min(500, dist + e.deltaY * 0.35));
    },
    { passive: false },
  );
  function resize() {
    let w = Math.max(1, view.clientWidth),
      h = Math.max(1, view.clientHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(view);
  resize();
  return function render({ agents, minute }, selected, follow) {
    for (const a of agents) {
      dummy.position.set(a.x, a.y + 1, a.z);
      dummy.updateMatrix();
      mesh.setMatrixAt(a.i, dummy.matrix);
      color.set(
        a.i === selected
          ? 0xffff00
          : a.route.length
            ? 0xf2e7cb
            : colors[types.indexOf(a.act)],
      );
      mesh.setColorAt(a.i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    camera.position.set(
      dist * Math.cos(pitch) * Math.sin(angle),
      dist * Math.sin(pitch),
      dist * Math.cos(pitch) * Math.cos(angle),
    );
    const center = follow ? agents[selected] : { x: 0, z: 0 };
    camera.position.x += center.x;
    camera.position.z += center.z;
    camera.lookAt(center.x, 0, center.z);
    let daylight = Math.max(
      0.22,
      Math.sin((((minute % 1440) / 60 - 6) * Math.PI) / 12),
    );
    sun.intensity = daylight * 2;
    renderer.render(scene, camera);
  };
}
