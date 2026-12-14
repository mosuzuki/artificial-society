// Fictional teaching clock, all durations in model minutes. Independent of social RNG.
import { recordCase } from "./population.js";
import { protection } from "./interventions.js";
import { randomStream } from "./random.js";
import { notice, care, release } from "./care.js";
import {
  beginDay,
  event,
  schedule,
  publish,
  finishInterval,
} from "./surveillance.js";
import { endContacts } from "./contact.js";
import { retireResident } from "./mobility.js";
export const profile = Object.freeze({
  latent: 4320,
  incubation: 180,
  infectious: 7200,
  immuneMinutes: 4320,
  waning: true,
  chance: 0.001,
  symptoms: 0.68,
  moderate: 0.6,
  severe: 0.35,
  critical: 0.4,
  fatal: 0.35,
  beds: 12,
  testing: 0.9,
  detection: 0.85,
  turnaround: 5,
  report: 0.72,
  deathReport: 0.9,
  delay: 180,
});
function validate(p) {
  for (const k of Object.keys(p)) {
    const v = p[k];
    if (
      !Object.hasOwn(profile, k) ||
      !(k === "waning"
        ? typeof v === "boolean"
        : [
              "latent",
              "incubation",
              "infectious",
              "immuneMinutes",
              "turnaround",
              "beds",
              "delay",
            ].includes(k)
          ? Number.isInteger(v) &&
            v >= (["delay", "beds"].includes(k) ? 0 : 1) &&
            v <= 1e7
          : Number.isFinite(v) && v >= 0 && v <= 1)
    )
      throw RangeError("Invalid disease setting " + k);
  }
}
export function healthy() {
  return {
    infection: "S",
    clinical: "none",
    vital: "alive",
    test: "unknown",
    admitted: false,
    immunity: 0,
    immuneSince: null,
    recoveries: 0,
    vaccinations: [],
    episodes: [],
    history: [],
  };
}
export function reseed(w, seed) {
  const d = w.epidemic;
  d.seed = seed;
  d.rng = (seed ^ 0x9e3779b9) >>> 0;
  d.reportingRng = (seed ^ 0x2c9277b5) >>> 0;
}
export function introduce(w, n = 5, settings = {}, seed = w.seed) {
  if (!w.island || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw Error("Requires an island and uint32 seed");
  const pool = w.agents.filter(
    (a) =>
      !a.away &&
      (!a.disease ||
        (a.disease.infection === "S" && a.disease.vital === "alive")),
  );
  if (!Number.isSafeInteger(n) || n < (w.air ? 0 : 1) || n > pool.length)
    throw RangeError("Choose 1 to " + pool.length + " susceptible residents");
  if (!w.epidemic) {
    const { r0, severeShare, ifr, ...options } = settings;
    const p = { ...profile, ...options };
    const target = r0 === undefined ? null : { r0, severeShare, ifr };
    if (target) {
      if (
        ![r0, severeShare, ifr].every(Number.isFinite) ||
        r0 < 0 ||
        r0 > 30 ||
        !Number.isInteger(r0 * 10) ||
        ifr < 0 ||
        ifr > severeShare ||
        severeShare > p.symptoms ||
        p.incubation >= p.latent + p.infectious
      )
        throw Error(
          "Require IFR ≤ severe ≤ symptomatic share and onset before recovery.",
        );
      p.chance = -Math.expm1(
        (Math.log1p(-r0 / 60) * 720) / (30 * p.infectious),
      );
    }
    validate(p);
    w.epidemic = {
      model: "fictional-1",
      target,
      baseBeds: p.beds,
      profile: p,
      active: 0,
      bedsUsed: 0,
      days: [],
      timeline: [],
      waves: [],
      introductions: [],
      pending: [],
      published: [],
    };
    reseed(w, seed);
    for (const a of w.agents) {
      a.disease = healthy();
      if (a.vaccine) a.disease.vaccinations.push({ ...a.vaccine });
    }
  } else if (Object.keys(settings).length)
    throw Error("Profile fixed after introduction");
  beginDay(w);
  const d = w.epidemic,
    random = randomStream(d.rng),
    ids = [];
  d.introductions.push({ minute: w.minute, seed: d.seed, rng: d.rng, ids });
  for (let j = 0; j < n; j++) {
    const i = Math.floor(random.rand() * pool.length),
      a = pool[i];
    pool[i] = pool.at(-1);
    pool.pop();
    ids.push(a.i);
    infect(w, a, random.rand, null);
  }
  d.rng = random.state();
  if (w.air) w.air.peak = Math.max(w.air.peak, d.active);
  finishInterval(w);
  return ids.slice();
}
export function arrivalExposure(w, a) {
  const r = randomStream(w.epidemic.rng);
  infect(w, a, r.rand, null, "external");
  w.epidemic.rng = r.state();
}
function infect(
  w,
  a,
  rand,
  source,
  origin = source == null ? "initial" : "local",
) {
  const d = w.epidemic,
    h = a.disease,
    p = d.profile,
    now = w.minute;
  const jitter = (t) => Math.max(1, Math.round(t * (0.75 + 0.5 * rand())));
  let onset = rand() < p.symptoms ? now + jitter(p.incubation) : null;
  const begin = now + jitter(p.latent);
  const end = begin + jitter(p.infectious);
  let course;
  if (d.target) {
    const u = rand();
    course = { severe: u < d.target.severeShare, fatal: u < d.target.ifr };
    onset =
      u < p.symptoms ? Math.min(now + jitter(p.incubation), end - 1) : null;
  }
  if (d.active++ === 0) d.waves.push({ start: now, end: null });
  h.infection = "E";
  h.episodes.push({
    infected: now,
    origin,
    source,
    infectious: null,
    onset: null,
    recovered: null,
    death: null,
  });
  h.due = { begin, end, onset, assess: null };
  if (course) {
    h.course = course;
    if (course.severe)
      h.due.hospital = Math.min(end - 1, onset + Math.floor((end - onset) / 2));
  }
  if (w.air) {
    recordCase(w, origin);
    const row = d.days.at(-1);
    const key = origin === "initial" ? "initialCases" : origin;
    row[key] = (row[key] ?? 0) + 1;
  }
  event(w, a, "newInfections", { source, origin });
  if (source === null) d.days.at(-1).imports++;
}
function outcome(w, a, rand, reportRandom) {
  const d = w.epidemic,
    h = a.disease,
    episode = h.episodes.at(-1);
  d.active--;
  delete h.due;
  const died = h.course
    ? h.course.fatal
    : h.clinical === "critical" && rand() < d.profile.fatal;
  release(w, a, died);
  if (died) {
    episode.death = h.death = w.minute;
    h.vital = "dead";
    event(w, a, "deaths");
    schedule(w, a, "reportedDeaths", reportRandom);
    endContacts(w.contacts, a.i);
    retireResident(w, a);
  } else {
    const felt = h.clinical !== "none";
    h.clinical = "none";
    h.infection = "R";
    episode.recovered = w.minute;
    h.recoveries++;
    event(w, a, "recovered");
    h.immuneSince = w.minute;
    if (w.air) h.pausedImmune = 0;
    h.immunity = 1;
    event(w, a, "immunityGained");
    if (felt) notice(w, a, "symptoms resolved");
  }
}
function advance(w, a, rand, reportRandom) {
  const h = a.disease,
    p = w.epidemic.profile,
    t = w.minute;
  if (h.vital === "dead" || h.infection === "S") return;
  if (h.infection === "R") {
    if (p.waning) {
      h.immunity = Math.max(
        0,
        1 - (t - h.immuneSince - (h.pausedImmune ?? 0)) / p.immuneMinutes,
      );
      if (!h.immunity) {
        h.infection = "S";
        event(w, a, "immunityLost");
      }
    }
    return;
  }
  const due = h.due,
    episode = h.episodes.at(-1);
  if (t >= due.end) {
    outcome(w, a, rand, reportRandom);
    return;
  }
  if (t === due.begin) {
    h.infection = "I";
    episode.infectious = t;
    event(w, a, "infectious");
  }
  if (t === due.onset) {
    episode.onset = t;
    h.clinical = "mild";
    event(w, a, "onsets");
    notice(w, a, "symptoms");
    due.assess = t + Math.max(1, Math.floor((due.end - t) / 4));
  }
  if (t === due.hospital) {
    h.clinical = "severe";
    event(w, a, "severe");
    notice(w, a, "symptoms");
    due.assess = null;
    if (h.course.fatal || rand() < p.critical) {
      h.clinical = "critical";
      event(w, a, "critical");
    }
  }
  if (t === due.assess) {
    const next = { mild: "moderate", moderate: "severe", severe: "critical" }[
      h.clinical
    ];
    due.assess = null;
    if (next && !(h.course && next === "severe") && rand() < p[next]) {
      h.clinical = next;
      event(w, a, next);
      notice(w, a, "symptoms");
      if (next !== "critical")
        due.assess =
          t +
          Math.max(
            1,
            Math.floor((due.end - t) / (next === "moderate" ? 3 : 2)),
          );
    }
  }
  care(w, a, rand, reportRandom);
}
export function progress(w, active = w.agents) {
  const d = w.epidemic;
  beginDay(w);
  const r = randomStream(d.rng),
    o = randomStream(d.reportingRng);
  for (const a of active) if (!a.away) advance(w, a, r.rand, o.rand);
  d.rng = r.state();
  d.reportingRng = o.state();
  publish(w);
}
// Only the newly sampled interval is consumed. New exposures cannot transmit in this pass.
export function contactReceiver(w) {
  const d = w.epidemic;
  if (!d?.active) return null;
  const r = randomStream(d.rng);
  return (a, b, dt) => {
    if (a.disease.infection === "S") [a, b] = [b, a];
    if (a.disease.infection !== "I" || b.disease.infection !== "S") return;
    const elapsed = Math.min(
      dt,
      w.minute - a.disease.episodes.at(-1).infectious,
    );
    if (elapsed <= 0) return;
    if (r.rand() < (1 - (1 - d.profile.chance) ** elapsed) * protection(b))
      infect(w, b, r.rand, a.i);
    d.rng = r.state();
  };
}
export function checkDisease(w) {
  const d = w.epidemic;
  if (!d) {
    if (w.agents.some((a) => a.disease)) throw Error("Missing health model");
    return;
  }
  validate(d.profile);
  if (
    !w.island ||
    !Array.isArray(d.timeline) ||
    !Array.isArray(d.days) ||
    !Array.isArray(d.waves) ||
    !Array.isArray(d.pending) ||
    !Array.isArray(d.published) ||
    d.model !== "fictional-1" ||
    Object.keys(profile).some((k) => !Object.hasOwn(d.profile, k)) ||
    ![d.rng, d.reportingRng].every(
      (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff,
    ) ||
    w.agents.some(
      (a) =>
        !a.disease ||
        (a.disease.vital === "dead") !== (a.mode === "dead") ||
        !Array.isArray(a.disease.episodes) ||
        !Array.isArray(a.disease.history) ||
        !["S", "E", "I", "R"].includes(a.disease.infection) ||
        !["alive", "dead"].includes(a.disease.vital) ||
        !["none", "mild", "moderate", "severe", "critical"].includes(
          a.disease.clinical,
        ),
    ) ||
    w.agents.filter((a) => a.disease.admitted).length !== d.bedsUsed ||
    w.agents.filter(
      (a) =>
        !a.away &&
        a.disease.vital === "alive" &&
        ["E", "I"].includes(a.disease.infection),
    ).length !== d.active
  )
    throw Error("Invalid health checkpoint");
}
