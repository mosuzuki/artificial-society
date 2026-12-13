import { randomStream } from "./random.js";
export const controls = ["border", "mobility", "vaccine"];
export const defaults = {
  border: { on: false, day: 1, rate: 50 },
  mobility: { on: false, day: 1, rate: 50 },
  vaccine: { on: false, day: 1, rate: 60, effect: 70 },
};
export const currentDay = (w) => 1 + Math.floor(w.minute / 1440);
export function configurePolicies(w, settings = {}, stage = "initial") {
  const state = w.air;
  const next = validatePolicies(settings);
  if (
    state.vaccinatedAt != null &&
    JSON.stringify(next.vaccine) !== JSON.stringify(state.policy.vaccine)
  )
    throw Error(
      "Vaccination already completed. Start a new experiment to change it.",
    );
  applyConfiguration(w, state, next, stage);
}
export function validatePolicies(settings) {
  const next = {};
  for (const name of controls) {
    const v = { ...defaults[name], ...settings[name] };
    if (
      typeof v.on !== "boolean" ||
      !Number.isInteger(v.day) ||
      v.day < 1 ||
      v.day > 3650 ||
      [v.rate, ...(name === "vaccine" ? [v.effect] : [])].some(
        (x) => !Number.isInteger(x) || x < 0 || x > 100,
      )
    )
      throw Error("Invalid intervention");
    next[name] = v;
  }
  return next;
}
function applyConfiguration(w, state, next, stage) {
  for (const name of controls) {
    if (JSON.stringify(state.policy?.[name]) === JSON.stringify(next[name]))
      continue;
    if (state.active[name]) {
      state.log.push({
        minute: w.minute,
        name,
        type: "stop",
        affected: Object.keys(state.affected[name]).length,
      });
      delete state.active[name];
    }
    state.affected[name] = {};
    state.log.push({
      minute: w.minute,
      name,
      type: stage,
      settings: { ...next[name] },
    });
  }
  state.policy = next;
  applyPolicies(w);
}
export function applyPolicies(w) {
  const s = w.air;
  for (const name of controls) {
    const v = s.policy[name];
    if (!v.on || !v.rate || s.active[name] || currentDay(w) < v.day) continue;
    const e = {
      minute: w.minute,
      name,
      type: "start",
      settings: { ...v },
      affected: 0,
    };
    s.active[name] = s.log.length + 1;
    s.log.push(e);
    if (name === "vaccine") {
      const pool = w.agents.filter((a) => !a.away && a.mode !== "dead");
      const n = Math.round((pool.length * v.rate) / 100);
      const random = randomStream((s.seed ^ 0x3129dfa8) >>> 0);
      s.vaccinatedAt = w.minute;
      e.eligible = pool.length;
      for (let k = 0; k < n; k++) {
        const i = Math.floor(random.rand() * pool.length),
          a = pool[i];
        pool[i] = pool.at(-1);
        pool.pop();
        const row = {
          minute: w.minute,
          id: a.i,
          effect: v.effect,
          severeEffect: null,
        };
        a.vaccine = { ...row };
        a.disease?.vaccinations.push({ ...row });
        s.vaccinations.push(row);
        affect(w, name, a.i);
      }
    }
  }
}
export function affect(w, name, id) {
  const s = w.air,
    ids = s.affected[name];
  if (!Object.hasOwn(ids, id)) {
    ids[id] = true;
    s.log[s.active[name] - 1].affected++;
  }
}
export function restrict(w, a, options) {
  const s = w.air;
  if (!s?.active.mobility) return options;
  const optional = options.filter((x) => {
    const p = w.island.places[x.target];
    if (p.kind === "clinic" || p.type === 0 || p.type === 1) return false;
    if (p.type === 2) return a.hunger < 55 && a.thirst < 55;
    return true;
  });
  if (!optional.length) return options;
  const r = randomStream(s.mobilitySeed),
    blocked = r.rand() < s.policy.mobility.rate / 100;
  s.mobilitySeed = r.state();
  if (!blocked) return options;
  affect(w, "mobility", a.i);
  a.restriction = { minute: w.minute, excluded: optional.map((x) => x.target) };
  s.restrictedDecisions++;
  return options.filter((x) => !optional.includes(x));
}
export function protection(a) {
  return 1 - (a.vaccine?.effect ?? 0) / 100;
}
