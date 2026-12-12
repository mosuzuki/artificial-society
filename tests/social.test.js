import test from "node:test";
import assert from "node:assert/strict";
import { Simulation } from "../src/model/engine.js";
import { interact, communities } from "../src/model/social.js";
import { groups } from "../src/model/space.js";
test("3 shop supply shock compared to no bandit and unchanged world", () => {
  const run = (policy, shock) => {
    const w = new Simulation({
      island: false,
      population: 120,
      seed: 42,
      config: { policy, contact: 0, history: 96 },
    }).run(1440);
    const changed = groups[2].filter((_, i) => i % 2 === 0).map((p) => p.id);
    if (shock) for (const id of changed) w.environment[id] = 0;
    w.run(4320);
    const rows = w.agents
      .flatMap((a) => a.history)
      .filter((h) => h.minute > 1080 && h.action === "shop");
    const hits = rows.filter((h) => changed.includes(h.target));
    return {
      policy,
      shock,
      visits: rows.length,
      affected: hits.length,
      share: hits.length / rows.length,
      negative: hits.filter((h) => h.after < h.before).length,
      choices: w.agents.map((a) => a.goal.id),
    };
  };
  const results = [
    run("learning", true),
    run("utility", true),
    run("learning", false),
  ];
  console.log(results.map(({ choices, ...x }) => x));
  const [learn, utility, normal] = results;
  assert.ok(learn.negative > 0);
  assert.equal(utility.negative, 0);
  assert.ok(learn.share < normal.share);
  assert.notDeepEqual(learn.choices, utility.choices);
});
test("4 repeated contacts form ties and information is relayed", () => {
  const w = new Simulation({ island: false, population: 3 }),
    [a, b, c] = w.agents;
  for (const x of w.agents) {
    x.goal = a.home;
    x.memory.social = {};
    x.personality.trust = 0.7;
  }
  a.beliefs[a.home.id] = { quality: 0.2, confidence: 1, safety: 0.9 };
  interact(a, b, w, "encounter");
  const tie = a.memory.social[b.i],
    initial = tie.trust;
  for (let i = 0; i < 4; i++) interact(a, b, w, "cooperation");
  assert.ok(tie.trust > initial);
  assert.equal(communities(w.agents).length, 1);
  interact(a, b, w, "information");
  interact(b, c, w, "information");
  assert.equal(c.message.origin, a.i);
  assert.ok(c.message.confidence < b.message.confidence);
  console.log({
    initial,
    trust: tie.trust,
    count: tie.count,
    forwarded: c.message.confidence,
  });
  assert.equal(tie.origin, "formed");
});
