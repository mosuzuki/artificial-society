import { inspect } from "./inspect.js";
import { communities } from "./model/social.js";
export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const pair = (k, v) =>
  '<div class="pair"><span>' + esc(k) + "</span><b>" + esc(v) + "</b></div>";
const num = (n) => n.toFixed(2);
function bars(values, max = 1) {
  return Object.entries(values)
    .map(
      ([key, v]) =>
        '<div class="pair meter"><span>' +
        esc(key) +
        '</span><div class="track"><i style="width:' +
        Math.max(0, Math.min(100, (100 * v) / max)) +
        '%"></i></div><b>' +
        (max === 1 ? num(v) : Math.round(v)) +
        "</b></div>",
    )
    .join("");
}
function details(key, v) {
  return (
    "<details><summary>" +
    esc(key) +
    "</summary><pre>" +
    esc(
      JSON.stringify(
        v,
        (_, x) => (typeof x === "number" ? +x.toFixed(4) : x),
        2,
      ),
    ) +
    "</pre></details>"
  );
}
function person(a, w, resident) {
  const t = a.traces.at(-1);
  return (
    "<h2>Agent inspector</h2>" +
    pair("Resident", a.i + 1) +
    (a.disease
      ? "<h3>Health · researcher</h3>" +
        pair(
          "Vital / last infection state",
          a.disease.vital + " · " + a.disease.infection,
        ) +
        pair("Clinical state", a.disease.clinical) +
        pair("Immunity", num(a.disease.immunity)) +
        pair("Inpatient", a.disease.admitted ? "Yes" : "No") +
        pair(
          "Episodes / death minute",
          a.disease.episodes.length + " / " + (a.disease.death ?? "—"),
        ) +
        "<h3>Resident knowledge</h3>" +
        pair(
          "Felt symptoms / test",
          a.disease.clinical + " / " + a.disease.test,
        ) +
        details("Health history · researcher", a.disease.history) +
        details("Infection episodes", a.disease.episodes) +
        details(
          "Health and decisions",
          a.traces
            .filter((t) => t.state.perception.healthSignals)
            .map((t) => ({
              minute: t.minute,
              signals: t.state.perception.healthSignals,
              selected: t.selected,
              effects: t.rows.map((r) => [r.target, r.components.illness ?? 0]),
            })),
        )
      : "") +
    pair(
      a.mode === "dead" ? "Last goal" : a.route.length ? "Travelling to" : "At",
      (a.disease?.admitted ? "hospital" : a.act) + " · " + a.goal.id,
    ) +
    pair("Home / work", a.home.id + " / " + a.work.id) +
    pair("Position", [a.x, a.y, a.z].map(num).join(", ")) +
    resident(w, a) +
    "<h3>Physical state</h3>" +
    bars(
      {
        hunger: a.hunger,
        thirst: a.thirst,
        fatigue: a.fatigue,
        energy: a.energy,
        health: a.health,
        resources: a.resources,
      },
      100,
    ) +
    "<h3>Current priorities</h3>" +
    bars(Object.fromEntries(a.goals.map((k) => [k, a.needs[k]]))) +
    "<h3>Last decision</h3>" +
    (t
      ? pair(t.policy + " · min " + num(t.minute), "→ " + t.selected) +
        t.rows
          .map((r) =>
            pair(
              (r.target === t.selected ? "✓ " : "") + r.action + " " + r.target,
              num(r.utility) + " / " + num(r.score),
            ),
          )
          .join("") +
        '<p class="note">Utility / adjusted score · Facility IDs start at zero.</p>'
      : '<p class="note">Awaiting first decision.</p>') +
    Object.entries({
      ...inspect(a),
      "Belief updates": a.updates,
      Learning: a.learning,
    })
      .map(([k, v]) => details(k, v))
      .join("")
  );
}
function plot(values) {
  if (values.length < 2)
    return '<p class="note">Two completed actions are needed to plot a curve.</p>';
  const min = Math.min(0, ...values),
    max = Math.max(0.01, ...values);
  return (
    '<svg class="chart" viewBox="0 0 320 93"><polyline fill="none" stroke="#6ce3c8" stroke-width="2" points="' +
    values
      .map(
        (v, i) =>
          8 +
          (304 * i) / (values.length - 1) +
          "," +
          (84 - (76 * (v - min)) / (max - min)),
      )
      .join(" ") +
    '"/></svg>' +
    pair("Range", num(min) + " … " + num(max))
  );
}
function monitor(a, w) {
  const l = a.learning,
    actions = {};
  for (const h of a.history) actions[h.action] = (actions[h.action] ?? 0) + 1;
  return (
    "<h2>Cognitive monitor</h2>" +
    pair("Resident " + (a.i + 1), a.policy ?? w.config.policy) +
    pair("Learning rate", num(l.rate)) +
    pair("Total reward", num(l.total)) +
    pair("Successful actions", l.successes + " / " + l.attempts) +
    pair(
      "Episodes retained / formed",
      a.memory.episodic.length + " / " + a.memory.serial,
    ) +
    "<h3>Cumulative reward · last " +
    a.history.length +
    " actions</h3>" +
    plot(a.history.map((h) => h.cumulative)) +
    "<h3>Food need at decision</h3>" +
    plot(a.history.map((h) => h.needs.food)) +
    "<h3>Completed actions · recent</h3>" +
    bars(actions, Math.max(2, a.history.length)) +
    "<h3>Needs · last decision</h3>" +
    bars(a.needs) +
    "<h3>Personality</h3>" +
    bars(a.personality) +
    details("Plan, memory & reward history", a.history) +
    details("Belief updates", a.updates) +
    details("Value estimates", l.values)
  );
}
function network(a, w) {
  const ties = Object.entries(a.memory.social).sort(
      (x, y) => y[1].strength - x[1].strength,
    ),
    groups = communities(w.agents);
  const nodes = ties
    .slice(0, 14)
    .map(([id, t], i) => {
      const angle = (2 * Math.PI * i) / Math.min(ties.length, 14),
        x = 155 + 118 * Math.cos(angle),
        y = 110 + 89 * Math.sin(angle);
      return (
        '<line x1="155" y1="110" x2="' +
        x +
        '" y2="' +
        y +
        '" stroke="' +
        (t.origin === "formed" ? "#6ce3c8" : "#ffbb72") +
        '" stroke-width="' +
        (1 + 3 * t.strength) +
        '"/><circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="14" fill="#305268"/><text x="' +
        x +
        '" y="' +
        (y + 4) +
        '">' +
        (+id + 1) +
        "</text>"
      );
    })
    .join("");
  return (
    "<h2>Social network</h2>" +
    pair("Resident " + (a.i + 1), ties.length + " ties") +
    '<svg class="chart" viewBox="0 0 310 220" text-anchor="middle" fill="white" font-size="10">' +
    nodes +
    '<circle cx="155" cy="110" r="18" fill="#6ce3c8"/><text x="155" y="114" fill="#101b24">' +
    (a.i + 1) +
    '</text></svg><p class="note">Up to 14 strongest ties · Mint formed here · Amber initial · Width shows strength.</p>' +
    ties
      .slice(0, 14)
      .map(([id, t]) =>
        pair(
          "Resident " + (+id + 1),
          t.count + " contacts · " + num(t.trust) + " trust",
        ),
      )
      .join("") +
    "<h3>World</h3>" +
    pair("Mutual groups", groups.length) +
    pair("Largest group", Math.max(0, ...groups.map((g) => g.length))) +
    pair("Expired directed ties", w.lost) +
    Object.entries(w.socialCounts)
      .map(([k, v]) => pair(k, v))
      .join("") +
    details(
      "Recent messages",
      w.interactions.filter((e) => e.message).slice(-10),
    ) +
    details("All ties", a.memory.social)
  );
}
export function panel(tab, a, w, resident) {
  const fn = { person, monitor, social: network }[tab];
  if (!fn) return;
  const el = $(tab);
  const opened = Array.from(el.querySelectorAll("details"), (d) => [
    d.open,
    d.querySelector("pre").scrollTop,
  ]);

  el.innerHTML = fn(a, w, resident);
  el.querySelectorAll("details").forEach((d, i) => {
    if (opened[i]?.[0]) {
      d.open = true;
      d.querySelector("pre").scrollTop = opened[i][1];
    }
  });
}
