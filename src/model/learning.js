import { append, remember, unit } from "./memory.js";
export const weights = {
  relief: 1,
  energy: 0.2,
  safety: 0.3,
  resources: 0.45,
  social: 0.18,
  success: 0.45,
  time: 0.16,
  future: 0.1,
};
export function context(minute) {
  return Math.floor((minute % 1440) / 480);
}
export function settle(a, w, crowd) {
  const p = a.pending;
  if (!p) return;
  const b = p.body,
    id = a.goal.id,
    quality = w.environment[id];
  const success = quality > 0.2 && (a.act !== "shop" || a.hunger < b.hunger);
  const terms = {
    relief:
      (b.hunger - a.hunger + b.thirst - a.thirst + b.fatigue - a.fatigue) / 100,
    energy: (a.energy - b.energy) / 100,
    safety:
      (a.health - b.health) / 100 - unit(crowd / 65) * a.personality.caution,
    resources: (a.resources - b.resources) / 10,
    social: Math.min(3, a.contacts - p.contacts) * a.personality.sociability,
    success: success ? quality : -1,
    time: (-(w.minute - p.minute) * (1 - a.personality.patience)) / 100,
    future: ((a.energy + a.resources - 100) * a.personality.planning) / 100,
  };
  const reward = Math.max(
    -1,
    Math.min(
      1,
      Object.entries(terms).reduce(
        (s, [k, v]) => s + v * w.config.reward[k],
        0,
      ),
    ),
  );
  const l = a.learning,
    key = p.context + "-" + id,
    before = l.values[key] ?? 0;
  const after = p.learn ? before + l.rate * (reward - before) : before;
  if (p.learn) l.values[key] = after;
  l.total += reward;
  l.attempts++;
  l.successes += Number(success);
  a.lastReward = reward;
  const episode = remember(a, w.minute, w.config.memory, {
    event: "experience",
    outcome: reward,
    importance: 0.45 + Math.abs(reward) * 0.55,
    emotionalSignificance: reward,
    crowd,
  });
  append(
    a.history,
    {
      minute: w.minute,
      action: a.act,
      target: id,
      quality,
      success,
      reward,
      terms,
      before,
      after,
      key,
      learn: p.learn,
      cumulative: l.total,
      episode: episode.id,
      needs: p.needs,
      plan: p.plan,
      memories: a.memory.serial,
      beliefCount: Object.keys(a.beliefs).length,
    },
    w.config.history,
  );
  a.pending = null;
}
