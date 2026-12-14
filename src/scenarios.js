import { runDays, maxTicks } from "./duration.js";
import { Simulation } from "./model/engine.js";
import { introduce, profile } from "./model/disease.js";
import {
  configurePolicies,
  controls,
  defaults,
} from "./model/interventions.js";
import { summary, daily } from "./model/surveillance.js";
import { days, measures, population } from "./model/population.js";
import { snapshot, version } from "./statistics.js";
import { fork } from "./experiment.js";
export const presets = {
  mild: { ...profile, symptoms: 0.4, severe: 0.15, critical: 0.2, fatal: 0.12 },
  standard: { ...profile },
  severe: {
    ...profile,
    symptoms: 0.8,
    severe: 0.5,
    critical: 0.5,
    fatal: 0.45,
  },
};
export const labels = {
  A: "Control",
  B: "Border",
  C: "Mobility",
  D: "Vaccine",
  E: "Combined",
};
export function design(policy = defaults) {
  return Object.fromEntries(
    Object.keys(labels).map((k, i) => [
      k,
      Object.fromEntries(
        controls.map((name, j) => [
          name,
          { ...policy[name], on: i === j + 1 || i === 4 },
        ]),
      ),
    ]),
  );
}
export function experiment({
  population = 1000,
  seed = 42,
  hours = 2400,
  stayDays = 1,
  flights = 3,
  seats = 12,
  external = "none",
  initial = 10,
  disease = profile,
  policies = {},
  island = {},
} = {}) {
  if (
    (hours !== null &&
      (!Number.isInteger(hours) || hours < 1 || hours * 120 > maxTicks)) ||
    population > 3000 ||
    initial > population
  )
    throw Error("Check duration and initial population");
  const w = new Simulation({
    population,
    seed,
    island,
    air: { stayDays, flights, seats, external, policies },
  });
  introduce(w, initial, disease);
  w.untilTick = hours === null ? null : hours * 120;
  w.air.peak = initial;
  return w;
}
export function outcomes(w) {
  const s = w.air,
    x = summary(w),
    activity = measures(s.total);
  return {
    ...population(w),
    ever: x.ever,
    infections: x.infections,
    current: x.current,
    peak: s.peak,
    activeHours: s.minutesActive / 60,
    waves: x.waves.length,
    planned: s.planned,
    denied: s.denied,
    doses: s.vaccinations.length,
    decisionsFiltered: s.restrictedDecisions,
    ...activity,
  };
}
export const datasets = [
  "flights",
  "arrivals",
  "departures",
  "movements",
  "population",
  "policies",
  "execution",
  "vaccinations",
  "social",
  "epidemic",
  "experiment",
];
export function exportOpen(w, table) {
  const s = w.air;
  if (!s || !datasets.includes(table)) throw Error("Choose an open island");
  const meta = {
    modelVersion: version,
    experiment: w.meta.id,
    seed: w.seed,
    tick: w.tick,
    minute: w.minute,
    initial: s.initial,
    untilTick: w.untilTick ?? null,
    air: s.config,
    interventions: s.policy,
    target: w.epidemic?.target ?? null,
    disease: w.epidemic?.profile ?? null,
  };
  let rows;
  switch (table) {
    case "flights":
      rows = s.flights;
      break;
    case "movements":
      rows = s.movements;
      break;
    case "arrivals":
    case "departures":
      rows = s.movements.filter((m) => m.type + "s" === table);
      break;
    case "policies":
      rows = controls.map((name) => ({ name, ...s.policy[name] }));
      break;
    case "execution":
      rows = s.log;
      break;
    case "vaccinations":
      rows = s.vaccinations;
      break;
    case "population":
    case "social":
      rows = days(w);
      break;
    case "epidemic":
      rows = daily(w);
      break;
    case "experiment":
      rows = [
        {
          ...meta,
          parent: w.meta,
          config: w.config,
          geography: w.island.c,
          log: s.log,
          introductions: w.epidemic?.introductions ?? [],
          outcomes: outcomes(w),
          daily: daily(w),
          social: days(w),
        },
      ];
      break;
  }
  return structuredClone({
    table,
    meta,
    rows,
    columns:
      table === "vaccinations"
        ? ["minute", "id", "effect", "severeEffect"]
        : table === "flights"
          ? [
              "id",
              "start",
              "arrival",
              "departure",
              "capacity",
              "planned",
              "actual",
            ]
          : ["minute", "id", "type", "role", "flight"],
  });
}
export function compare(
  spec,
  arms = design(),
  repeats = 1,
  progress = () => {},
  reportDay,
) {
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 10)
    throw Error("Choose 1–10 repetitions");
  const rows = [],
    steps = spec.hours * 120;
  if (!steps) throw Error("Comparisons require a finite duration.");
  for (let i = 0; i < repeats; i++) {
    const seed = (spec.seed + Math.imul(i, 2654435761)) >>> 0;
    const root = experiment({ ...spec, seed, policies: {} });
    const cp = snapshot(root, "Baseline-" + seed);
    for (const k of Object.keys(labels)) {
      const w = fork(cp, k + "-" + (i + 1));
      configurePolicies(w, k === "A" ? defaults : arms[k]);
      runDays(w, steps, reportDay);
      const s = w.air,
        values = outcomes(w);
      if (values.balance !== 0) throw Error("Population balance mismatch");
      rows.push({
        arm: k,
        replicate: i + 1,
        seed,
        checkpoint: cp.checkpoint,
        through: w.minute,
        ...values,
        policy: s.policy,
        execution: s.log,
        initialIds: w.epidemic.introductions[0].ids,
        initialRng: cp.rng,
      });
      progress(rows.length);
    }
  }
  const distribution = {};
  for (const k of Object.keys(labels)) {
    const values = rows.filter((x) => x.arm === k);
    distribution[k] = {};
    for (const key of Object.keys(values[0]).filter(
      (t) => typeof values[0][t] === "number",
    )) {
      const series = values.map((x) => x[key]).sort((a, b) => a - b),
        m = Math.floor(series.length / 2);
      distribution[k][key] = {
        min: series[0],
        median: (series[m] + series[series.length - 1 - m]) / 2,
        max: series.at(-1),
      };
    }
  }
  return {
    meta: {
      modelVersion: version,
      experiment: "paired-island",
      steps,
      repeats,
      spec,
      arms,
      denominator:
        "Distinct persons present during each window. Near time in pair-minutes. Active hours sum all waves.",
    },
    rows,
    distribution,
  };
}
