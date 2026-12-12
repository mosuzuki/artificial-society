import { sync, control, showControl } from "./control.js";
import { laboratory } from "./lab.js";
import { Simulation, stepMinutes } from "./model/engine.js";
import { snapshot, activityCounts } from "./statistics.js";
import { $, esc, panel } from "./panels.js";
let model = new Simulation(),
  selected = 0,
  tab = "person",
  paused = false,
  fast = false,
  follow = false,
  render,
  prev = performance.now(),
  acc = 0,
  updated = -Infinity;
function notify(e) {
  $("error").textContent = e.message ?? e;
}
function download(data, name) {
  const url = URL.createObjectURL(
    data instanceof Blob
      ? data
      : new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function activate(name) {
  tab = name;
  for (const b of document.querySelectorAll("[data-tab]")) {
    const active = b.dataset.tab === name;
    b.classList.toggle("on", active);
    $(b.dataset.tab).hidden = !active;
  }
  $("agentBar").hidden = !["person", "monitor", "social"].includes(name);
  document.querySelector(".scroll").scrollTop = 0;
  updated = -Infinity;
}
for (const b of document.querySelectorAll("[data-tab]"))
  b.onclick = () => activate(b.dataset.tab);
function select(i) {
  selected = (i + model.agents.length) % model.agents.length;
  $("resident").value = selected + 1;
  updated = -Infinity;
}
$("resident").onchange = () => {
  if ($("resident").reportValidity()) select(+$("resident").value - 1);
};
$("prev").onclick = () => select(selected - 1);
$("next").onclick = () => select(selected + 1);
$("follow").onclick = () => {
  $("follow").classList.toggle("on", (follow = !follow));
};
$("pause").onclick = () => {
  $("pause").textContent = (paused = !paused) ? "Resume" : "Pause";
  updated = -Infinity;
};
$("fast").onclick = () => {
  $("fast").classList.toggle("on", (fast = !fast));
  $("fast").textContent = fast ? "Show 3D" : "Headless";
  if (render) $("view").querySelector("canvas").hidden = fast;
  updated = -Infinity;
};
function replace(world) {
  model = world;
  sync(world);
  $("notice").textContent = "";
  for (const key of ["interval", "frames"]) $(key).value = model.config[key];
  $("aggregate").checked = model.config.aggregate;
  select(selected);
  $("seed").value = model.seed;
  acc = 0;
  prev = performance.now();
}
$("reset").onclick = () => {
  if ($("seed").reportValidity())
    replace(new Simulation({ seed: +$("seed").value }));
};
$("export").onclick = () =>
  download(
    snapshot(model),
    "society-" + model.seed + "-" + model.tick + ".json",
  );
function update() {
  const m = Math.floor(model.minute) % 1440;
  $("clock").textContent =
    "Day " +
    (1 + Math.floor(model.minute / 1440)) +
    " · " +
    [Math.floor(m / 60), m % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  $("runState").textContent = paused
    ? "Ⅱ PAUSED"
    : fast
      ? "▶ HEADLESS"
      : "● LIVE";
  $("worldName").textContent =
    (model.meta?.id ?? "Original") + " · Tick " + model.tick;
  $("stats").innerHTML = Object.entries({
    population: model.agents.length,
    ...activityCounts(model.agents),
    pairs: model.pairs,
  })
    .map(
      ([k, v]) =>
        "<div><small>" +
        esc(k) +
        "</small><b>" +
        v.toLocaleString("en-US") +
        "</b></div>",
    )
    .join("");
  if (tab === "ai") showControl(model);
  panel(tab, model.agents[selected], model);
}
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  if (!paused) {
    if (fast) {
      const end = performance.now() + 10;
      do {
        model.step();
      } while (performance.now() < end);
    } else {
      acc += dt * Number($("speed").value) * 3;
      while (acc >= stepMinutes) {
        model.step();
        acc -= stepMinutes;
      }
    }
  }
  if (!fast && render) render(model, selected, follow);
  if (now - updated > 500) {
    update();
    updated = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
import("./visualization.js")
  .then(({ createView }) => {
    render = createView($("view"), model.agents.length, (i) => {
      select(i);
      activate("person");
    });
    $("view").querySelector("canvas").hidden = fast;
  })
  .catch((e) => notify("3D unavailable · " + e.message));

laboratory(
  () => model,
  (world) => {
    replace(world);
    paused = true;
    $("pause").textContent = "Resume";
  },
  download,
);

control(() => model, download);
