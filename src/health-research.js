import { runDays, maxTicks } from "./duration.js";
import { restore, version } from "./statistics.js";
import { daily, summary, surveillance } from "./model/surveillance.js";
import { introduce, reseed } from "./model/disease.js";
export const tables = [
  "states",
  "infections",
  "clinical",
  "recovery",
  "deaths",
  "immunity",
  "care",
  "population",
  "hourly",
  "epidemic",
  "surveillance",
  "notifications",
  "experiment",
];
const metadata = (w) => ({
  modelVersion: version,
  experiment: w.meta.id,
  seed: w.seed,
  diseaseSeed: w.epidemic?.seed ?? null,
  tick: w.tick,
  untilTick: w.untilTick ?? null,
  minute: w.minute,
  target: w.epidemic?.target ?? null,
  profile: w.epidemic?.profile ?? null,
});
export function healthTable(w, table) {
  const d = w.epidemic;
  if (!d || !tables.includes(table))
    throw Error("Select a health table after introduction");
  const meta = metadata(w);
  let rows = [];
  const categories = {
    clinical: [
      "onsets",
      "moderate",
      "severe",
      "critical",
      "infectious",
      "diagnoses",
      "admissions",
      "recovered",
      "deaths",
    ],
    recovery: ["recovered"],
    deaths: ["deaths"],
    care: [
      "visits",
      "tests",
      "result",
      "diagnoses",
      "admissions",
      "discharges",
      "bedReleased",
      "transfer",
      "inpatientDeaths",
      "testCancelled",
    ],
  };
  if (table === "hourly") rows = d.timeline;
  else if (table === "epidemic") rows = daily(w);
  else if (table === "surveillance") rows = surveillance(w);
  else if (table === "notifications") rows = d.published;
  else if (table === "population")
    rows = daily(w).map(
      ({
        day,
        through,
        initial,
        alive,
        dead,
        S,
        E,
        I,
        R,
        immune,
        immuneShare,
        inpatients,
      }) => ({
        day,
        through,
        initial,
        alive,
        dead,
        S,
        E,
        I,
        R,
        immune,
        immuneShare,
        inpatients,
      }),
    );
  else if (table === "experiment")
    rows = [
      {
        ...meta,
        world: w.meta,
        initial: w.air?.initial ?? w.agents.length,
        settings: w.config,
        island: w.island.c,
        profileVersion: d.model,
        introductions: d.introductions,
        summary: summary(w),
        diseaseRng: d.rng,
        reportingRng: d.reportingRng,
      },
    ];
  else
    for (const a of w.agents) {
      const h = a.disease,
        id = a.i;
      if (table === "states")
        rows.push({
          id,
          ...(w.air
            ? {
                onIsland: !a.away && a.mode !== "dead",
                role: a.travel.role,
                travelStatus: a.travel.status,
                vaccinated: !!a.vaccine,
              }
            : {}),
          age: a.age,
          bodyHealth: a.health,
          status: h.infection,
          clinical: h.clinical,
          vital: h.vital,
          admitted: h.admitted,
          test: h.test,
          immunity: h.immunity,
          infections: h.episodes.length,
          recoveries: h.recoveries,
          death: h.death ?? null,
        });
      else if (table === "immunity")
        rows.push({
          id,
          level: h.immunity,
          lastRecovery: h.immuneSince,
          minutesSinceRecovery:
            h.immuneSince == null
              ? null
              : (h.death ?? w.minute) - h.immuneSince,
          history: h.history.filter((x) => x.type.startsWith("immunity")),
          vaccinations: h.vaccinations,
        });
      else if (table === "infections")
        h.episodes.forEach((e, i) => rows.push({ id, episode: i + 1, ...e }));
      else
        for (const e of h.history)
          if (categories[table].includes(e.type)) rows.push({ id, ...e });
    }
  const columns =
    table === "notifications"
      ? ["id", "episode", "type", "origin", "minute"]
      : ["id", "episode", "type", "minute"];
  return structuredClone({
    meta,
    table,
    rows,
    ...(rows.length ? {} : { columns }),
  });
}
function quantiles(values) {
  const x = values.toSorted((a, b) => a - b);
  const q = (p) => {
    const i = (x.length - 1) * p,
      j = Math.floor(i);
    return x[j] + (i - j) * (x[Math.ceil(i)] - x[j]);
  };
  return x.length
    ? { n: x.length, p05: q(0.05), median: q(0.5), p95: q(0.95) }
    : { n: 0, p05: null, median: null, p95: null };
}
// Reuse one island. Branch only the health streams; keep resident and travel RNG fixed.
export function replicate(
  cp,
  {
    runs = 3,
    steps = 2880,
    imports = 5,
    settings = {},
    seed = cp.epidemic?.seed ?? cp.seed,
  } = {},
  progress = () => {},
  reportDay,
) {
  if (
    !Number.isInteger(runs) ||
    runs < 2 ||
    runs > 20 ||
    !Number.isInteger(steps) ||
    steps < 1 ||
    steps > maxTicks ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff
  )
    throw RangeError("Invalid repetition settings");
  const results = [];
  for (let i = 0; i < runs; i++) {
    const w = restore(cp),
      s = (seed + Math.imul(i, 2654435761)) >>> 0;
    if (!w.epidemic) introduce(w, imports, settings, s);
    else if (i || s !== w.epidemic.seed) reseed(w, s);
    w.meta.id = cp.meta.id + "-R" + (i + 1);
    w.meta.parent = cp.checkpoint;
    const start = metadata(w);
    runDays(w, steps, reportDay);
    results.push({ start, through: w.minute, ...summary(w), daily: daily(w) });
    progress(i + 1);
  }
  const distributions = Object.fromEntries(
    ["ever", "infections", "dead", "peak", "peakDay", "duration"].map((k) => [
      k,
      quantiles(
        results.filter((x) => k !== "duration" || x.ended).map((x) => x[k]),
      ),
    ]),
  );
  return {
    checkpoint: cp.checkpoint,
    initial: cp.air?.initial ?? cp.population,
    worldSeed: cp.seed,
    baseRng: cp.rng,
    settings: cp.config,
    island: cp.island.c,
    steps,
    runs,
    results,
    distributions,
    completed: results.filter((x) => x.ended).length,
    daily: results[0].daily.map(({ day }, i) => ({
      day,
      ...quantiles(results.map((r) => r.daily[i].newInfections)),
    })),
  };
}
export function repetitionCSV(r) {
  return {
    meta: {
      modelVersion: r.results[0].start.modelVersion,
      worldSeed: r.worldSeed,
      profile: r.results[0].start.profile,
      tick: r.results[0].start.tick,
      minute: r.results[0].start.minute,
      checkpoint: r.checkpoint,
      steps: r.steps,
      runs: r.runs,
    },
    rows: r.results.map(({ start, ...rest }) => ({
      id: start.experiment,
      diseaseSeed: start.diseaseSeed,
      ...rest,
    })),
  };
}
