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
import { ticksPerDay, extend, complete } from "./duration.js";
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
const speed = $("speed"),
  mode = $("mode8"),
  duration = $("duration7");
let previousRate = speed.value,
  stopped = false,
  lastRender = -Infinity;
let started, sampleTime, sampleTick, measured;
const days = () => (duration.disabled ? null : Number(duration.value));
function selectDays(n) {
  duration.disabled = n === null;
  duration.value = n ?? "";
  duration.placeholder = "Unlimited";
  $("target8").textContent =
    n == null ? "Unlimited" : "Target · " + n + " days";
  for (const b of $("presets8").children)
    b.classList.toggle("on", b.dataset.days === String(n));
}
for (const n of [7, 14, 30, 60, 100, 180, 365, null]) {
  const b = document.createElement("button");
  b.textContent = n ?? "Unlimited";
  b.dataset.days = String(n);
  b.onclick = () => selectDays(n);
  $("presets8").append(b);
}
duration.oninput = () => {
  $("target8").textContent = duration.validity.valid
    ? "Target · " + days() + " days"
    : "1–365 days";
  for (const b of $("presets8").children)
    b.classList.toggle("on", b.dataset.days === duration.value);
};
selectDays(100);
function sampleReset() {
  sampleTime = performance.now();
  sampleTick = model.tick;
  measured = 0;
  updated = -Infinity;
}
function setPaused(value) {
  paused = value;
  $("pause").textContent = paused ? "Resume" : "Pause";
  if (!value) sampleReset();
  updated = -Infinity;
}
$("pause").onclick = () => {
  if (!stopped && !complete(model)) setPaused(!paused);
};
$("stop8").onclick = () => {
  ended = performance.now();
  stopped = true;
  setPaused(true);
};
$("extend8").onclick = () => {
  try {
    extend(model, days());
    ended = undefined;
    $("error7").textContent = "";
    updated = -Infinity;
  } catch (e) {
    $("error7").textContent = e.message;
  }
};
for (const id of ["span8", "end8"])
  $(id).onchange = () => (updated = -Infinity);
for (const rate of [50, 100, 200, 500, 1000])
  speed.add(new Option(rate + "×", rate));
speed.add(new Option("MAX", "max"));
$("rate8").innerHTML = speed.innerHTML;
speed.title = "Target speed · MAX runs without 3D at full compute speed";
function playback(next, rate) {
  fast = next === "MAX";
  mode.value = next;
  if (!fast && rate !== "max") previousRate = rate;
  speed.value = $("rate8").value = fast ? "max" : previousRate;
  acc = 0;
  lastRender = -Infinity;
  $("fast").classList.toggle("on", fast);
  $("fast").textContent = fast ? "Show 3D" : "Headless";
  if (render) $("view").querySelector("canvas").hidden = fast;
  $("view").classList.toggle("fast", fast);
  sampleReset();
}
speed.onchange = $("rate8").onchange = (e) => {
  const rate = e?.target.value ?? speed.value;
  playback(rate === "max" ? "MAX" : fast ? "Visual" : mode.value, rate);
};
mode.onchange = () => playback(mode.value, speed.value);
$("fast").onclick = () => playback(fast ? "Visual" : "MAX", previousRate);
const clockTime = (seconds) => {
  const t = Math.floor(seconds);
  return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
};
function reportRun() {
  const now = performance.now(),
    limit = model.untilTick;
  const ready = !model.epidemic && limit === undefined;
  const finished = complete(model);
  const status = finished
    ? "Completed"
    : stopped
      ? "Stopped"
      : ready
        ? "Ready"
        : paused
          ? "Paused"
          : "Running";
  const finite = limit != null;
  const elapsed = model.tick / ticksPerDay;
  const ratio = finite ? Math.min(1, model.tick / limit) : 0;
  if (!paused && now - sampleTime >= 500) {
    const rate = ((model.tick - sampleTick) * 1000) / (now - sampleTime);
    measured = measured ? 0.65 * measured + 0.35 * rate : rate;
    sampleTime = now;
    sampleTick = model.tick;
  }
  $("progress8").hidden = !finite;
  $("progress8").value = ratio;
  $("pause7").disabled = $("pause").disabled = finished || stopped;
  $("stop8").disabled = finished || stopped || ready;
  $("extend8").disabled = !finite || stopped;
  $("status8").textContent =
    status +
    " · " +
    (fast ? "Headless" : mode.value) +
    " · " +
    speed.selectedOptions[0].text +
    (ready
      ? ""
      : " · Day " +
        elapsed.toFixed(2) +
        (finite
          ? " / " + limit / ticksPerDay + " · " + (100 * ratio).toFixed(2) + "%"
          : " · Unlimited") +
        "\nElapsed " +
        clockTime(((ended ?? now) - started) / 1000) +
        (finite
          ? " · ETA " +
            (finished
              ? "00:00:00"
              : !paused && measured
                ? clockTime((limit - model.tick) / measured)
                : "—")
          : "") +
        (measured
          ? "\nActual " +
            (measured / 6).toFixed(1) +
            "× · " +
            measured.toFixed(1) +
            " ticks/s"
          : "\nActual —"));
}
let ended;
started = performance.now();
sampleReset();
function replace(world) {
  $("mapInfo").hidden = true;
  $("error7").textContent = "";
  acc = 0;
  model = world;
  resetOpen(world);
  clearAnalysis();
  stopped = false;
  started = performance.now();
  ended = undefined;
  $("pause").disabled = false;
  $("span8").value = "0";
  $("end8").value = "";
  if (world.untilTick !== undefined)
    selectDays(world.untilTick === null ? null : world.untilTick / ticksPerDay);
  sampleReset();
  resetHealth(world);
  updated = -Infinity;
  $("resident").max = world.agents.length;
  $("facility").replaceChildren(new Option("All shops", ""));
  for (const p of world.island.places.filter((p) => p.type === 2))
    $("facility").add(new Option("Shop " + p.id, p.id));
  sync(world);
  $("notice").textContent = "";
  for (const key of ["interval", "frames"]) $(key).value = model.config[key];
  $("eventLimit8").value = model.contacts?.c.limit ?? 200000;
  $("logDays8").value = model.config.visitorLogDays ?? 7;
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
  playback("Visual", "5");
  selectDays(100);
  setPaused(true);
  replace(new Simulation({ air: {} }));
  $("setup").open = true;
  $("secondary").open = false;
  activate("health");
};
function update() {
  reportRun();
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
  $("runState").textContent = complete(model)
    ? "Completed"
    : stopped
      ? "Stopped"
      : paused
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
// Yield after each batch without the nested timer clamp. Only one task is
// outstanding, so a mode switch never starts a second stepping loop.
const queue = new MessageChannel();
queue.port1.onmessage = () => frame(performance.now());
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000));
  prev = now;
  if (!paused && !complete(model)) {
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
  if (!paused && complete(model)) {
    ended = performance.now();
    setPaused(true);
    if (model.epidemic) {
      $("span8").value = "0";
      $("end8").value = "";
      activate("health");
      $("setup").open = false;
    }
  }
  const reduced = mode.value === "Fast";
  if (
    !fast &&
    render &&
    (!reduced || paused || now - lastRender >= 250 || updated === -Infinity)
  ) {
    lastRender = now;
    render(model, selected, follow, {
      ...options(tab),
      health: $("colors").classList.contains("on"),
    });
  }
  if (
    updated === -Infinity ||
    (!paused &&
      (now - updated > 650 ||
        (model.epidemic &&
          tab === "health" &&
          !reduced &&
          Number(speed.value) <= 20 &&
          now - updated >= 200 &&
          +$("dashboard").dataset.tick !== model.tick)))
  ) {
    update();
    updated = now;
  }
  if (fast && !paused) queue.port2.postMessage(0);
  else if (reduced && !paused) setTimeout(() => frame(performance.now()), 4);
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
    setPaused(false);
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
