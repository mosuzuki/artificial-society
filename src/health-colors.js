export const colors = {
  H: 0xb064ff,
  S: 0x459fff,
  E: 0xffda43,
  I: 0xff414f,
  R: 0x31da88,
  D: 0x9da7af,
};
export function statusColor(a) {
  return colors[
    a.mode === "dead"
      ? "D"
      : a.disease?.admitted
        ? "H"
        : (a.disease?.infection ?? "S")
  ];
}
