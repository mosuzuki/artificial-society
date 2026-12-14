import { healthTable, replicate } from "./health-research.js";
import { surveillance, summary, daily } from "./model/surveillance.js";
import { fork, intervene, result, difference } from "./experiment.js";
import { snapshot } from "./statistics.js";
import { observe, evaluateEstimate } from "./observation.js";
import { csv } from "./data.js";

// Expose only the returned capability, never a model reference or executable string.
export function scientist(world, { truth = false } = {}) {
  const worlds = new Map([["root", world]]),
    points = new Map();
  const get = (map, key) => {
    if (!map.has(key)) throw Error("Unknown ID");
    return map.get(key);
  };
  const name = (map, key) => {
    if (
      typeof key !== "string" ||
      !/^[-\w]{1,48}$/.test(key) ||
      map.has(key) ||
      map.size >= 8
    )
      throw Error("Invalid ID or limit reached");
    return key;
  };
  return (command) => {
    const {
      op,
      id = "root",
      key,
      changes = {},
      steps,
      other,
      estimate,
      stride,
      seed,
      format,
    } = structuredClone(command);
    const w = get(worlds, id);
    switch (op) {
      case "surveillance":
        return surveillance(w);
      case "evaluateHealth": {
        if (!truth || !w.epidemic) throw Error("Truth disabled");
        const x = summary(w),
          scores = {};
        for (const [name, value] of Object.entries(estimate)) {
          if (
            ![
              "ever",
              "infections",
              "dead",
              "current",
              "symptomatic",
              "severe",
              "immune",
              "inpatients",
            ].includes(name) ||
            !Number.isFinite(value)
          )
            throw Error("Invalid health estimate");
          scores[name] = {
            estimate: value,
            truth: x[name],
            absoluteError: Math.abs(value - x[name]),
          };
        }
        return scores;
      }
      case "burden":
        if (!truth) throw Error("Truth disabled");
        return { summary: summary(w), curve: daily(w) };
      case "healthTable":
        if (!truth) throw Error("Truth disabled");
        return healthTable(w, command.table);
      case "replicate":
        if (
          !truth ||
          !w.epidemic ||
          !Number.isInteger(command.runs) ||
          command.runs > 10 ||
          !Number.isInteger(steps) ||
          steps > 365 * 2880
        )
          throw Error(
            "Requires authorized health checkpoint and bounded repeats",
          );
        return replicate(snapshot(w), { runs: command.runs, steps });
      case "observe":
        return observe(w, stride);
      case "state":
        return truth ? snapshot(w) : { id, tick: w.tick, minute: w.minute };
      case "checkpoint":
        points.set(name(points, key), snapshot(w, key));
        return key;
      case "fork":
        worlds.set(
          name(worlds, key),
          fork(get(points, other), key, changes, seed),
        );
        return key;
      case "set":
        if (id === "root") throw Error("Branch first");
        intervene(w, changes);
        return true;
      case "run":
        if (
          id === "root" ||
          !Number.isInteger(steps) ||
          steps < 1 ||
          steps > 10000
        )
          throw Error("Invalid run");
        w.run(steps);
        return w.tick;
      case "results":
        if (w.epidemic && !truth) return observe(w, stride);
        return result(w, { health: truth });
      case "compare":
        if (!truth && (w.epidemic || get(worlds, other).epidemic))
          throw Error("Use surveillance for both worlds");
        return difference(
          result(w, { health: truth }),
          result(get(worlds, other), { health: truth }),
        );
      case "evaluate":
        if (w.epidemic && !truth) throw Error("Truth disabled");
        return evaluateEstimate(w, estimate);
      case "export":
        if (!truth) throw Error("Research export disabled");
        return format === "csv" ? csv(w) : snapshot(w);
      default:
        throw Error("Unsupported command");
    }
  };
}
