import { retireResident } from "./mobility.js";
import { roomPoint } from "./island.js";
import { endContacts } from "./contact.js";
import { unique } from "./population.js";
import { remember } from "./memory.js";
import { event, schedule } from "./surveillance.js";
export function perceived(a) {
  const h = a.disease;
  return { symptoms: h.clinical, test: h.test, admitted: h.admitted };
}
export function notice(w, a, type) {
  remember(a, w.minute, w.config.memory, {
    event: type,
    source: "self",
    outcome: a.disease.clinical,
    importance: 0.9,
    emotionalSignificance: type === "symptoms" ? -0.6 : 0,
  });
  if (!a.trip) a.next = w.minute;
}
// Only a completed arrival (or presence when symptoms start) permits care.
export function care(w, a, random, reportRandom) {
  const h = a.disease,
    p = w.epidemic.profile;
  const episode = h.episodes.at(-1);
  if (episode && !h.admitted && ["severe", "critical"].includes(h.clinical)) {
    const hospital = w.island.places.find((b) => b.kind === "clinic");
    if (a.goal !== hospital || a.mode !== "stay") {
      endContacts(w.contacts, a.i);
      retireResident(w, a, "hospital transfer");
      if (a.travel) {
        a.travel.phase = null;
        a.travel.status =
          a.travel.role === "resident" ? "permanent" : "visitor";
      }
      a.goal = hospital;
      a.act = "park";
      a.room = a.i % hospital.rooms;
      [a.x, a.z] = roomPoint(hospital, a.room, a.i);
      a.trail = [[a.x, a.z]];
      hospital.occupancy++;
      if (w.air) unique(w, "facilityUsers", a.i);
      event(w, a, "transfer", { facility: hospital.id });
    }
    hospital.capacity = Math.max(hospital.capacity, hospital.occupancy);
    p.beds = Math.max(p.beds, w.epidemic.bedsUsed + 1);
  }
  if (
    !episode ||
    h.clinical === "none" ||
    a.mode !== "stay" ||
    a.goal.kind !== "clinic"
  )
    return;
  const extra = { facility: a.goal.id };
  const arrival = a.transport.history.at(-1)?.end ?? w.minute;
  if (
    episode.visit == null ||
    (a.transport.history.length && arrival > episode.lastVisit)
  ) {
    episode.visit ??= w.minute;
    episode.lastVisit = w.minute;
    event(w, a, "visits", extra);
    const row = w.epidemic.days.at(-1);
    if (h.visitDay !== row.day) {
      row.visitors++;
      h.visitDay = row.day;
    }
    if (episode.test == null && random() < p.testing) {
      episode.test = w.minute;
      h.test = "pending";
      event(w, a, "tests", extra);
    }
  }
  if (h.test === "pending" && w.minute >= episode.test + p.turnaround) {
    h.test = random() < p.detection ? "positive" : "negative";
    event(w, a, "result", { ...extra, result: h.test });
    notice(w, a, "test result");
    if (h.test === "positive") {
      episode.diagnosis = w.minute;
      event(w, a, "diagnoses", extra);
      schedule(w, a, "reports", reportRandom);
    }
  }
  if (
    ["severe", "critical"].includes(h.clinical) &&
    !h.admitted &&
    w.epidemic.bedsUsed < p.beds
  ) {
    h.admitted = true;
    w.epidemic.bedsUsed++;
    episode.admission = w.minute;
    event(w, a, "admissions", extra);
  }
}
export function release(w, a, died) {
  const h = a.disease;
  if (h.admitted) {
    h.admitted = false;
    w.epidemic.bedsUsed--;
    event(w, a, died ? "bedReleased" : "discharges", { facility: a.goal.id });
    if (died) event(w, a, "inpatientDeaths", { facility: a.goal.id });
    else a.next = w.minute;
    if (!died) h.episodes.at(-1).discharge = w.minute;
  }
  if (h.test === "pending") event(w, a, "testCancelled");
  h.test = "unknown";
}
