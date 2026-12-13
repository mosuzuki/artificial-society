import { compare } from "./scenarios.js";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({
      result: compare(data.spec, data.arms, data.repeats, (n) =>
        self.postMessage({ n }),
      ),
    });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
