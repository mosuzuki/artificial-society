import { $, pair } from "./panels.js";
import { tableCSV } from "./data.js";
import { names } from "./health-ui.js";
import {
  presets,
  labels,
  design,
  experiment,
  outcomes,
  datasets,
  exportOpen,
} from "./scenarios.js";
import {
  configurePolicies,
  defaults,
  controls,
} from "./model/interventions.js";
import { population } from "./model/population.js";

const titles = {
  border: "Border control",
  mobility: "Optional outings",
  vaccine: "Vaccination",
};
const num = (id) => $(id).valueAsNumber;
const format = (n) =>
  n == null ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const stamp = (t) =>
  t == null
    ? "—"
    : "D" +
      (1 + Math.floor(t / 1440)) +
      " " +
      [Math.floor((t % 1440) / 60), Math.floor(t % 60)]
        .map((n) => String(n).padStart(2, "0"))
        .join(":");
function parameters() {
  const t = presets[$("preset6").value];
  $("severe7").value = +(100 * t.symptoms * t.moderate * t.severe).toFixed(4);
  $("ifr7").value = +(
    100 *
    t.symptoms *
    t.moderate *
    t.severe *
    t.critical *
    t.fatal
  ).toFixed(2);
  $("parameters6").innerHTML = Object.entries(presets[$("preset6").value])
    .filter(
      ([k]) =>
        !["latent", "infectious", "chance", "severe", "fatal"].includes(k),
    )
    .map(([k, value]) => {
      if (k === "waning")
        return (
          "<label>" +
          names[k] +
          '<input id="p-waning" type="checkbox" checked></label>'
        );
      const prob = ![
          "latent",
          "incubation",
          "infectious",
          "immuneMinutes",
          "beds",
          "turnaround",
          "delay",
        ].includes(k),
        min = prob || ["beds", "delay"].includes(k) ? 0 : 1,
        max = prob ? 1 : 1e7;
      return (
        "<label>" +
        (k === "symptoms" ? "Asymptomatic share" : names[k]) +
        "<small>" +
        (prob ? "Probability" : k === "beds" ? "Beds" : "Model minutes") +
        " · " +
        min +
        "–" +
        format(max) +
        '</small><input id="p-' +
        k +
        '" type="number" required step="' +
        (prob ? "any" : 1) +
        '" min="' +
        min +
        '" max="' +
        max +
        '" value="' +
        (k === "symptoms" ? +(1 - value).toFixed(8) : value) +
        '"></label>'
      );
    })
    .join("");
}
function fields(prefix, name, v) {
  const id = prefix + "-" + name + "-";
  function slider(key, label) {
    return (
      '<label class="rate">' +
      label +
      "<output>" +
      Number(v[key]) +
      '%</output><input id="' +
      id +
      key +
      '" min="0" max="100" type="range" value="' +
      Number(v[key]) +
      '"></label>'
    );
  }
  return (
    '<div class="policy"><div class="row"><label><input id="' +
    id +
    'on" type="checkbox" ' +
    (v.on ? "checked" : "") +
    "> " +
    titles[name] +
    '</label><label>Day <input id="' +
    id +
    'day" type="number" min="1" max="3650" value="' +
    Number(v.day) +
    '"></label></div>' +
    slider(
      "rate",
      name === "border"
        ? "Reduce entries"
        : name === "mobility"
          ? "Filter discretionary choices"
          : "Population coverage",
    ) +
    (name === "vaccine"
      ? slider("effect", "Protection against infection")
      : "") +
    "</div>"
  );
}
function read(prefix, policy) {
  for (const name of controls) {
    const id = prefix + "-" + name + "-";
    if (!$(id + "on")) continue;
    const p = policy[name];
    p.on = $(id + "on").checked;
    p.day = num(id + "day");
    p.rate = num(id + "rate");
    if (name === "vaccine") p.effect = num(id + "effect");
  }
  return policy;
}
function spec() {
  if (!$("duration7").reportValidity()) throw Error("Enter 1–365 whole days.");
  if (
    !$("extra").checkValidity() ||
    !$("basic").checkValidity() ||
    !$("parameters6").checkValidity()
  )
    throw Error("Check ranges in Settings, including advanced assumptions.");
  const disease = {};
  for (const key in names)
    if ($("p-" + key))
      disease[key] =
        key === "waning"
          ? $("p-waning").checked
          : key === "symptoms"
            ? Number((1 - num("p-symptoms")).toPrecision(15))
            : num("p-" + key);
  Object.assign(disease, {
    r0: num("r0"),
    latent: Math.round(num("latent7") * 1440),
    infectious: Math.round(num("infectious7") * 1440),
    severeShare: num("severe7") / 100,
    ifr: num("ifr7") / 100,
  });
  const settings = {
    hours: $("duration7").disabled ? null : num("duration7") * 24,
    stayDays: num("stayDays6"),
    disease,
    external: $("external6").value,
  };
  for (const k of ["population", "flights", "seats", "seed", "initial"])
    settings[k] = num(k + "6");
  if (settings.initial > settings.population)
    throw Error("Initial exposures exceed the population.");
  return settings;
}
export function resetOpen(w) {
  const p = w.air?.policy ?? defaults;
  $("policies6").innerHTML = controls
    .map((k) => fields("live", k, p[k]))
    .join("");
  $("apply6").disabled = !w.air;
  $("message6").textContent = "";
}
const metrics = {
  ever: "Ever infected",
  dead: "Deaths",
  peak: "Peak E + I",
  activeHours: "Hours with E or I",
  nearMinutes: "Near pair-min",
  partners: "Partners / person",
  metresPerPerson: "Metres / person",
  workMinutes: "Work min",
  socialMinutes: "Social min",
  airUsers: "Air travellers",
  arrivals: "Entries",
  departures: "Exits",
};
function comparison(result) {
  const multi = result.meta.repeats > 1;
  const heads = Object.keys(labels);
  const table = Object.entries(metrics)
    .map(
      ([key, label]) =>
        "<tr><th>" +
        label +
        "</th>" +
        heads
          .map((k) => {
            const { min, median, max } = result.distribution[k][key];
            return (
              "<td>" +
              format(median) +
              (multi
                ? "<small>" + format(min) + "–" + format(max) + "</small>"
                : "") +
              "</td>"
            );
          })
          .join("") +
        "</tr>",
    )
    .join("");
  const { seed, population, hours } = result.meta.spec;
  $("comparison6").innerHTML =
    "<h3>Completed · " +
    population +
    " people · " +
    hours / 24 +
    " days · seed " +
    seed +
    '</h3><p class="note">' +
    (multi ? "Median with min–max" : "Single paired run") +
    ' · Per-person denominator includes everyone present at least once. Scroll for all arms.</p><div class="table6"><table><thead><tr><th>Outcome</th>' +
    heads.map((k) => "<th>" + k + "<br>" + labels[k] + "</th>").join("") +
    "</tr></thead><tbody>" +
    table +
    "</tbody></table></div>";
  $("comparisonFiles").hidden = false;
}
export function setupOpen(world, launch, download, refresh) {
  resetOpen(world());
  parameters();
  $("preset6").onchange = parameters;
  $("rSlider").oninput = () => ($("r0").value = $("rSlider").value);
  $("r0").oninput = () => ($("rSlider").value = $("r0").value);
  $("extra").onsubmit = (e) => e.preventDefault();
  $("basic").onsubmit = $("parameters6").onsubmit = (e) => e.preventDefault();
  for (const id of ["policies6", "arms6"])
    $(id).oninput = (e) => {
      if (e.target.type === "range")
        e.target.previousElementSibling.value = e.target.value + "%";
    };
  function apply(live) {
    $("error7").textContent = "";
    try {
      const policies = read("live", structuredClone(defaults));
      if (live) {
        configurePolicies(world(), policies, "live");
        $("message6").textContent = "Applied at " + stamp(world().minute);
        refresh();
      } else launch(experiment({ ...spec(), policies }));
    } catch (e) {
      $("error7").textContent = e.message;
    }
  }
  $("launch6").onclick = () => apply(false);
  $("apply6").onclick = () => apply(true);
  $("data6").replaceChildren(
    ...["experiment", ...datasets.slice(0, -1)].map(
      (k) => new Option(k[0].toUpperCase() + k.slice(1), k),
    ),
  );
  $("links6").innerHTML = [
    "AIR_TRANSPORT",
    "POPULATION_DYNAMICS",
    "DISEASE_MODEL",
    "INTERVENTION_MODEL",
    "EXPERIMENT_FRAMEWORK",
    "DATA_SCHEMA",
    "VALIDATION",
    "PERFORMANCE",
  ]
    .map(
      (name) =>
        '<a href="https://github.com/mosuzuki/artificial-society/blob/main/' +
        name +
        '.md" target="_blank" rel="noopener">' +
        name.toLowerCase().replaceAll("_", " ") +
        " ↗</a>",
    )
    .join("");
  const arms = design();
  $("arms6").innerHTML =
    "<h3>A · Control · no policies</h3>" +
    Object.keys(labels)
      .slice(1)
      .map(
        (k) =>
          "<details><summary>" +
          k +
          " · " +
          labels[k] +
          "</summary>" +
          controls
            .filter((n) => arms[k][n].on)
            .map((n) => fields(k, n, arms[k][n]))
            .join("") +
          "</details>",
      )
      .join("");
  let worker, result;
  function finish(msg) {
    worker?.terminate();
    worker = null;
    $("compare6").disabled = false;
    $("stop6").disabled = true;
    $("compareStatus").textContent = msg;
  }
  $("stop6").onclick = () => finish("Cancelled.");
  $("compare6").onclick = () => {
    try {
      const repeats = num("repeats6"),
        settings = spec();
      if (!$("repeats6").reportValidity()) return;
      for (const k in arms) read(k, arms[k]);
      $("comparisonFiles").hidden = true;
      $("comparison6").replaceChildren();
      $("compare6").disabled = true;
      $("stop6").disabled = false;
      $("compareStatus").textContent = "Running 0 / " + 5 * repeats;
      worker = new Worker(new URL("./scenario-worker.js", import.meta.url), {
        type: "module",
      });
      let done = 0;
      worker.onmessage = ({ data }) => {
        if (data.day) {
          $("compareStatus").textContent =
            done +
            " complete · " +
            (5 * repeats - done) +
            " remaining · day " +
            data.day +
            " / " +
            settings.hours / 24;
          return;
        }
        if (data.n) done = data.n;
        if (data.error) return finish(data.error);
        if (data.result) {
          result = data.result;
          comparison(result);
          finish(result.rows.length + " runs complete.");
        } else
          $("compareStatus").textContent =
            "Running " +
            data.n +
            " / " +
            5 * repeats +
            " · " +
            (5 * repeats - data.n) +
            " remaining";
      };
      worker.onerror = (e) => finish(e.message || "Worker failed.");
      worker.postMessage({ spec: settings, arms, repeats });
    } catch (e) {
      finish(e.message);
    }
  };
  for (const ext of ["CSV", "JSON"])
    for (const name of ["save", "comp"])
      $(name + ext).onclick = () => {
        try {
          const data =
            name === "comp" ? result : exportOpen(world(), $("data6").value);
          download(
            ext === "JSON"
              ? data
              : new Blob([tableCSV(data)], { type: "text/csv;charset=utf-8" }),
            (data.table ?? "comparison") +
              "-" +
              (data.meta.seed ?? data.meta.spec.seed) +
              "." +
              ext.toLowerCase(),
          );
        } catch (e) {
          $(name === "save" ? "dataNotice" : "compareStatus").textContent =
            e.message;
        }
      };
}
export function openPanel(tab, w) {
  const s = w.air;
  if (tab === "scenarios") {
    $("spec6").textContent =
      num("population6") +
      " people · " +
      ($("duration7").disabled
        ? "Choose finite days"
        : num("duration7") + " days") +
      " · " +
      num("flights6") +
      " flights/day · first seed " +
      num("seed6");
  }
  if (tab === "health") {
    $("status6").innerHTML = !s
      ? "Closed island. Start a new run."
      : "<h3>Current island · " +
        stamp(w.minute) +
        "</h3>" +
        controls
          .map((k) => {
            const v = s.policy[k],
              start = s.log[s.active[k] - 1];
            return pair(
              titles[k],
              !v.on || !v.rate
                ? "Off"
                : v.rate +
                    "%" +
                    (k === "vaccine" ? " × " + v.effect + "%" : "") +
                    " · " +
                    (start
                      ? (k === "vaccine" ? "Done " : "Since ") +
                        stamp(start.minute) +
                        " · " +
                        start.affected +
                        " affected"
                      : "Scheduled D" + v.day),
            );
          })
          .join("");
  }
  if (tab === "island") {
    $("zoom6").hidden = !s;
    if (!s) {
      $("port6").innerHTML = "<h2>Closed island</h2>";
      return;
    }
    const f = s.flights.at(-1),
      p = s.aircraft,
      x = population(w);
    $("port6").innerHTML =
      '<h2>Open island</h2><div class="board6"><div class="row"><strong>' +
      format(x.present) +
      "</strong> on island</div>" +
      pair(
        "Registered · away · visiting",
        [x.registered, x.absent, x.visitorsOnIsland].join(" · "),
      ) +
      "</div><h3>Airport · " +
      s.config.flights +
      " flights / day</h3>" +
      pair(
        (f ? "AS " + String(f.id).padStart(3, "0") : "Aircraft") +
          " · " +
          p.status,
        p.passengers.length + " / " + p.capacity + " aboard",
      ) +
      (f && f.status !== "complete"
        ? pair("Arrive / depart", stamp(f.arrival) + " / " + stamp(f.departure))
        : pair("Next approach", stamp(s.next))) +
      pair(
        "Planned · entered · denied",
        [s.planned, s.arrivals, s.denied].join(" · "),
      ) +
      pair("Departures", s.departures);
  }
  if (tab === "methods") {
    $("saveCSV").disabled = $("saveJSON").disabled = !s;
    if (!s) {
      $("social6").textContent = "Closed island. Use Lab for export.";
      return;
    }
    const x = outcomes(w);
    $("social6").innerHTML =
      "<h3>Activity since start · " +
      stamp(w.minute) +
      "</h3>" +
      Object.entries({
        people: "People present at least once",
        outings: "People out of home",
        busUsers: "Bus users",
        facilityUsers: "Facility users",
        ...metrics,
        balance: "Population residual",
      })
        .map(([key, label]) => pair(label, format(x[key])))
        .join("") +
      '<p class="note">Distinct users over the run. Social time counts shared-room minutes within 15 minutes of an interaction. Work and social times are person-minutes.</p>';
  }
}
