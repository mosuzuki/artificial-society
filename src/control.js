import { $, pair, esc } from "./panels.js";
import { configure, defaults, status } from "./ai.js";
export function sync(w) {
  $("policy").value = w.config.policy;
  for (const [key, value] of Object.entries(defaults)) {
    const field = $("ai-" + key),
      v = w.ai?.config[key] ?? value;
    if (typeof value === "boolean") field.checked = v;
    else field.value = v;
  }
}
export function control(current, download) {
  sync(current());
  $("settings").onsubmit = (e) => {
    e.preventDefault();
    const w = current(),
      config = {};
    for (const [k, v] of Object.entries(defaults)) {
      const field = $("ai-" + k);
      config[k] =
        typeof v === "boolean"
          ? field.checked
          : typeof v === "number"
            ? +field.value
            : field.value;
    }
    try {
      const policy = $("policy").value;
      if (["llm", "hybrid"].includes(policy)) configure(w, config);
      else delete w.ai;
      w.config.policy = policy;
      w.meta.changes.push({
        tick: w.tick,
        conditions: { policy, ai: w.ai?.config ?? null },
      });
      $("notice").textContent = "Applied at tick " + w.tick;
      showControl(w);
    } catch (e) {
      $("notice").textContent = e.message;
    }
  };
  $("tape").onclick = () => {
    if (current().ai) download(current().ai, "provider.json");
  };
}
export function showControl(w) {
  const ai = w.ai;
  $("tape").disabled = !ai;
  $("usage").innerHTML =
    pair("World policy", w.config.policy) +
    pair("Provider", status(w)) +
    (ai
      ? pair("Calls", ai.calls + " / " + ai.config.calls) +
        pair("Applied", ai.applied) +
        pair("Estimated tokens", ai.tokens + " / " + ai.config.tokens) +
        pair("Total wait", Math.round(ai.elapsed) + " ms") +
        pair("Cache hits", ai.hits) +
        pair("Budget skips", ai.skipped ?? 0) +
        pair("Errors", ai.failures) +
        pair("Log entries dropped", ai.dropped) +
        ai.errors
          .slice(-5)
          .map(
            (e) =>
              "<p>" +
              esc(e.minute + " · #" + (e.id + 1) + " · " + e.reason) +
              "</p>",
          )
          .join("")
      : "");
}
