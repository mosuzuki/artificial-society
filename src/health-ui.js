import { $, esc, pair } from "./panels.js";
import { snapshot } from "./statistics.js";
import { introduce, profile } from "./model/disease.js";
import { daily, summary } from "./model/surveillance.js";
import { tables, healthTable, repetitionCSV } from "./health-research.js";
import { tableCSV } from "./data.js";
import { colors } from "./health-colors.js";
const names = {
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
  ["Recovered", palette.R],
  ["Dead · records", palette.D],
];
const fmt = (n) =>
  n == null ? "—" : Number(n.toFixed(2)).toLocaleString("en-US");
function chart(title, rows, items) {
  const timed = rows[0].minute != null;
  const stamp = (r) =>
    timed
      ? "D" +
        (1 + Math.floor(r.minute / 1440)) +
        " " +
        String(Math.floor((r.minute % 1440) / 60)).padStart(2, "0") +
        ":" +
        String(Math.floor(r.minute % 60)).padStart(2, "0")
      : "D" + r.day;
  const max = Math.max(
    1,
    ...rows.flatMap((r) => items.map(([k]) => r[k] ?? 0)),
  );
  const x = (i) =>
      rows.length === 1
        ? 180
        : timed
          ? 34 +
            (270 * (rows[i].minute - rows[0].minute)) /
              (rows.at(-1).minute - rows[0].minute)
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
  for (const i of new Set([0, rows.length - 1]))
    svg += label(x(i), 113, stamp(rows[i]), "middle");
  for (const [k, , color] of items) {
    const points = rows
      .map((r, i) => (r[k] == null ? null : [x(i), y(r[k]), r]))
      .filter(Boolean);
    svg +=
      '<polyline fill="none" stroke-width="2" stroke="' +
      color +
      '" points="' +
      points.map(([x, y]) => x + "," + y).join(" ") +
      '"/>';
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
      steps = 120 * +$("hours").value;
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
      worker.onmessage = ({ data }) => {
        if (data.n) {
          message(
            "Tick " + tick + " · " + data.n + " / " + runs + " runs complete",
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
            steps / 120 +
            " h · " +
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
  const top =
    cards([
      ["Living", x.alive],
      ["Infected now", x.current],
      ["Deaths", x.dead],
      ["Ever infected", x.ever],
      ["Recovered now", x.R],
      ["Reported", x.reports],
    ]) +
    '<p class="note">Day ' +
    last.day +
    " · tick " +
    w.tick +
    " · " +
    (x.ended ? "Outbreak ended" : "Active") +
    " · latest day partial</p>" +
    chart("Current burden · hourly and now", timeline, [
      ["E", "Exposed", palette.E],
      ["I", "Infectious", palette.I],
      ["symptomatic", "Symptoms", "#dcadff"],
    ]) +
    chart("New events per day · truth and reports", rows, incidence) +
    chart("Residents by state · end of day / now", rows, stocks);
  if (fast) $("fastHealth").innerHTML = top;
  if (tab !== "health") return;
  $("dashboard").dataset.tick = w.tick;
  $("dashboard").innerHTML =
    top +
    "<h3>Ground truth</h3>" +
    pair("Initial population", x.initial) +
    pair("New infections today", last.newInfections) +
    pair("Infection events · all", x.infections) +
    pair("Cumulative incidence", fmt(x.attack * 100) + "%") +
    pair("Infectious now", x.I) +
    pair("Symptomatic now", x.symptomatic) +
    pair("Severe incl. critical / critical", x.severe + " / " + x.critical) +
    pair("Total recoveries", x.recoveries) +
    pair("Immune now", x.immune) +
    "<h3>Healthcare & surveillance</h3>" +
    pair("Distinct visitors today", last.visitors) +
    pair("Visits / tests today", last.visits + " / " + last.tests) +
    pair("Diagnoses / reports today", last.diagnoses + " / " + last.reports) +
    pair("Occupied beds / capacity", x.inpatients + " / " + p.beds) +
    pair("Deaths / reported · all", x.dead + " / " + x.reportedDeaths) +
    chart("Hospital care", rows, [
      ["admissions", "Daily admissions", "#92bdff"],
      ["inpatients", "Occupancy", "#5bdecf"],
    ]) +
    chart("Deaths", rows, [
      ["deaths", "Daily", "#ffaf78"],
      ["dead", "Total", "#ccd7e0"],
      ["reportedDeaths", "Daily reports", "#5bdecf"],
    ]) +
    chart(
      "Immune share of living population",
      rows.map((r) => ({
        ...r,
        percent: r.immuneShare == null ? null : r.immuneShare * 100,
      })),
      [["percent", "Percent", "#5bdecf"]],
    ) +
    "<h3>Outbreak summary</h3>" +
    pair("First day / peak day", x.startDay + " / " + x.peakDay) +
    pair("Peak new infections", x.peak) +
    pair(
      "Latest wave · hours",
      fmt(x.duration / 60) + (x.ended ? "" : " so far"),
    ) +
    pair("Waves", x.waves.length) +
    '<p class="note">Introductions count toward incidence. No exposed or infectious residents marks the end of a wave. Reports may arrive later.</p>';
}
