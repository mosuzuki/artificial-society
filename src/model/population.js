export function population(w) {
  const s = w.air;
  let present = 0,
    visitors = 0,
    absent = 0,
    dead = 0,
    vaccinated = 0,
    registered = 0,
    offshoreCases = 0;
  for (const a of w.agents) {
    if (a.mode === "dead") {
      dead++;
      continue;
    }
    const resident = a.travel?.role !== "visitor";
    if (resident) registered++;
    if (a.away) {
      if (resident) absent++;
      if (resident && ["E", "I"].includes(a.disease?.infection))
        offshoreCases++;
      continue;
    }
    present++;
    if (!resident) visitors++;
    if (a.vaccine) vaccinated++;
  }
  return {
    present,
    registered,
    visitorsOnIsland: visitors,
    absent,
    dead,
    offshoreCases,
    vaccinated,
    unvaccinated: present - vaccinated,
    coverage: present ? vaccinated / present : null,
    balance:
      (s?.initial ?? w.agents.length) +
      (s?.arrivals ?? 0) -
      (s?.departures ?? 0) -
      dead -
      present,
  };
}
function stats(day) {
  return {
    day,
    people: 0,
    outings: 0,
    facilityUsers: 0,
    busUsers: 0,
    airUsers: 0,
    distance: 0,
    workMinutes: 0,
    socialMinutes: 0,
    nearPairs: 0,
    nearMinutes: 0,
    arrivals: 0,
    departures: 0,
    external: 0,
    local: 0,
    initialCases: 0,
  };
}
export function startDay(w) {
  const s = w.air,
    day = 1 + Math.floor(w.minute / 1440);
  if (s.daily.at(-1)?.day === day) return;
  // Only visitors whose final flight has left. Residents can return.
  const keep = w.config.visitorLogDays ?? 7;
  if (keep > 0 && day > keep)
    for (const a of w.agents) {
      const v = a.travel;
      if (
        v?.role !== "visitor" ||
        v.status !== "left" ||
        v.logsExpired ||
        w.minute - v.left < keep * 1440
      )
        continue;
      a.traces.length =
        a.history.length =
        a.trail.length =
        a.transport.history.length =
          0;
      v.logsExpired = w.minute;
    }
  s.daily.push(stats(day));
  s.seen = {};
  s.users = {};
  if (!s.total) {
    s.total = stats(null);
    s.allPairs = {};
    s.allUsers = {};
  }
  for (const a of w.agents)
    if (!a.away && a.mode !== "dead") unique(w, "people", a.i);
}
function plus(w, key, amount = 1) {
  const s = w.air;
  s.total[key] += amount;
  s.daily.at(-1)[key] += amount;
}
export function unique(w, key, id) {
  const s = w.air,
    k = key + ":" + id;
  if (!s.users[k]) {
    s.users[k] = 1;
    s.daily.at(-1)[key]++;
  }
  if (!s.allUsers[k]) {
    s.allUsers[k] = 1;
    s.total[key]++;
  }
}
export function near(w, a, b, dt) {
  const s = w.air,
    k = a.i + "-" + b.i;
  if (!s.seen[k]) {
    s.seen[k] = 1;
    s.daily.at(-1).nearPairs++;
  }
  if (!s.allPairs[k]) {
    s.allPairs[k] = 1;
    s.total.nearPairs++;
  }
  plus(w, "nearMinutes", dt);
}
export function movement(w, row) {
  w.air.movements.push(row);
  plus(w, row.type === "arrival" ? "arrivals" : "departures");
  unique(w, "airUsers", row.id);
  unique(w, "people", row.id);
}
export function recordCase(w, origin) {
  plus(w, origin === "initial" ? "initialCases" : origin);
}
export function activity(w, active = w.agents) {
  const day = w.air.daily.at(-1).day;
  const s = w.air,
    current = w.epidemic?.active ?? 0;
  s.peak = Math.max(s.peak, current);
  if (current) s.minutesActive += 0.5;
  for (const a of active) {
    if (a.away || a.mode === "dead") continue;
    if (a.countedDay !== day) {
      unique(w, "people", a.i);
      a.countedDay = day;
      if (a.mode !== "stay" || a.goal !== a.home) unique(w, "outings", a.i);
      if (a.mode === "bus") unique(w, "busUsers", a.i);
      if (a.mode === "stay" && a.goal !== a.home)
        unique(w, "facilityUsers", a.i);
    }
    if (
      a.mode === "stay" &&
      a.act === "work" &&
      a.occupation !== "student" &&
      a.occupation !== "visitor"
    )
      plus(w, "workMinutes", 0.5);
    if (a.socialUntil > w.minute && a.mode === "stay") {
      const b = w.agents[a.socialPartner];
      if (
        !b.away &&
        b.mode === "stay" &&
        a.goal === b.goal &&
        a.room === b.room
      )
        plus(w, "socialMinutes", 0.5);
    }
  }
  if ((w.minute + 0.5) % 1440 === 0)
    Object.assign(s.daily.at(-1), population(w), { through: w.minute });
}
export function distance(w, n) {
  plus(w, "distance", n);
}
export function measures(row) {
  return {
    ...row,
    metresPerPerson: row.people ? row.distance / row.people : 0,
    partners: row.people ? (row.nearPairs * 2) / row.people : 0,
  };
}
export function days(w) {
  const rows = w.air.daily.map(measures);
  return rows.map((r, i) =>
    i === rows.length - 1 ? { ...r, ...population(w), through: w.minute } : r,
  );
}
