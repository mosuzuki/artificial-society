// Unordered pairs stationary at the same destination at this tick boundary.
export function coPresence(agents) {
  const occupancy = new Map();
  let pairs = 0;
  for (const a of agents) {
    if (a.away || a.route.length || a.mode === "dead") continue;
    const n = occupancy.get(a.goal.id) ?? 0;
    pairs += n;
    occupancy.set(a.goal.id, n + 1);
  }
  return pairs;
}

import { recordInteraction } from "./contact.js";
import { append, remember, unit } from "./memory.js";
import { believe } from "./cognition.js";
export const events = [
  "encounter",
  "conversation",
  "information",
  "cooperation",
  "competition",
  "exchange",
];
function relation(a, b, now, origin = "formed") {
  return (a.memory.social[b.i] ??= {
    origin,
    first: now,
    last: now,
    count: 0,
    trust: a.personality.trust,
    closeness: 0,
    strength: 0,
    cooperations: 0,
    competitions: 0,
  });
}
export function seedTies(w) {
  const first = new Map();
  for (const a of w.agents) {
    const b = first.get(a.household ?? a.home.id);
    if (!b) {
      first.set(a.household ?? a.home.id, a);
      continue;
    }
    if (!Object.keys(b.memory.social).length) {
      relation(a, b, w.minute, "initial");
      relation(b, a, w.minute, "initial");
    }
  }
}
function send(a, b, w) {
  const id = a.broadcast ?? a.message?.id ?? a.goal.id;
  const belief = a.beliefs[id];
  if (!belief) return null;
  const confidence = belief.confidence * relation(b, a, w.minute).trust;
  const message = {
    id,
    quality: belief.quality,
    safety: belief.safety,
    from: a.i,
    origin: a.message?.id === id ? a.message.origin : a.i,
    confidence,
    minute: w.minute,
  };
  if (confidence > 0.12) {
    b.message = message;
    believe(
      b,
      id,
      message.quality,
      message.safety,
      confidence,
      a.i,
      w.minute,
      w.island?.places,
    );
  }
  a.broadcast = null;
  return message;
}
export function interact(a, b, w, kind) {
  const now = w.minute;
  const affinity = (a.personality.cooperation + b.personality.cooperation) / 2;
  const message = kind === "information" ? send(a, b, w) : null;
  const amount =
    kind === "exchange" ? Math.min(1, a.resources, 100 - b.resources) : 0;
  a.resources -= amount;
  b.resources += amount;
  const effect =
    kind === "competition"
      ? -0.22
      : kind === "cooperation"
        ? 0.16
        : kind === "encounter"
          ? 0.01
          : 0.08;
  for (const [x, y] of [
    [a, b],
    [b, a],
  ]) {
    const tie = relation(x, y, now);
    tie.count++;
    tie.last = now;
    tie.trust = unit(tie.trust + effect * (0.5 + affinity));
    tie.closeness = unit(tie.closeness + 0.08 + effect * 0.25);
    tie.strength = tie.closeness * tie.trust;
    tie.cooperations += Number(kind === "cooperation");
    tie.competitions += Number(kind === "competition");
    x.loneliness = Math.max(0, x.loneliness - (kind === "encounter" ? 1 : 9));
    if (kind === "cooperation") x.energy = Math.min(100, x.energy + 2);
    if (kind === "competition") x.energy = Math.max(0, x.energy - 2);
    if (w.air && kind !== "encounter") {
      x.socialUntil = now + 15;
      x.socialPartner = y.i;
    }
    x.contacts++;
    remember(x, now, w.config.memory, {
      event: kind,
      agents: [y.i],
      outcome: effect,
      emotionalSignificance: effect,
      importance: 0.3 + Math.abs(effect),
      source: y.i,
    });
  }
  w.socialCounts[kind]++;
  recordInteraction(w, a, b, kind);
  append(
    w.interactions,
    {
      minute: now,
      location: a.goal.id,
      from: a.i,
      to: b.i,
      kind,
      amount,
      message,
    },
    w.config.events,
  );
}
export function socialize(w, occupied) {
  const rand = w.random.rand;
  if (w.tick % 240 === 0)
    for (const a of w.agents) {
      if (a.away || a.mode === "dead") continue;
      for (const [id, r] of Object.entries(a.memory.social)) {
        const gap = w.minute - r.last;
        if (gap > 240) {
          r.closeness *= 0.85;
          r.strength = r.closeness * r.trust;
        }
        if (gap > w.config.tieLifetime) {
          delete a.memory.social[id];
          w.lost++;
          append(
            w.interactions,
            { minute: w.minute, kind: "lost", from: a.i, to: +id },
            w.config.events,
          );
        }
      }
    }
  for (const ids of occupied) {
    if (!ids || ids.length < 2) continue;
    // Randomized matching without replacement, at most one contact per interval.
    for (let n = ids.length - 1; n > 0; n--) {
      const j = Math.floor(rand() * (n + 1));
      [ids[n], ids[j]] = [ids[j], ids[n]];
    }
    for (let i = 1; i < ids.length; i += 2) {
      const a = w.agents[ids[i - 1]],
        b = w.agents[ids[i]];
      if (
        a.sleeping ||
        b.sleeping ||
        rand() > w.config.contact * (0.3 + 0.35 * (a.social + b.social))
      )
        continue;
      const r = rand(),
        coop = (a.personality.cooperation + b.personality.cooperation) / 2;
      const kind =
        a.broadcast != null
          ? "information"
          : r < 0.2
            ? "encounter"
            : r < 0.4
              ? "conversation"
              : r < 0.6 && Object.keys(a.beliefs).length
                ? "information"
                : r < 0.72
                  ? "exchange"
                  : rand() < coop
                    ? "cooperation"
                    : "competition";
      interact(a, b, w, kind);
    }
  }
}
export function communities(agents) {
  const seen = new Set(),
    groups = [];
  for (const a of agents) {
    if (seen.has(a.i) || a.mode === "dead") continue;
    const members = [a.i];
    seen.add(a.i);
    for (const i of members)
      for (const [id, tie] of Object.entries(agents[i].memory.social)) {
        if (
          !seen.has(+id) &&
          agents[id].mode !== "dead" &&
          tie.strength >= 0.15 &&
          agents[id].memory.social[i]?.strength >= 0.15
        ) {
          seen.add(+id);
          members.push(+id);
        }
      }
    if (members.length > 1) groups.push(members);
  }
  return groups;
}
