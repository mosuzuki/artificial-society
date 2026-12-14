// Model days start at midnight. Counts describe events; stocks are point samples.
import { population } from "./population.js";
export const day = (minute) => 1 + Math.floor(minute / 1440);
export function counts(w) {
  const initial = w.air?.initial ?? w.agents.length;
  const x = {
    initial,
    alive: w.agents.length,
    S: 0,
    E: 0,
    I: 0,
    R: 0,
    dead: 0,
    symptomatic: 0,
    severe: 0,
    critical: 0,
    immune: 0,
    inpatients: 0,
    ever: 0,
    infections: 0,
    recoveries: 0,
  };
  for (const a of w.agents) {
    const h = a.disease;
    if (a.away) {
      x.alive--;
      if (h) {
        x.ever += Number(h.episodes.length > 0);
        x.infections += h.episodes.length;
        x.recoveries += h.recoveries;
      }
      continue;
    }
    if (!h) {
      x.S++;
      continue;
    }
    x.ever += Number(h.episodes.length > 0);
    x.infections += h.episodes.length;
    x.recoveries += h.recoveries;
    if (h.vital === "dead") {
      x.alive--;
      x.dead++;
      continue;
    }
    x[h.infection]++;
    x.immune += Number(h.immunity > 0);
    x.inpatients += Number(h.admitted);
    x.symptomatic += Number(h.clinical !== "none");
    x.critical += Number(h.clinical === "critical");
    x.severe += Number(["severe", "critical"].includes(h.clinical));
  }
  return {
    ...x,
    current: x.E + x.I,
    ...(w.air ? population(w) : {}),
    attack:
      x.ever /
      (w.air
        ? initial +
          w.agents.filter(
            (a) => a.travel.role === "visitor" && a.travel.arrival != null,
          ).length
        : initial),
    immuneShare: x.alive ? x.immune / x.alive : null,
  };
}
export function beginDay(w) {
  const d = w.epidemic;
  if (d.days.at(-1)?.day === day(w.minute)) return;
  d.days.push({
    day: day(w.minute),
    from: w.minute,
    newInfections: 0,
    ...(w.air ? { initialCases: 0, external: 0, local: 0 } : {}),
    imports: 0,
    onsets: 0,
    deaths: 0,
    recovered: 0,
    visits: 0,
    visitors: 0,
    tests: 0,
    diagnoses: 0,
    reports: 0,
    admissions: 0,
    inpatientDeaths: 0,
    discharges: 0,
    reportedDeaths: 0,
  });
}
export function event(w, a, type, data = {}) {
  const h = a.disease;
  h.history.push({
    minute: w.minute,
    type,
    episode: h.episodes.length,
    ...data,
  });
  const row = w.epidemic.days.at(-1);
  if (Object.hasOwn(row, type)) row[type]++;
}
export function schedule(w, a, type, random) {
  const d = w.epidemic,
    p = d.profile;
  if (random() < (type === "reports" ? p.report : p.deathReport)) {
    d.pending.push({
      minute: w.minute + p.delay,
      origin: w.minute,
      id: a.i,
      episode: a.disease.episodes.length,
      type,
    });
  }
}
export function publish(w) {
  const d = w.epidemic;
  while (d.pending.length && d.pending[0].minute <= w.minute) {
    const msg = d.pending.shift();
    d.days.at(-1)[msg.type]++;
    d.published.push(msg);
  }
}
export function finishInterval(w) {
  const d = w.epidemic;
  if (d.active === 0 && d.waves.at(-1)?.end === null)
    d.waves.at(-1).end = w.minute;
  if (!d.timeline.length || w.minute % 60 === 0) {
    const last = d.timeline.at(-1);
    if (last?.minute === w.minute) d.timeline.pop();
    d.timeline.push({ minute: w.minute, ...counts(w) });
  }
  if ((w.minute + 0.5) % 1440 === 0)
    Object.assign(d.days.at(-1), counts(w), { through: w.minute });
}
export function daily(w) {
  if (!w.epidemic) return [];
  const rows = w.epidemic.days.map((x) => ({ ...x }));
  Object.assign(rows.at(-1), counts(w), { through: w.minute });
  return rows;
}
export function surveillance(w) {
  if (!w.epidemic) return [];
  return w.epidemic.days.map(
    ({
      day,
      visits,
      visitors,
      tests,
      diagnoses,
      reports,
      admissions,
      discharges,
      reportedDeaths,
      inpatients,
    }) => ({
      day,
      visits,
      visitors,
      tests,
      diagnoses,
      reports,
      admissions,
      discharges,
      reportedDeaths,
      inpatients:
        day === 1 + Math.floor(w.minute / 1440)
          ? w.epidemic.bedsUsed
          : inpatients,
    }),
  );
}
export function summary(w) {
  const d = w.epidemic,
    rows = d?.days ?? [],
    first = d?.waves[0],
    last = d?.waves.at(-1);
  const peak = rows.reduce(
    (best, row) =>
      row.newInfections > (best?.newInfections ?? 0) ? row : best,
    null,
  );
  return {
    ...counts(w),
    startDay: first ? day(first.start) : null,
    peakDay: peak?.day ?? null,
    peak: peak?.newInfections ?? 0,
    ended: last?.end != null,
    duration: last ? (last.end ?? w.minute) - last.start : null,
    waves: structuredClone(d?.waves ?? []),
    reports: d?.published.filter((x) => x.type === "reports").length ?? 0,
    reportedDeaths:
      d?.published.filter((x) => x.type === "reportedDeaths").length ?? 0,
  };
}
