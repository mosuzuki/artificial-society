import {inspect} from "./inspect.js";
import { Simulation, stepMinutes } from "./model/engine.js";
import { activityCounts, snapshot } from "./statistics.js";
import { createView } from "./visualization.js";
const $ = (id) => document.getElementById(id);
let model = new Simulation(),
  selected = -1,
  paused = false;
const render = createView($("view"), model.agents.length, (id) => {
  selected = id;
});
$("pause").onclick = () => {
  paused = !paused;
  $("pause").textContent = paused ? "Resume" : "Pause";
};
$("reset").onclick = () => {
  if (!$("seed").reportValidity()) return;
  model = new Simulation({ seed: Number($("seed").value) });
  selected = -1;
  acc = 0;
  prev = performance.now();
};
$("export").onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(snapshot(model))], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "society-" + model.seed + "-" + model.tick + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
let prev = performance.now(),
  acc = 0;
function frame(now) {
  let dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  if (!paused) {
    acc += dt * Number($("speed").value) * 3;
    while (acc >= stepMinutes) {
      model.step();
      acc -= stepMinutes;
    }
  }
  render(model, selected);
  const { minute, agents } = model,
    counts = activityCounts(agents);
  let m = Math.floor(minute) % 1440;
  $("clock").textContent =
    "Day " +
    (1 + Math.floor(minute / 1440)) +
    " · " +
    String(Math.floor(m / 60)).padStart(2, "0") +
    ":" +
    String(m % 60).padStart(2, "0");
  $("stats").innerHTML =
    "Population: " +
    agents.length.toLocaleString("en-US") +
    "<br>" +
    Object.entries(counts)
      .map(([k, v]) => k + ": " + v)
      .join("<br>") +
    "<br>Co-present pairs: " +
    model.pairs;
  if (selected >= 0) {
    let a = agents[selected];
    $("person").innerHTML =
      "ID " +
      (a.i + 1) +
      "<br>Activity: " +
      (a.route.length ? "Moving to " : "") +
      a.act +
      "<br>Hunger: " +
      a.hunger.toFixed(0) +
      "<br>Fatigue: " +
      a.fatigue.toFixed(0) +
      "<br>Social preference: " +
      a.social.toFixed(2);
    $("person").append(document.createTextNode(JSON.stringify(inspect(a),null,2)));
  } else $("person").textContent = "Click a resident.";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
