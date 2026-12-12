import { groups, places, types, travel } from "./space.js";
import { memory, unit, append } from "./memory.js";
export function initialize(a, rand) {
  const personality = { sociability: a.social };
  for (const key of [
    "curiosity",
    "cooperation",
    "caution",
    "risk",
    "patience",
    "planning",
    "trust",
    "adaptability",
  ])
    personality[key] = rand();
  // A small prior map, no knowledge of current remote conditions.
  const nearest = (g) =>
    [...g].sort((x, y) => travel(a, x) - travel(a, y)).slice(0, 2);
  const known = [
    a.home,
    a.work,
    ...nearest(groups[2]),
    ...nearest(groups[3]),
  ].map((p) => p.id);
  Object.assign(a, {
    age: 18 + rand() * 62,
    energy: 95,
    health: 100,
    thirst: rand() * 45,
    sleeping: false,
    resources: 10 + rand() * 40,
    loneliness: rand() * 60,
    boredom: rand() * 60,
    personality,
    known,
    beliefs: {},
    updates: [],
    memory: memory(),
    affect: {},
    needs: {},
    goals: [],
    plan: [],
    intention: null,
    traces: [],
    history: [],
    pending: null,
    lastReward: 0,
    contacts: 0,
    learning: {
      values: {},
      rate: 0.12 + 0.48 * personality.adaptability,
      total: 0,
      attempts: 0,
      successes: 0,
    },
  });
  motivate(a, 360);
}
export function believe(
  a,
  id,
  quality,
  safety,
  confidence,
  source,
  time,
  map = places,
) {
  const old = a.beliefs[id],
    alpha =
      source === "self" ? 1 : confidence * (old?.source === "self" ? 0.3 : 0.8);
  const blend = (x, y) => x * alpha + (y ?? 0.8) * (1 - alpha);
  const b = {
    quality: blend(quality, old?.quality),
    safety: blend(safety, old?.safety),
    confidence,
    source,
    time,
  };
  a.beliefs[id] = b;
  append(a.updates, { id, ...b }, 12);
  if (
    !a.known.includes(id) &&
    [2, 3].includes(map[id]?.type) &&
    a.known.length < 12
  )
    a.known.push(id);
}
export function perceive(a, minute, peers, local) {
  const here = a.goal.id,
    near = peers.filter((i) => i !== a.i).slice(0, 8);
  const perception = {
    minute,
    here,
    x: a.x,
    z: a.z,
    near,
    crowd: peers.length,
    quality: local,
    safety: unit(1 - peers.length / 65),
    message: a.message ?? null,
    events: a.memory.episodic.slice(-2).map((e) => e.event),
  };
  believe(a, here, local, perception.safety, 1, "self", minute);
  return perception;
}
export function motivate(a, minute) {
  const p = a.personality,
    h = (minute / 60) % 24,
    lonely = a.loneliness / 100,
    stress = unit((a.hunger + a.thirst + a.fatigue) / 220);
  const danger = 1 - (a.beliefs[a.goal.id]?.safety ?? 1);
  const f = (a.affect = {
    satisfaction: unit(0.5 + a.lastReward / 2 - stress * 0.2),
    anxiety: unit(stress * p.caution + danger * 0.2),
    fear: danger * (1 - p.risk),
    loneliness: lonely,
    stress,
    joy: unit(a.lastReward + 0.3 - lonely * 0.2),
    frustration: unit(-a.lastReward),
  });
  a.needs = {
    survival: 1 - a.health / 100,
    food: a.hunger / 100,
    water: a.thirst / 100,
    sleep: unit(a.fatigue / 130 + (h < 6 || h >= 22 ? 0.72 : 0)),
    rest: 1 - a.energy / 100,
    safety: unit(f.anxiety + f.fear),
    social: lonely * p.sociability,
    belonging: lonely / (1 + Object.keys(a.memory.social).length * 0.1),
    resources: unit(1 - a.resources / 45),
    achievement: unit((h >= 8 && h < 17 ? 0.75 : 0.05) + p.planning * 0.2),
    exploration: (a.boredom / 100) * p.curiosity,
  };
  a.goals = Object.keys(a.needs)
    .sort((x, y) => a.needs[y] - a.needs[x])
    .slice(0, 3);
}
export function options(a) {
  return a.known
    .map((id) => places[id])
    .filter((p) => p.type !== 2 || a.resources > 0)
    .map((p) => ({
      target: p.id,
      action: types[p.type],
      minutes: travel(a, p),
    }));
}

// Rolling one-day commitments survive multiple activity choices. Reassess feasibility on new evidence.
export function agenda(a, minute) {
  const old = a.agenda;
  const p = a.personality;
  const viable =
    old &&
    minute < old.deadline &&
    a.health >= 60 &&
    (old.action === "work"
      ? a.resources < old.threshold
      : old.action === "park"
        ? a.contacts < old.threshold
        : a.energy < old.threshold);
  if (viable) return old;
  const action =
    a.health < 60 || a.energy < 25
      ? "home"
      : a.resources < 20 + 20 * p.planning
        ? "work"
        : "park";
  const threshold =
    action === "work"
      ? 35 + 25 * p.planning
      : action === "home"
        ? 80
        : a.contacts + 1 + Math.floor(p.sociability * 5);
  return (a.agenda = {
    action,
    threshold,
    started: minute,
    deadline: minute + 1440,
  });
}
