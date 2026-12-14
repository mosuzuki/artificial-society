import { setupOpen, openPanel, resetOpen } from "./open-ui.js";
import { population } from "./model/population.js";
import { setupHealth, healthPanel, resetHealth } from "./health-ui.js";
import {
  setup,
  options,
  islandPanel,
  clearAnalysis,
  resident,
} from "./island-ui.js";
import { sync, control, showControl } from "./control.js";
import { laboratory } from "./lab.js";
import { Simulation, stepMinutes } from "./model/engine.js";
import { snapshot, activityCounts } from "./statistics.js";
import { $, esc, panel } from "./panels.js";
let lastStop = -1;
let model = new Simulation({ air: {} }),
  selected = 0,
  tab = "island",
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
  $("agentBar").hidden = ![
    "person",
    "monitor",
    "social",
    "mobility",
    "contacts",
    "analytics",
  ].includes(name);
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
const speed = $("speed");
for (const rate of [50, 100, 200, 500, 1000])
  speed.add(new Option(rate + "×", rate));
speed.add(new Option("MAX", "max"));
speed.title = "Target speed · MAX runs without 3D at full compute speed";
let previousRate = speed.value;
speed.onchange = () => {
  if (speed.value !== "max") previousRate = speed.value;
  if ((speed.value === "max") !== fast) $("fast").click();
  acc = 0;
};
$("fast").onclick = () => {
  speed.value = fast ? previousRate : "max";
  acc = 0;
  $("fast").classList.toggle("on", (fast = !fast));
  $("fast").textContent = fast ? "Show 3D" : "Headless";
  if (render) $("view").querySelector("canvas").hidden = fast;
  $("view").classList.toggle("fast", fast);
  updated = -Infinity;
};
function replace(world) {
  $("mapInfo").hidden = true;
  $("error7").textContent = "";
  acc = 0;
  model = world;
  resetOpen(world);
  clearAnalysis();
  lastStop = -1;
  resetHealth(world);
  updated = -Infinity;
  $("resident").max = world.agents.length;
  $("facility").replaceChildren(new Option("All shops", ""));
  for (const p of world.island.places.filter((p) => p.type === 2))
    $("facility").add(new Option("Shop " + p.id, p.id));
  sync(world);
  $("notice").textContent = "";
  for (const key of ["interval", "frames"]) $(key).value = model.config[key];
  $("aggregate").checked = model.config.aggregate;
  select(selected);
  $("seed").value = model.seed;
  $("islandSeed").value = model.seed;
  $("ai-count").max = model.agents.length;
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
$("pause7").onclick = () => $("pause").click();
$("reset7").onclick = () => {
  for (const id of ["basic", "extra"]) $(id).reset();
  $("preset6").onchange();
  $("error7").textContent = "";
  if (fast) $("fast").click();
  if (!paused) $("pause").click();
  replace(new Simulation({ air: {} }));
  $("setup").open = true;
  $("secondary").open = false;
  activate("health");
};
function update() {
  $("pause7").textContent = paused ? "Resume" : "Pause";
  const x = population(model),
    s = model.air,
    t = s?.daily.at(-1);
  $("flows").innerHTML = Object.entries({
    "On island": x.present,
    Registered: x.registered,
    Visiting: x.visitorsOnIsland,
    Away: x.absent,
    "In today": t?.arrivals ?? 0,
    "Out today": t?.departures ?? 0,
    "Total in": s?.arrivals ?? 0,
    "Total out": s?.departures ?? 0,
  })
    .map(([k, v]) => "<div>" + k + "<b>" + v + "</b></div>")
    .join("");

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
    population: model.air
      ? population(model).present
      : model.epidemic
        ? model.agents.filter((a) => a.mode !== "dead").length
        : model.agents.length,
    ...activityCounts(model.agents),
    "Site pairs": model.pairs,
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
  $("resident").max = model.agents.length;
  openPanel(tab, model);
  healthPanel(tab, model, fast);
  islandPanel(tab, model, model.agents[selected]);
  panel(tab, model.agents[selected], model, resident);
}
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000));
  prev = now;
  if (!paused) {
    if (fast) {
      const end = performance.now() + 40;
      do {
        model.step();
      } while (performance.now() < end && model.tick !== model.untilTick);
    } else {
      const end = performance.now() + 24;
      acc += dt * Number(speed.value) * 3;
      while (acc >= stepMinutes) {
        model.step();
        acc -= stepMinutes;
        if (model.tick === model.untilTick || performance.now() >= end) {
          acc %= stepMinutes;
          break;
        }
      }
    }
  }
  if (
    !paused &&
    model.tick === model.untilTick &&
    model.untilTick !== lastStop
  ) {
    lastStop = model.tick;
    $("pause").click();
  }
  if (!fast && render)
    render(model, selected, follow, {
      ...options(tab),
      health: $("colors").classList.contains("on"),
    });
  if (
    updated === -Infinity ||
    (!paused &&
      (now - updated > 650 ||
        (model.epidemic &&
          tab === "health" &&
          Number(speed.value) <= 20 &&
          +$("dashboard").dataset.tick !== model.tick)))
  ) {
    update();
    updated = now;
  }
  if (fast && !paused) setTimeout(() => frame(performance.now()), 0);
  else requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
import("./visualization.js")
  .then(({ createView }) => {
    render = createView($("view"), (i) => {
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

setupHealth(
  () => model,
  download,
  () => {
    updated = -Infinity;
  },
);
setupOpen(
  () => model,
  (w) => {
    replace(w);
    if (paused) $("pause").click();
    $("setup").open = false;
    $("secondary").open = false;
    activate("health");
  },
  download,
  () => (updated = -Infinity),
);
$("openSetup").onclick = () => activate("health");
$("zoom6").onclick = () => {
  if (follow) $("follow").click();
  render?.airport();
};
activate("island");
setup(
  () => model,
  (w) => {
    replace(w);
    paused = true;
    $("pause").textContent = "Resume";
  },
  download,
  () => selected,
);
$("cut").onclick = () => $("cut").classList.toggle("on");
$("all").onclick = () => {
  if (follow) $("follow").click();
  render?.reset();
};
$("plus").onclick = () => render?.zoom(0.65);
$("minus").onclick = () => render?.zoom(1.5);
for (const id of ["placeFilter", "layer", "focus", "heat"])
  $(id).onchange = () => (updated = -Infinity);
