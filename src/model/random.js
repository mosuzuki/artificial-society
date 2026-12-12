export function randomStream(initial) {
  let seed = initial;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function pick(a) {
    return a[Math.floor(rand() * a.length)];
  }
  return { rand, pick, state: () => seed };
}
