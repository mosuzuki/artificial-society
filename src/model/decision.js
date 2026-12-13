import { restrict } from "./interventions.js";
import { perceived } from "./care.js";
import { alternatives, depart } from "./mobility.js";
import { advice, suggestions } from "../ai.js";
import { context } from "./learning.js";
import { places, route } from "./space.js";
import { append, retrieve } from "./memory.js";
import { body } from "./health.js";
import { perceive, motivate, options, agenda } from "./cognition.js";

const highest = (rows, key) =>
  rows.reduce((x, y) => (x[key] >= y[key] ? x : y));
export const policies = {
  utility: (rows) => highest(rows, "utility"),
  rule: (rows, s) =>
    rows.find(
      (r) =>
        r.action ===
        (s.body.hunger > 60
          ? "shop"
          : s.body.fatigue > 50
            ? "home"
            : s.needs.achievement > 0.5
              ? "work"
              : "park"),
    ) ?? rows[0],
  llm: (rows, state, proposal) =>
    rows.find((r) => r.target === proposal.target),
  hybrid: (rows, state, proposal) => {
    for (const r of rows) {
      r.bonus = r.target === proposal.target ? 25 : 0;
      r.score += r.bonus;
    }
    return highest(rows, "score");
  },
  learning: (rows) => highest(rows, "score"),
};
export function evaluate(s) {
  const { personality: p, needs: n, affect: f, perception: v } = s;
  const hour = (v.minute % 1440) / 60;
  const drive = {
    home:
      75 * n.sleep +
      45 * n.rest +
      42 * n.water +
      35 * n.safety +
      25 * n.survival +
      12 * f.stress,
    work:
      55 * n.achievement +
      28 * n.resources +
      12 * p.planning -
      12 * f.frustration,
    shop: 105 * n.food + 47 * n.water + 25 * n.survival - 10 * n.resources,
    park:
      43 * n.social +
      16 * n.belonging +
      37 * n.exploration +
      15 * p.sociability +
      10 * f.loneliness +
      8 * f.joy +
      (hour >= 17 && hour < 21 ? 16 : 0),
  };
  return s.actions.map(
    ({ target, action, minutes, mobility, load, incentive, clinic }, i) => {
      const b = s.beliefs[target],
        experience = s.knowledge[target]?.summary;
      const components = {
        drive: drive[action],
        delay: -minutes * (0.18 - 0.12 * p.patience + 0.04 * n.rest),
        risk:
          -(1 - b?.safety || 0) *
          (10 + 20 * p.caution + 15 * f.fear + 8 * f.anxiety - 8 * p.risk),
        availability: ((b?.quality ?? 1) - 1) * 40,
        recall:
          24 *
          s.recalled
            .filter((e) => e.location === target)
            .reduce((sum, e) => sum + e.weight * e.emotionalSignificance, 0),
        knowledge: experience
          ? 10 * experience.value - 0.12 * experience.density
          : 0,
        ties:
          target === v.here
            ? s.affinity * (p.sociability + p.cooperation) * 4
            : 0,
        novelty: b ? 0 : 10 * p.curiosity,
        commitment: s.previous[0] === target ? 10 * p.planning : 0,
        inertia: target === v.here ? 6 * f.satisfaction : 0,
        agenda:
          action === s.agenda.action
            ? 16 * p.planning * Math.min(1, (v.minute - s.agenda.started) / 720)
            : 0,
        variation: s.noise[i],
      };
      const signals = v.healthSignals;
      if (signals && signals.symptoms !== "none") {
        const severity = { mild: 1, moderate: 2, severe: 3, critical: 4 }[
          signals.symptoms
        ];
        components.illness =
          clinic && (signals.test === "unknown" || severity >= 3)
            ? severity * (55 + 60 * p.caution)
            : action === "home"
              ? severity * 48
              : action === "work"
                ? -severity * 60
                : -severity * 12;
      }
      if (mobility)
        Object.assign(components, {
          service: incentive,
          crowding: -load * 20 * p.caution,
          fare: -mobility.fare * (1 + 4 * n.resources),
          transport:
            -0.25 *
            (mobility.mode === "bus" ? mobility.busCost : mobility.walkCost),
        });
      for (const k in components) if (components[k] === 0) components[k] = 0;
      const utility = Object.values(components).reduce((x, y) => x + y, 0);
      return { target, action, minutes, components, utility, score: utility };
    },
  );
}
export function decide(a, w, peers) {
  const { minute, config: c, random } = w;
  const perception = perceive(a, minute, peers, w.environment[a.goal.id]);
  if (a.disease) perception.healthSignals = perceived(a);
  const actions = w.island ? restrict(w, a, alternatives(w, a)) : options(a),
    recalled = retrieve(a.memory, a.known, minute, c.memory);
  motivate(a, minute);
  const state = {
    id: a.i,
    personality: a.personality,
    body: body(a),
    perception,
    needs: a.needs,
    affect: a.affect,
    goals: a.goals,
    beliefs: { ...a.beliefs },
    knowledge: Object.fromEntries(
      Object.entries(a.memory.semantic).map(([id, s]) => [
        id,
        { summary: s.summary },
      ]),
    ),
    affinity: perception.near.reduce(
      (v, i) => v + (a.memory.social[i]?.trust ?? 0),
      0,
    ),
    previous: a.plan,
    agenda: agenda(a, minute),
    recalled,
    actions,
    noise: actions.map(() => random.rand() * 6),
  };
  if (a.restriction?.minute === minute) state.restriction = a.restriction;
  const rows = evaluate(state);
  const phase = context(minute);
  for (const row of rows) {
    row.estimate = a.learning.values[phase + "-" + row.target] ?? 0;
    row.score = row.utility + 32 * row.estimate;
  }
  const requested = a.policy ?? c.policy;
  const high = requested === "llm" || requested === "hybrid";
  const proposal = high ? advice(w, a, state) : null;
  const policy =
    high && !proposal ? (w.ai?.config.fallback ?? "learning") : requested;
  const choice = policies[policy](rows, state, proposal);
  suggestions(w, a, state, proposal);
  const { target, action, minutes } = choice;
  const follow = rows
    .filter((r) => r.target !== target)
    .sort((x, y) => y.utility - x.utility);
  a.plan =
    proposal?.plan ??
    follow
      .slice(0, 1 + Math.round(a.personality.planning))
      .map((r) => r.target);
  a.intention = {
    action,
    target,
    since: minute,
    until: minute + minutes + 25 + random.rand() * 60,
  };
  a.next = a.intention.until;
  a.memory.working = { perception, recall: recalled.map((e) => e.id) };
  append(
    a.traces,
    {
      minute,
      requested,
      policy,
      proposal,
      state,
      rows,
      selected: target,
      plan: a.plan,
    },
    c.traces,
  );
  a.pending = {
    minute,
    context: phase,
    learn: policy === "learning" || policy === "hybrid",
    body: state.body,
    contacts: a.contacts,
    needs: a.needs,
    plan: a.plan,
  };
  a.act = action;
  if (w.island) {
    depart(
      w,
      a,
      actions.find((x) => x.target === target),
    );
    return;
  }
  if (places[target] !== a.goal) {
    a.route = route(a, places[target]);
    a.goal = places[target];
  }
}
