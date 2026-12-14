import { trial } from "./experiment.js";
self.onmessage = ({ data: { checkpoint, changes, steps, repeats, arm } }) => {
  try {
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 10)
      throw Error("Invalid repeats");
    const results = [];
    for (let i = 0; i < repeats; i++) {
      results.push(
        trial(checkpoint, changes, steps, i, arm, (day) =>
          self.postMessage({ day }),
        ),
      );
      self.postMessage({ done: i + 1 });
    }
    self.postMessage({ results });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
