import { days } from "./model/population.js";
import { $, esc, pair } from "./panels.js";
import { snapshot } from "./statistics.js";
import { introduce, profile } from "./model/disease.js";
import { daily, summary } from "./model/surveillance.js";
import { tables, healthTable, repetitionCSV } from "./health-research.js";
import { tableCSV } from "./data.js";
import { colors } from "./health-colors.js";
export const names = {
  latent: "Time to infectiousness",
  incubation: "Time to symptoms",
  infectious: "Infectious duration",
  immuneMinutes: "Immune duration",
  waning: "Immunity wanes",
  chance: "Chance per near minute",
  symptoms: "Symptoms",
  moderate: "Moderate given mild",
  severe: "Severe given moderate",
  critical: "Critical given severe",
  fatal: "Death given critical",
  beds: "Beds across clinics",
  testing: "Testing at visit",
  detection: "Positive given test",
  turnaround: "Result delay",
  report: "Report given diagnosis",
  deathReport: "Report given death",
  delay: "Reporting delay",
};
const palette = Object.fromEntries(
  Object.entries(colors).map(([k, v]) => [k, "#" + v.toString(16)]),
);
const legend = (items) =>
  '<div class="series">' +
  items
    .map(
      ([name, c]) =>
        '<span><i style="background:' + c + '"></i>' + esc(name) + "</span>",
    )
    .join("") +
  "</div>";
const key = [
  ["Susceptible", palette.S],
  ["Exposed", palette.E],
  ["Infectious", palette.I],
  ["Hospital", palette.H],
  ["Recovered", palette.R],
  ["Dead", palette.D],
];
const fmt = (n) =>
  n == null ? "—" : Number(n.toFixed(2)).toLocaleString("en-US");
function chart(title, rows, items, marks = []) {
  const timed = rows[0].minute != null;
  const stamp = (r) =>
    r.elapsed != null
      ? fmt(r.elapsed) + " d"
      : timed
        ? "D" +
          (1 + Math.floor(r.minute / 1440)) +
          " " +
          String(Math.floor((r.minute % 1440) / 60)).padStart(2, "0") +
          ":" +
          String(Math.floor(r.minute % 60)).padStart(2, "0")
        : "D" + r.day;
  let max = 1;
  for (const r of rows) for (const [k] of items) max = Math.max(max, r[k] ?? 0);
  const elapsed = rows[0].elapsed != null;
  const origin = elapsed ? rows[0].axisStart : rows[0].minute;
  const end = elapsed ? rows[0].axisEnd : rows.at(-1).minute;
  const px = (t) => 34 + (270 * (t - origin)) / Math.max(0.5, end - origin);
  const x = (i) =>
      timed
        ? px(rows[i].minute)
        : rows.length === 1
          ? 180
          : 34 + (270 * i) / (rows.length - 1),
    y = (v) => 97 - (83 * v) / max;
  const label = (x, y, s, anchor = "end") =>
    '<text fill="#abc3ce" font-size="10" text-anchor="' +
    anchor +
    '" x="' +
    x +
    '" y="' +
    y +
    '">' +
    esc(s) +
    "</text>";
  let svg =
    '<path d="M34 14H304 M34 55H304 M34 97H304" stroke="#2a4655"/>' +
    label(29, 17, fmt(max)) +
    label(29, 99, 0);
  if (elapsed) {
    const divisions = end === origin ? 0 : end - origin < 1440 ? 1 : 4;
    for (let i = 0; i <= divisions; i++) {
      const t = origin + ((end - origin) * i) / (divisions || 1);
      svg += label(
        px(t),
        113,
        fmt((t - 360) / 1440) + " d",
        i === divisions ? "end" : "start",
      );
    }
  } else
    for (const i of new Set([0, rows.length - 1]))
      svg += label(x(i), 113, stamp(rows[i]), "middle");
  const start = timed ? origin : (rows[0].day - 1) * 1440;
  const last = timed ? end : rows.at(-1).day * 1440;
  for (const e of marks) {
    if (e.minute < start || e.minute > last) continue;
    const pos = timed
      ? px(e.minute)
      : x(Math.floor(e.minute / 1440) + 1 - rows[0].day);
    svg +=
      '<path d="M' +
      pos +
      ' 10V97" stroke="#e1e9ee" stroke-dasharray="3 3"><title>' +
      esc(
        e.name +
          " " +
          e.type +
          " D" +
          (1 + Math.floor(e.minute / 1440)) +
          " " +
          String(Math.floor((e.minute % 1440) / 60)).padStart(2, "0") +
          ":" +
          String(Math.floor(e.minute % 60)).padStart(2, "0"),
      ) +
      "</title></path>";
  }
  for (const [k, , color] of items) {
    let points = rows
      .map((r, i) => (r[k] == null ? null : [x(i), y(r[k]), r]))
      .filter(Boolean);
    // Reduce SVG work only. Retain endpoints and extrema in chronological
    // order per horizontal pixel. Source series and exports stay untouched.
    if (points.length > 1080) {
      const shown = [];
      for (let i = 0; i < points.length;) {
        let j = i + 1,
          lo = i,
          hi = i;
        while (
          j < points.length &&
          Math.floor(points[j][0]) === Math.floor(points[i][0])
        ) {
          if (points[j][1] < points[lo][1]) lo = j;
          if (points[j][1] > points[hi][1]) hi = j;
          j++;
        }
        for (const n of new Set([i, Math.min(lo, hi), Math.max(lo, hi), j - 1]))
          shown.push(points[n]);
        i = j;
      }
      points = shown;
    }
    svg +=
      '<polyline fill="none" stroke-width="2" stroke="' +
      color +
      '" points="' +
      points.map(([x, y]) => x + "," + y).join(" ") +
      '"/>';
    if (points.length <= 90)
      for (const [x, y, r] of points)
        svg +=
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="2.6" fill="' +
          color +
          '"><title>' +
          esc(stamp(r)) +
          " · " +
          esc(k) +
          " " +
          fmt(r[k]) +
          "</title></circle>";
  }
  return (
    '<figure class="chart"><figcaption>' +
    esc(title) +
    '</figcaption><svg viewBox="0 0 326 121" role="img" aria-label="' +
    esc(title) +
    '">' +
    svg +
    "</svg>" +
    legend(
      items.map(([k, label, c]) => [label + " " + fmt(rows.at(-1)[k]), c]),
    ) +
    "</figure>"
  );
}
const incidence = [
  ["newInfections", "New infections", "#ffad6c"],
  ["onsets", "Onsets", "#ffcfe9"],
  ["reports", "Reported", "#5bdecf"],
];
const stocks = ["S", "E", "I", "R"].map((k) => [k, k, palette[k]]);
const cards = (items) =>
  '<div class="healthmetrics">' +
  items
    .map(
      ([k, v]) =>
        "<div><small>" + esc(k) + "</small><b>" + fmt(v) + "</b></div>",
    )
    .join("") +
  "</div>";
function save(download, data, csv, name) {
  download(
    csv ? new Blob([tableCSV(data)], { type: "text/csv" }) : data,
    name + (csv ? ".csv" : ".json"),
  );
}
let worker;
function stop() {
  worker?.terminate();
  worker = null;
  $("replicate").disabled = false;
  $("cancelHealth").disabled = true;
}
function clearRuns() {
  stop();
  $("repNotice").textContent = "";
  $("repOutput").innerHTML = "";
  $("repFiles").hidden = true;
  $("repCSV").onclick = $("repJSON").onclick = null;
}
function setColors(on) {
  $("colors").classList.toggle("on", on);
  $("colors").setAttribute("aria-pressed", on);
  $("healthKey").hidden = !on;
}
function fields(w) {
  $("profile").innerHTML = Object.entries(w.epidemic?.profile ?? profile)
    .map(([k, v]) => {
      const boolean = k === "waning",
        integer = Number.isInteger(profile[k]);
      const attr = boolean
        ? 'type="checkbox" ' + (v ? "checked" : "")
        : 'required type="number" min="' +
          (integer && !["delay", "beds"].includes(k) ? 1 : 0) +
          '" step="' +
          (integer ? "1" : "any") +
          '" max="' +
          (integer ? 10000000 : 1) +
          '" value="' +
          esc(v) +
          '"';
      return (
        "<label>" +
        esc(names[k]) +
        '<input id="d-' +
        esc(k) +
        '" ' +
        attr +
        (w.epidemic ? " disabled" : "") +
        "></label>"
      );
    })
    .join("");
}
function config() {
  return Object.fromEntries(
    Object.keys(profile).map((k) => [
      k,
      k === "waning" ? $("d-" + k).checked : +$("d-" + k).value,
    ]),
  );
}
export function resetHealth(w) {
  clearRuns();
  fields(w);
  setColors(!!w.epidemic);
  $("healthNotice").textContent = "";
  $("imports").value = Math.min(10, w.agents.length);
}
export function setupHealth(current, download, refresh) {
  $("healthKey").innerHTML = legend(key);
  for (const k of tables) $("healthTable").add(new Option(k, k));
  resetHealth(current());
  $("colors").onclick = () => {
    setColors(!$("colors").classList.contains("on"));
    refresh();
  };
  $("healthFast").onclick = () => {
    const fast = $("fast").classList.contains("on");
    if (!fast && $("pause").textContent === "Resume") $("pause").click();
    $("fast").click();
  };
  $("profile").onsubmit = $("repetitions").onsubmit = (e) => e.preventDefault();
  $("entry").onsubmit = (e) => {
    e.preventDefault();
    const w = current();
    if (!$("profile").checkValidity()) {
      $("profileBox").open = true;
      $("profile").reportValidity();
      return;
    }
    try {
      const ids = introduce(w, +$("imports").value, w.epidemic ? {} : config());
      setColors(true);
      fields(w);
      $("profileBox").open = false;
      $("healthNotice").textContent =
        "Introduced at tick " +
        w.tick +
        " · " +
        ids.length +
        " exposed · first resident " +
        (ids[0] + 1);
      refresh();
    } catch (e) {
      $("healthNotice").textContent = e.message;
    }
  };
  for (const ext of ["CSV", "JSON"])
    $("health" + ext).onclick = () => {
      const w = current(),
        t = $("healthTable").value;
      save(
        download,
        healthTable(w, t),
        ext === "CSV",
        "health-" + t + "-" + w.tick,
      );
    };
  $("cancelHealth").onclick = () => {
    stop();
    $("repNotice").textContent = "Cancelled";
  };
  $("replicate").onclick = () => {
    const w = current();
    if (
      !$("repetitions").reportValidity() ||
      (!w.epidemic && !$("entry").reportValidity())
    )
      return;
    if (!$("profile").checkValidity()) {
      $("profileBox").open = true;
      $("profile").reportValidity();
      return;
    }
    clearRuns();
    const runs = +$("nRuns").value,
      steps = 2880 * +$("hours").value;
    const message = (s) => ($("repNotice").textContent = s);
    try {
      const tick = w.tick;
      message("Preparing tick " + tick + " …");
      worker = new Worker(new URL("./health-worker.js", import.meta.url), {
        type: "module",
      });
      $("replicate").disabled = true;
      $("cancelHealth").disabled = false;
      worker.onerror = (e) => {
        stop();
        message(e.message || "Worker unavailable");
      };
      let done = 0;
      worker.onmessage = ({ data }) => {
        if (data.day)
          return message(
            done +
              " complete · " +
              (runs - done) +
              " remaining · day " +
              data.day +
              " / " +
              steps / 2880,
          );
        if (data.n) {
          done = data.n;
          message(
            "Tick " +
              tick +
              " · " +
              data.n +
              " / " +
              runs +
              " complete · " +
              (runs - data.n) +
              " remaining",
          );
          return;
        }
        stop();
        if (data.error) {
          message(data.error);
          return;
        }
        const r = data.result;
        message(
          "From tick " +
            tick +
            " · " +
            runs +
            " runs × " +
            steps / 2880 +
            " days · " +
            r.completed +
            " ended",
        );
        $("repOutput").innerHTML =
          '<p class="note">Median [5th–95th percentile] at horizon. Duration in minutes uses ended runs only.</p>' +
          Object.entries(r.distributions)
            .map(([k, v]) =>
              pair(
                k,
                fmt(v.median) + " [" + fmt(v.p05) + " – " + fmt(v.p95) + "]",
              ),
            )
            .join("") +
          chart("Daily infection events · repetitions", r.daily, [
            ["p05", "P05", "#80b7ff"],
            ["median", "Median", "#5bdecf"],
            ["p95", "P95", "#ffad6c"],
          ]);
        $("repFiles").hidden = false;
        $("repCSV").onclick = () =>
          save(download, repetitionCSV(r), true, "health-runs");
        $("repJSON").onclick = () => save(download, r, false, "health-runs");
      };
      worker.postMessage({
        cp: snapshot(w),
        settings: {
          runs,
          steps,
          imports: +$("imports").value,
          settings: w.epidemic ? {} : config(),
        },
      });
    } catch (e) {
      stop();
      message(e.message);
    }
  };
}
export function healthPanel(tab, w, fast) {
  const d = w.epidemic;
  $("healthFast").textContent = fast ? "Return to 3D" : "Run headless";
  $("fastHealth").hidden = !fast || !d;
  $("healthCSV").disabled = $("healthJSON").disabled = !d;
  if (!d) {
    $("headline").textContent =
      "Ready · choose settings and press Start Simulation.";
    $("main7").replaceChildren();
    $("dashboard").dataset.tick = w.tick;
    $("dashboard").innerHTML =
      '<p class="note">No disease introduced. Choose Introduce now to select residents by seed. Use Run headless for faster simulation. The island keeps running after the last recovery.</p>';
    return;
  }
  if (!fast && tab !== "health") return;
  const rows = daily(w),
    x = summary(w),
    last = rows.at(-1),
    p = d.profile;
  const timeline = d.timeline.slice(-48).filter((r) => r.minute < w.minute);
  timeline.push({ ...x, minute: w.minute });
  const marks =
    w.air?.log.filter((e) => ["start", "stop"].includes(e.type)) ?? [];
  const plot = (title, values, items) => chart(title, values, items, marks);
  const sum = (k) => rows.reduce((v, r) => v + (r[k] ?? 0), 0);
  $("headline").innerHTML =
    cards([
      ["On island", x.alive],
      ["New today", last.newInfections],
      ["Infected now", x.current],
      ["Ever infected", x.ever],
      ["In hospital", x.inpatients],
      ["Admissions total", sum("admissions")],
      ["Deaths", x.dead],
      ["Immune %", x.immuneShare == null ? null : 100 * x.immuneShare],
      ["Vaccinated %", x.coverage == null ? null : 100 * x.coverage],
    ]) +
    '<p class="note">' +
    (d.target ? "Nominal R₀ " + fmt(d.target.r0) : "Manual introduction") +
    " · " +
    fmt((w.minute - 360) / 1440) +
    " days elapsed · " +
    (w.tick === w.untilTick ? "Run complete" : "Day " + last.day) +
    "</p>";
  const movement = w.air ? days(w) : [];
  const byDay = new Map(movement.map((t) => [t.day, t]));
  const series = rows.map((r) => ({
    ...byDay.get(r.day),
    ...r,
    minute: r.through,
    elapsed: (r.through - 360) / 1440,
    present: r.alive,
    local: r.local ?? r.newInfections - r.imports,
    initialCases: r.initialCases ?? r.imports,
    external: r.external ?? 0,
    arrivals: byDay.get(r.day)?.arrivals ?? 0,
    departures: byDay.get(r.day)?.departures ?? 0,
  }));
  const points = (title, items) => {
    const axisEnd = Math.min(
      w.minute,
      +$("end8").value > 0 ? 360 + 1440 * +$("end8").value : w.minute,
    );
    const span = +$("span8").value;
    const axisStart = span ? Math.max(360, axisEnd - span * 1440) : 360;
    const source =
      title === "Epidemic dynamics"
        ? [...d.timeline, { ...x, minute: w.minute }]
        : series;
    const data = source
      .filter((r) => r.minute >= axisStart && r.minute <= axisEnd)
      .map((r) => ({
        ...r,
        elapsed: (r.minute - 360) / 1440,
        axisStart,
        axisEnd,
      }));
    if (!data.length)
      return '<p class="note">No samples in selected window.</p>';
    return chart(title + " · people", data, items, marks);
  };
  $("main7").dataset.tick = w.tick;
  $("main7").innerHTML =
    '<h3>Simulation results</h3><p class="note">Days since start · daily totals reset at midnight. First and current days may be partial. ' +
    marks
      .map((m) =>
        esc(m.name + " " + m.type + " D" + (1 + Math.floor(m.minute / 1440))),
      )
      .join(" · ") +
    "</p>" +
    points("Daily new infections", [
      ["newInfections", "Total", "#eee"],
      ["local", "Local", "#ff846b"],
      ["external", "Imported", "#67dfcb"],
      ["initialCases", "Seeded", "#c7aaff"],
    ]) +
    points("Epidemic dynamics", stocks) +
    points("Hospitalizations", [
      ["inpatients", "In hospital", "#c495ff"],
      ["admissions", "New", "#66dec9"],
    ]) +
    pair("Severe now", x.severe) +
    pair(
      "Admissions today / total",
      last.admissions + " / " + sum("admissions"),
    ) +
    pair("Discharged today", last.discharges) +
    pair("Deaths in hospital · total", sum("inpatientDeaths")) +
    points("Deaths", [
      ["deaths", "Daily", "#ff916e"],
      ["dead", "Total", "#ddd"],
    ]) +
    points("Population movement", [
      ["arrivals", "Arrivals", "#62eac5"],
      ["departures", "Departures", "#ff9f72"],
      ["present", "On island", "#7ab8ff"],
    ]);
  const top =
    cards(
      w.air
        ? [
            ["On island", x.present],
            ["New today", last.newInfections],
            ["Infected now", x.current],
            ["Ever infected", x.ever],
            ["Severe now", x.severe],
            ["Deaths", x.dead],
            ["Immune %", x.immuneShare == null ? null : x.immuneShare * 100],
            ["Vaccinated %", x.coverage == null ? null : x.coverage * 100],
            ["Reported", x.reports],
          ]
        : [
            ["Living", x.alive],
            ["Infected now", x.current],
            ["Deaths", x.dead],
            ["Ever infected", x.ever],
            ["Recovered now", x.R],
            ["Reported", x.reports],
          ],
    ) +
    '<p class="note">Day ' +
    last.day +
    " · tick " +
    w.tick +
    " · " +
    (x.current ? "Active" : x.ended ? "No active cases" : "No cases yet") +
    " · latest day partial</p>" +
    (marks.length
      ? '<p class="note">Dashed lines · ' +
        marks
          .map((e) =>
            esc(
              e.name +
                " " +
                e.type +
                " D" +
                (1 + Math.floor(e.minute / 1440)) +
                " " +
                String(Math.floor((e.minute % 1440) / 60)).padStart(2, "0") +
                ":" +
                String(Math.floor(e.minute % 60)).padStart(2, "0"),
            ),
          )
          .join(" · ") +
        "</p>"
      : "") +
    plot("Current burden · hourly and now", timeline, [
      ["E", "Exposed", palette.E],
      ["I", "Infectious", palette.I],
      ["symptomatic", "Symptoms", "#dcadff"],
    ]) +
    plot("New events per day · truth and reports", rows, incidence) +
    plot("On island by state · end of day / now", rows, stocks) +
    (w.air
      ? plot("Daily infections by origin", rows, [
          ["initialCases", "Seeded", "#b49af9"],
          ["external", "External", "#ffc05b"],
          ["local", "Local", "#5bdecf"],
        ]) +
        plot("Daily passenger flows", days(w), [
          ["arrivals", "Arrivals", "#7ac9ff"],
          ["departures", "Departures", "#fdb979"],
        ]) +
        plot(
          "Share of island population · %",
          rows.map((r) => ({
            ...r,
            immunePct: r.immuneShare == null ? null : r.immuneShare * 100,
            vaxPct: r.coverage == null ? null : r.coverage * 100,
          })),
          [
            ["immunePct", "Post-infection", "#5bdecf"],
            ["vaxPct", "Vaccinated", "#d7b4ff"],
          ],
        )
      : "");
  if (fast)
    $("fastHealth").innerHTML = $("headline").innerHTML + $("main7").innerHTML;
  if (tab !== "health") return;
  $("dashboard").dataset.tick = w.tick;
  $("dashboard").innerHTML =
    top +
    "<h3>Ground truth</h3>" +
    pair("Initial population", x.initial) +
    pair("New infections today", last.newInfections) +
    pair("Infection events · all", x.infections) +
    pair(
      w.air
        ? "Ever infected / unique entrants & residents"
        : "Cumulative incidence",
      fmt(x.attack * 100) + "%",
    ) +
    pair("Infectious now", x.I) +
    pair("Symptomatic now", x.symptomatic) +
    pair("Severe incl. critical / critical", x.severe + " / " + x.critical) +
    pair("Total recoveries", x.recoveries) +
    pair("Immune now", x.immune) +
    "<h3>Healthcare & surveillance</h3>" +
    pair("Distinct clinic visitors today", last.visitors) +
    pair("Visits / tests today", last.visits + " / " + last.tests) +
    pair("Diagnoses / reports today", last.diagnoses + " / " + last.reports) +
    pair("Occupied beds / capacity", x.inpatients + " / " + p.beds) +
    pair("Deaths / reported · all", x.dead + " / " + x.reportedDeaths) +
    plot("Hospital care", rows, [
      ["admissions", "Daily admissions", "#92bdff"],
      ["inpatients", "Occupancy", "#5bdecf"],
    ]) +
    plot("Deaths", rows, [
      ["deaths", "Daily", "#ffaf78"],
      ["dead", "Total", "#ccd7e0"],
      ["reportedDeaths", "Daily reports", "#5bdecf"],
    ]) +
    (w.air
      ? pair("Infected residents offshore", x.offshoreCases) +
        pair("Vaccinated / unvaccinated", x.vaccinated + " / " + x.unvaccinated)
      : plot(
          "Immune share of living population",
          rows.map((r) => ({
            ...r,
            percent: r.immuneShare == null ? null : r.immuneShare * 100,
          })),
          [["percent", "Percent", "#5bdecf"]],
        )) +
    "<h3>Outbreak summary</h3>" +
    pair(
      "First day / peak day",
      (x.startDay ?? "—") + " / " + (x.peakDay ?? "—"),
    ) +
    pair("Peak new infections", x.peak) +
    pair(
      "Latest wave · hours",
      x.duration == null
        ? "—"
        : fmt(x.duration / 60) + (x.ended ? "" : " so far"),
    ) +
    pair("Waves", x.waves.length) +
    '<p class="note">Introductions count toward incidence. A wave ends when no E or I remains on the island. Reports may arrive later.</p>';
}
