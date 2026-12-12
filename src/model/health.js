export function updateNeeds(a, dt) {
  a.hunger = Math.min(100, a.hunger + dt * 0.14);
  a.fatigue = Math.max(
    0,
    Math.min(
      100,
      a.fatigue + dt * (a.act === "home" && !a.route.length ? -0.18 : 0.07),
    ),
  );
  if (a.act === "shop" && !a.route.length)
    a.hunger = Math.max(0, a.hunger - dt * 2);
}
