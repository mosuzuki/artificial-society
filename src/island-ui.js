import { $, esc, pair } from "./panels.js";
import { axes, weights, matrix, summarize, trends } from "./analysis.js";
import { contexts, events } from "./model/contact.js";
import { research, tableCSV } from "./data.js";
import { Simulation } from "./model/engine.js";
const fmt = (x) =>
  x == null ? "—" : Number(x.toFixed(3)).toLocaleString("en-US");
const cards = (obj) =>
  '<div class="datagrid">' +
  Object.entries(obj)
    .map(
      ([k, v]) =>
        "<div><small>" + esc(k) + "</small><b>" + esc(v) + "</b></div>",
    )
    .join("") +
  "</div>";
const note = (x) => '<p class="note">' + esc(x) + "</p>";
const title = (x) => "<h3>" + esc(x) + "</h3>";
const table = (header, rows) =>
  '<div class="tablewrap"><table><thead><tr>' +
  header.map((k) => "<th>" + esc(k) + "</th>").join("") +
  "</tr></thead><tbody>" +
  rows
    .map(
      (row) =>
        "<tr>" +
        row
          .map((v, i) =>
            i ? "<td>" + esc(v) + "</td>" : "<th>" + esc(v) + "</th>",
          )
          .join("") +
        "</tr>",
    )
    .join("") +
  "</tbody></table></div>";
const lookup = (obj) =>
  Object.entries(obj)
    .map(([k, v]) => pair(k, fmt(v)))
    .join("");
function bars(obj) {
  const max = Math.max(...Object.values(obj), 1);
  return Object.entries(obj)
    .map(
      ([k, v]) =>
        '<div class="pair meter"><span>' +
        esc(k) +
        '</span><div class="track"><i style="width:' +
        (100 * v) / max +
        '%"></i></div><b>' +
        fmt(v) +
        "</b></div>",
    )
    .join("");
}
function info(w) {
  const g = w.island,
    t = w.transit,
    s = w.contacts;
  return (
    "<h2>Island overview</h2>" +
    note(
      (w.air ? "Open population · " : "Closed population · ") +
        g.c.districts +
        " residential districts · " +
        g.places.length +
        " sites",
    ) +
    cards({
      "Initial residents": fmt(w.air?.initial ?? w.agents.length),
      "Land · km²": fmt(g.c.area),
      "Initial / km²": fmt(g.density),
      Households: fmt(
        g.households.filter(
          (h) => h.members.length && h.home !== g.airport?.hotel,
        ).length,
      ),
    }) +
    title("Districts") +
    table(
      ["Zone", "Initial", "On site", "Waiting"],
      g.zones.map((z) => [
        z.name,
        z.population,
        z.buildings.reduce((n, id) => n + g.places[id].occupancy, 0),
        w.agents.filter((a) => a.mode === "wait" && a.trip.origin === z.id)
          .length,
      ]),
    ) +
    title("Live activity") +
    pair(
      "On board",
      t.buses.reduce((n, b) => n + b.occupancy, 0),
    ) +
    pair("Active near pairs", s.near) +
    pair("Near events since start", fmt(s.starts)) +
    title("Site key") +
    [
      ["#eed8b4", "Housing"],
      ["#87b0c7", "Offices & administration"],
      ["#de7a56", "Shops & dining"],
      ["#f7a962", "Schools"],
      ["#619663", "Parks"],
      ["#ffbf29", "Bus routes & stops"],
    ]
      .map(
        ([c, name]) =>
          '<small><i class="swatch" style="background:' +
          c +
          '"></i>' +
          name +
          "</small>　",
      )
      .join("") +
    title("Facility utilization") +
    table(
      ["Site", "District", "Inside", "Capacity"],
      [...g.places]
        .sort((a, b) => b.occupancy - a.occupancy)
        .map((p) => [p.kind + " " + p.id, p.district, p.occupancy, p.capacity]),
    )
  );
}
function mobility(w, a) {
  const t = w.transit,
    g = w.island;
  return (
    "<h2>Mobility</h2>" +
    cards({
      Boardings: fmt(t.boardings),
      "Full bus refusals": fmt(t.denied),
      Alightings: fmt(t.alightings),
      "Facility refusals": fmt(t.rejected),
    }) +
    note(
      "Cyan shows the selected path. Orange and red roads carry pedestrians. Bus IDs and site IDs start at zero.",
    ) +
    pair("Resident " + (a.i + 1), a.mode) +
    pair("Destination", a.goal.kind + " " + a.goal.id) +
    title("Fleet") +
    table(
      ["Bus", "Line", "Aboard", "Next stop", "m/min"],
      t.buses.map((b) => [
        b.id,
        b.routeId,
        b.occupancy + "/" + b.capacity,
        g.zones[b.nextStop].name,
        fmt(b.speed),
      ]),
    ) +
    title("Stops") +
    table(
      ["Stop", "Queue", "Headway"],
      g.zones.map((z) => [
        z.name,
        w.agents.filter((a) => a.mode === "wait" && a.trip.origin === z.id)
          .length,
        z.id ? fmt(t.routes[z.id - 1].headway) : "Hub",
      ]),
    ) +
    title("Origin → destination · completed trips") +
    table(
      ["From / to", ...g.zones.map((z) => z.id)],
      g.zones.map((z) => [
        z.id + " " + z.name,
        ...g.zones.map((v) => t.od[z.id + "→" + v.id] ?? 0),
      ]),
    ) +
    title("Busiest roads") +
    table(
      ["Edge", "Metres", "Load"],
      [...g.edges]
        .sort((a, b) => b.load - a.load)
        .slice(0, 5)
        .map((e) => [e.id, fmt(e.distance), e.load]),
    ) +
    title("Recent travel") +
    trips(a) +
    note(
      "Decision traces under Agent include expected walk time, fare, waiting and learned penalties.",
    )
  );
}
function trips(a, from = 0) {
  return table(
    ["Start min", "Sites", "Mode", "Min", "Metres"],
    a.transport.history
      .filter((t) => t.end >= from)
      .reverse()
      .map((t) => [
        t.start,
        t.from + "→" + t.to,
        t.mode,
        t.duration,
        fmt(t.distance),
      ]),
  );
}
export function resident(w, a) {
  const day = Math.floor(w.minute / 1440) * 1440,
    prior = [],
    today = [],
    people = new Set();
  let minutes = 0;
  for (const e of events(w.contacts, -Infinity, Infinity, "near", a.i)) {
    if (e.type !== "near" || (e.a !== a.i && e.b !== a.i)) continue;
    const other = e.a === a.i ? e.b : e.a;
    if (e.end > day) {
      const covered =
        e.end -
        Math.max(e.start, day) -
        (e.gaps ?? []).reduce(
          (n, [u, v]) => n + Math.max(0, v - Math.max(day, u)),
          0,
        );
      if (covered > 0) {
        today.push(e);
        people.add(other);
        minutes += covered;
      }
    }
    prior.push([e.start, other + 1, e.context, e.duration]);
  }
  const loc =
    a.mode === "bus"
      ? "Bus " + a.trip.vehicle
      : a.mode === "wait"
        ? "Stop " + a.trip.origin
        : a.mode === "walk"
          ? "Street"
          : a.goal.kind + " " + a.goal.id + " · room " + a.room;
  return (
    (a.travel
      ? pair("Population status", a.travel.role + " · " + a.travel.status) +
        pair("Travel phase", a.travel.phase ?? "—") +
        pair("Flight", a.travel.flight ?? "—") +
        pair(
          "Due back / exit · minute",
          a.travel.returnAt ?? a.travel.leaveAt ?? "—",
        ) +
        pair(
          "Vaccine",
          a.vaccine
            ? "Day " + (1 + Math.floor(a.vaccine.minute / 1440))
            : "None",
        )
      : "") +
    pair("Home district", w.island.zones[a.district].name) +
    pair("Household", a.household) +
    pair("Role", a.occupation) +
    pair(
      "Current location",
      a.away ? "Off island" : a.mode === "dead" ? "Deceased" : loc,
    ) +
    pair("Mode", a.mode) +
    pair("Today · near partners", people.size) +
    pair("Today · pair-minutes", fmt(minutes)) +
    (w.contacts.through > Math.max(day, 360)
      ? note("Partial history · older events expired")
      : "") +
    title("Near contacts · most recent first") +
    table(
      ["Min", "Resident", "Context", "Duration"],
      prior.sort((a, b) => b[0] - a[0]).slice(0, 50),
    ) +
    title("Trips today · latest 96") +
    trips(a, day)
  );
}
function contacts(w, a) {
  const s = w.contacts,
    t = options("contacts"),
    sites = {},
    locations = {};
  let n = 0,
    bus = 0;
  for (const k in s.active) {
    const e = s.active[k];
    if (
      e.end !== s.sampled ||
      e.duration < s.c.minimum ||
      e.type !== t.type ||
      (t.context !== "all" && e.context !== t.context) ||
      (t.focus && e.a !== a.i && e.b !== a.i)
    )
      continue;
    n++;
    if (e.vehicle != null) bus++;
    sites[e.context] = (sites[e.context] ?? 0) + 1;
    locations[e.location] = (locations[e.location] ?? 0) + 1;
  }
  return (
    cards({ "Active pairs": fmt(n), "On buses": fmt(bus) }) +
    note(
      "Sampled at minute " +
        s.sampled +
        " · near ≤ " +
        s.c.radius +
        " m · minimum " +
        s.c.minimum +
        " min · interval " +
        s.c.every * 0.5 +
        " min",
    ) +
    title("Current contexts") +
    lookup(sites) +
    title("Location · current pairs") +
    table(
      ["Site or space", "Pairs"],
      Object.entries(locations).sort((a, b) => b[1] - a[1]),
    ) +
    title("Cumulative · all contexts") +
    pair("Near pair-minutes", fmt(s.minutes)) +
    pair("Shared pair-minutes", fmt(s.sharedMinutes)) +
    pair("Physical handoffs", s.physical) +
    pair("Expired records", s.dropped) +
    note(
      "Shared space and near time overlap. The two totals must not be added.",
    )
  );
}
function windowConfig(w) {
  const key = $("window").value;
  const from =
    key === "all"
      ? 360
      : Math.max(
          360,
          key === "today"
            ? Math.floor(w.minute / 1440) * 1440
            : w.minute - Number(key),
        );
  return {
    from,
    to: w.minute,
    type: $("eventClass").value,
    context: $("category").value,
    axis: $("axis").value,
    weight: $("weight").value,
  };
}
function heatmap(m, k) {
  const keys = Object.keys(m.cells).sort((x, y) =>
      x.localeCompare(y, "en", { numeric: true }),
    ),
    ls = keys.slice(0, 16);
  const max = Math.max(
    1,
    ...ls.flatMap((i) => ls.map((j) => m.cells[i][j]?.[k] ?? 0)),
  );
  return (
    (ls.length < keys.length
      ? note("First 16 groups shown. Export for all groups.")
      : "") +
    '<div class="tablewrap"><table><tr><th>' +
    esc(m.axis) +
    "</th>" +
    ls.map((i) => "<th>" + esc(i) + "</th>").join("") +
    "</tr>" +
    ls
      .map(
        (i) =>
          "<tr><th>" +
          esc(i) +
          "</th>" +
          ls
            .map((j) => {
              const c = m.cells[i][j],
                v = c ? c[k] : 0;
              return (
                '<td style="background:rgba(23,167,148,' +
                ((v ?? 0) / max) * 0.85 +
                ')">' +
                fmt(v) +
                "</td>"
              );
            })
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table></div>"
  );
}
let task;
export function clearAnalysis() {
  task?.terminate();
  $("analysis").textContent = "";
  $("centrality").textContent = "";
  $("fileStatus").textContent = "";
}
function calculate(w, id) {
  clearAnalysis();
  const o = windowConfig(w),
    r = summarize(w, o),
    m = matrix(w, o.axis, o),
    p = r.population,
    d = trends(w);
  $("analysis").innerHTML =
    title("Tick " + w.tick + " · min " + o.from + "–" + o.to) +
    note(
      o.type +
        " · " +
        o.context +
        " · " +
        o.axis +
        " · " +
        $("stat").selectedOptions[0].textContent,
    ) +
    (r.partial
      ? note(
          "Partial interval. Records through minute " +
            r.retainedAfter +
            " have expired.",
        )
      : "") +
    cards({
      "Events started": fmt(p.count),
      "Pair-minutes": fmt(p.minutes),
      "Mean partners": fmt(p.meanPartners),
      "Unique pairs": fmt(r.edges.length),
    }) +
    title("Contact matrix") +
    heatmap(m, $("stat").value) +
    note(
      "Denominator · " +
        m.denominator +
        " · reciprocal totals " +
        (m.reciprocal ? "verified" : "failed"),
    ) +
    '<div id="centralInfo"></div>' +
    title("Context · % of starts") +
    bars(
      Object.fromEntries(
        Object.entries(p.contexts).map(([k, v]) => [k, (100 * v) / p.count]),
      ),
    ) +
    title("Hourly starts") +
    bars(p.hours) +
    title("Degree · number of people") +
    table(["Partners", "People"], Object.entries(p.degreeDistribution)) +
    title("Duration distribution") +
    table(["Minutes", "Events"], Object.entries(p.durationDistribution)) +
    title("Frequency distribution") +
    table(["Events", "Residents"], Object.entries(p.frequencyDistribution)) +
    title("Endpoints by district, age, role & mode") +
    lookup(p.districts) +
    lookup(p.ages) +
    lookup(p.occupations) +
    lookup(p.modes) +
    title("Daily · all proximity") +
    table(
      ["Day", "Starts", "Pair-min"],
      Object.entries(d.daily).map(([i, v]) => [+i + 1, v.count, v.minutes]),
    ) +
    title("Weekly · all proximity") +
    table(
      ["Week", "Starts", "Pair-min"],
      Object.entries(d.weekly).map(([i, v]) => [+i + 1, v.count, v.minutes]),
    );
  $("centralInfo").textContent = "Computing graph metrics…";
  task = new Worker(new URL("./analytic-worker.js", import.meta.url), {
    type: "module",
  });
  task.onmessage = ({ data: n }) => {
    $("centralInfo").innerHTML =
      title("Network · " + o.weight) +
      lookup({
        density: n.density,
        clustering: n.clustering,
        components: n.components,
        communities: n.communities,
        assortativity: n.assortativity,
      }) +
      title("Resident " + (id + 1)) +
      pair("Partners", r.people[id].unique) +
      pair("Weighted degree", fmt(n.weightedDegree[id])) +
      pair("Betweenness", fmt(n.betweenness[id])) +
      pair("New partners", r.people[id].newPartners) +
      pair("Repeat fraction", fmt(r.people[id].repeatFraction));
    task.terminate();
  };
  task.onerror = () => {
    $("centralInfo").textContent = "Unable to calculate graph metrics.";
  };
  task.postMessage({ n: w.agents.length, edges: r.edges, weight: o.weight });
}
export function options(tab) {
  return {
    cut: $("cut").classList.contains("on"),
    contact: tab === "contacts",
    mobility: tab === "mobility",
    type: $("layer").value,
    focus: $("focus").checked,
    heat: $("heat").checked,
    context: $("placeFilter").value,
  };
}
const fields = {
  population: ["Population", 1000, 1, 3000],
  area: ["Land km²", 3.6, 2, 16, 0.01],
  density: ["People / km²", "", 0.01, 1500, 0.01],
  districts: ["Districts", 3, 2, 4],
  facilities: ["Sites", 100, 28, 160],
  spacing: ["Distance scale", 1, 0.87, 1.08, 0.01],
  first: ["First bus · min", 360, 0, 1400],
  last: ["Last bus · min", 1320, 1, 1439],
  headway: ["Base headway · min", 12, 3, 120, 0.5],
  vehicles: ["Buses per line", 2, 0, 6],
  capacity: ["Seats", 24, 1, 60],
  lines: ["Enabled lines", 4, 0, 4],
  rain: ["Rain index", 0, 0, 1, 0.1],
  fare: ["Bus fare", 1, 0, 20, 0.1],
  workStart: ["Work start · min", 480, 300, 900],
  schoolStart: ["School start · min", 480, 300, 900],
  close: ["Retail close · min", 1260, 600, 1440],
};
const measure = {
  radius: ["Near radius · m", 2, 0.1, 50, 0.1],
  minimum: ["Min duration · min", 0.5, 0, 60, 0.5],
  gap: ["Allowed gap · min", 0, 0, 30, 0.5],
  every: ["Sample every N ticks", 2, 1, 60],
};
function inputs(form, prefix, items, optional = false) {
  for (const [key, [label, value, min, max, step = 1]] of Object.entries(
    items,
  )) {
    if (optional && key === "density") continue;
    $(form).insertAdjacentHTML(
      "beforeend",
      "<label>" +
        label +
        '<input type="number" id="' +
        prefix +
        key +
        '" value="' +
        (optional ? "" : value) +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="' +
        step +
        '" ' +
        (optional || key === "density" ? 'placeholder="Keep"' : "required") +
        "></label>",
    );
  }
  $(form).onsubmit = (e) => e.preventDefault();
}
export function setup(current, load, download, selected) {
  inputs("geography", "geo-", fields);
  inputs("measure", "def-", measure);
  inputs("design", "", fields, true);
  $("geography").insertAdjacentHTML(
    "afterbegin",
    '<label>Island seed<input id="islandSeed" type="number" min="0" max="4294967295" required value="42"></label>',
  );
  for (const [key, list] of Object.entries({
    category: ["all", ...contexts],
    placeFilter: ["all", ...contexts],
    weight: weights,
    axis: axes,
    table: [
      "events",
      "trips",
      "od",
      "rides",
      "occupancy",
      "trajectories",
      "network",
      "centrality",
      "matrix",
      "daily",
      "population",
      "metadata",
    ],
  })) {
    for (const item of list) $(key).add(new Option(item, item));
  }
  $("create").onclick = () => {
    try {
      if (!$("geography").reportValidity() || !$("measure").reportValidity())
        return;
      const read = (prefix, obj) =>
        Object.fromEntries(
          Object.keys(obj)
            .filter((k) => $(prefix + k).value !== "")
            .map((k) => [k, +$(prefix + k).value]),
        );
      const { population, ...island } = read("geo-", fields);
      const config = {
        measure: {
          ...read("def-", measure),
          bands: $("bands").value.split(",").map(Number),
        },
      };
      load(
        new Simulation({
          seed: +$("islandSeed").value,
          population,
          island,
          config,
        }),
      );
      $("newStatus").textContent = "New island · paused at tick 0";
    } catch (e) {
      $("newStatus").textContent = e.message;
    }
  };
  $("calculate").onclick = () => calculate(current(), selected());
  for (const ext of ["CSV", "JSON"])
    $("table" + ext).onclick = () => {
      try {
        const w = current(),
          key = $("table").value,
          data = research(w, key, windowConfig(w));
        download(
          ext === "CSV"
            ? new Blob([tableCSV(data)], { type: "text/csv" })
            : data,
          key + "-" + w.tick + "." + ext.toLowerCase(),
        );
        $("fileStatus").textContent =
          data.rows.length + " rows · tick " + w.tick;
      } catch (e) {
        $("fileStatus").textContent = e.message;
      }
    };
}
export function islandPanel(tab, w, a) {
  if (tab === "island") $("islandLive").innerHTML = info(w);
  if (tab === "contacts") $("contactLive").innerHTML = contacts(w, a);
  if (tab === "mobility") $("transportLive").innerHTML = mobility(w, a);
}
