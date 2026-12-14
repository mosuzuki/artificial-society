import { replicate } from "./health-research.js";
self.onmessage = ({ data: { cp, settings } }) => {
  try {
    self.postMessage({
      result: replicate(
        cp,
        settings,
        (n) => self.postMessage({ n }),
        (day) => self.postMessage({ day }),
      ),
    });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
