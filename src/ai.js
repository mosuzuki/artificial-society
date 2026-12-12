import { append, remember } from "./model/memory.js";
import { believe } from "./model/cognition.js";

// Only serializable state goes into the world. Network access requires explicit attachment.
const runtime = new WeakMap();
export const defaults = {
  provider: "test",
  model: "local-test",
  version: "1",
  count: 5,
  interval: 120,
  trigger: "scheduled",
  tokens: 50000,
  calls: 100,
  timeout: 2000,
  cache: true,
  fallback: "learning",
  logging: true,
};
export const testProvider = {
  async decide(input) {
    const choice =
      input.actions.find((r) => r.action === "park") ?? input.actions[0];
    return {
      action: choice.action,
      target: choice.target,
      intention: choice.action,
      plan: [input.actions[0].target],
    };
  },
};
// Self-hosted deployments can implement this same-origin gateway. No browser credentials.
export const gateway = {
  async decide(input, { signal, model, version, maxTokens }) {
    const response = await fetch("/api/society/decide", {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, version, maxTokens, input }),
      signal,
    });
    if (!response.ok) throw Error("Gateway failed");
    return response.json();
  },
};
export function configure(w, options = {}, provider) {
  const config = { ...defaults, ...options };
  for (const key in options)
    if (!Object.hasOwn(defaults, key)) throw Error("Unknown setting");
  for (const key of ["count", "interval", "tokens", "calls", "timeout"])
    if (
      !Number.isSafeInteger(config[key]) ||
      config[key] < 0 ||
      config[key] > 1e8
    )
      throw RangeError("Invalid " + key);
  if (
    !config.interval ||
    !config.timeout ||
    !["utility", "learning"].includes(config.fallback) ||
    !["scheduled", "stress"].includes(config.trigger) ||
    !["test", "gateway", "custom", "replay"].includes(config.provider) ||
    !["model", "version"].every(
      (k) =>
        typeof config[k] === "string" && /^[\w./:-]{1,80}$/.test(config[k]),
    ) ||
    typeof config.logging !== "boolean" ||
    typeof config.cache !== "boolean"
  )
    throw Error("Invalid AI settings");
  const selected = provider ?? { test: testProvider, gateway }[config.provider];
  if (config.provider !== "replay" && typeof selected?.decide !== "function")
    throw Error("Provider not attached");
  w.ai = {
    config,
    logs: [],
    ready: {},
    last: {},
    calls: 0,
    tokens: 0,
    applied: 0,
    hits: 0,
    failures: 0,
    elapsed: 0,
    errors: [],
    replay: [],
    dropped: 0,
  };
  runtime.set(w, { provider: selected, busy: new Set(), cache: new Map() });
}
export function status(w) {
  if (!w.ai) return "Off";
  const rt = runtime.get(w);
  return w.ai.config.provider === "replay"
    ? "Replay"
    : !rt
      ? "Detached · fallback"
      : rt.busy.size
        ? "Pending · " + rt.busy.size
        : w.ai.errors.length
          ? "Check errors"
          : w.ai.calls
            ? "Responding"
            : "Ready";
}
export function inputFor(s) {
  const {
    id,
    personality,
    body,
    perception,
    needs,
    affect,
    goals,
    beliefs,
    recalled,
    actions,
    previous,
    agenda,
  } = s;
  return structuredClone({
    id,
    personality,
    body,
    perception,
    needs,
    affect,
    goals,
    beliefs,
    recalled,
    actions,
    previous,
    agenda,
    constraints: {
      speed: body.speed,
      resources: body.resources,
      stationary: true,
    },
  });
}
export function validate(output, input) {
  const allowed = [
    "action",
    "target",
    "intention",
    "plan",
    "belief",
    "memory",
    "message",
  ];
  const has = (id) => input.actions.some((a) => a.target === id);
  const known = (id) =>
    Number.isInteger(id) && Object.hasOwn(input.beliefs, id);
  const valid = (x) => Number.isFinite(x) && x >= 0 && x <= 1;
  if (
    !output ||
    Object.getPrototypeOf(output) !== Object.prototype ||
    Object.keys(output).some((k) => !allowed.includes(k)) ||
    !input.actions.some(
      (a) => a.action === output.action && a.target === output.target,
    ) ||
    ("intention" in output && output.intention !== output.action) ||
    ("plan" in output &&
      (!Array.isArray(output.plan) ||
        output.plan.length > 3 ||
        !output.plan.every(has))) ||
    ("belief" in output &&
      (!output.belief ||
        !known(output.belief.id) ||
        !valid(output.belief.quality) ||
        Object.keys(output.belief).some(
          (k) => !["id", "quality"].includes(k),
        ))) ||
    ("memory" in output &&
      !input.recalled.some((e) => e.id === output.memory)) ||
    ("message" in output && !known(output.message))
  )
    throw Error("Invalid proposal");
  return structuredClone(output);
}
function report(ai, id, minute, reason) {
  ai.failures++;
  append(ai.errors, { minute, id, reason }, 30);
}
function log(ai, entry) {
  if (!ai.config.logging) return;
  if (ai.logs.length >= 256) ai.dropped++;
  append(ai.logs, entry, 256);
}
async function request(ai, rt, input, minute) {
  const c = ai.config,
    id = input.id,
    start = performance.now(),
    controller = new AbortController();
  let timer;
  rt.busy.add(id);
  ai.last[id] = minute;
  try {
    const key = JSON.stringify(input);
    let proposal = c.cache && rt.cache.get(key);
    if (proposal) ai.hits++;
    else {
      const estimate = Math.ceil(key.length / 4) + 256;
      if (ai.tokens + estimate > c.tokens || ai.calls >= c.calls) {
        ai.skipped = (ai.skipped ?? 0) + 1;
        return;
      }
      ai.calls++;
      ai.tokens += estimate;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(Error("Timeout"));
        }, c.timeout);
      });
      const raw = await Promise.race([
        timeout,
        rt.provider.decide(structuredClone(input), {
          signal: controller.signal,
          model: c.model,
          version: c.version,
          maxTokens: 256,
        }),
      ]);
      proposal = validate(raw, input);
      if (c.cache) {
        if (rt.cache.size >= 64) rt.cache.delete(rt.cache.keys().next().value);
        rt.cache.set(key, proposal);
      }
    }
    ai.ready[id] = { output: proposal, requested: minute };
    log(ai, {
      kind: "response",
      minute,
      id,
      input,
      output: proposal,
      model: c.model,
      version: c.version,
      at: new Date().toISOString(),
    });
  } catch (e) {
    report(
      ai,
      id,
      minute,
      controller.signal.aborted
        ? "Timeout"
        : e?.message === "Invalid proposal"
          ? "Invalid proposal"
          : "Provider unavailable",
    );
  } finally {
    clearTimeout(timer);
    ai.elapsed += performance.now() - start;
    rt.busy.delete(id);
  }
}
export function advice(w, a, state) {
  const ai = w.ai;
  if (!ai || a.i >= ai.config.count) return null;
  const { config: c } = ai,
    rt = runtime.get(w);
  const minute = w.minute,
    id = a.i;
  const saved =
    c.provider === "replay"
      ? ai.replay.find((e) => e.id === id && e.minute === minute)
      : ai.ready[id];
  delete ai.ready[id];
  if (
    c.provider !== "replay" &&
    rt &&
    !rt.busy.has(id) &&
    minute - (ai.last[id] ?? -Infinity) >= c.interval &&
    (c.trigger === "scheduled" || a.affect.stress >= 0.5)
  ) {
    void request(ai, rt, inputFor(state), minute);
  }
  if (!saved) return null;
  try {
    const output = validate(saved.output, inputFor(state));
    ai.applied++;
    log(ai, {
      kind: "applied",
      minute,
      id,
      output,
      requested: saved.requested,
    });
    return output;
  } catch {
    report(ai, id, minute, "No longer available");
    return null;
  }
}
export function suggestions(w, a, state, proposal) {
  if (!proposal) return;
  if (proposal.belief) {
    const { id, quality } = proposal.belief;
    believe(a, id, quality, a.beliefs[id].safety, 0.25, "inference", w.minute);
  }
  if (proposal.memory != null)
    remember(a, w.minute, w.config.memory, {
      event: "reflection",
      source: "inference",
      outcome: proposal.memory,
      confidence: 0.25,
    });
  if (proposal.message != null) a.broadcast = proposal.message;
}
export function replay(w, tape) {
  if (tape.dropped || !tape.config.logging)
    throw Error("Incomplete AI recording");
  configure(w, { ...tape.config, provider: "replay" });
  w.ai.replay = structuredClone(tape.logs.filter((e) => e.kind === "applied"));
}
