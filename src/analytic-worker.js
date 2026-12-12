import { network } from "./analysis.js";
self.onmessage = ({ data }) =>
  self.postMessage(network(data.n, data.edges, data.weight));
