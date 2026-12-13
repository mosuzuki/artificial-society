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

const bound = (v) => Math.max(0, Math.min(100, v));
export function metabolism(a, dt, minute, quality) {
  const still = !a.route.length,
    home = still && a.act === "home",
    hour = (minute / 60) % 24;
  a.sleeping = home && (hour < 6 || hour >= 22 || a.fatigue > 75);
  const care = a.disease?.admitted;
  const food = still && a.act === "shop" && a.resources > 0 ? quality : 0;
  a.age += dt / 525600;
  a.hunger = bound(a.hunger + dt * (0.14 - 2 * food));
  a.thirst = bound(a.thirst + dt * (0.18 - (home ? 1 : food * 2)));
  a.fatigue = bound(
    a.fatigue + dt * (a.sleeping ? -0.32 : home ? -0.18 : still ? 0.055 : 0.09),
  );
  a.energy = bound(a.energy + dt * (home ? 0.22 : still ? -0.035 : -0.12));
  a.health = bound(
    a.health +
      dt * (Math.max(a.hunger, a.thirst, a.fatigue) > 90 ? -0.08 : 0.015),
  );
  a.resources = bound(
    a.resources + dt * (still && a.act === "work" ? 0.19 : -food * 0.05),
  );
  if (care) {
    a.hunger = bound(a.hunger - dt * 0.2);
    a.thirst = bound(a.thirst - dt * 0.25);
    a.fatigue = bound(a.fatigue - dt * 0.2);
    a.energy = bound(a.energy + dt * 0.15);
  }
  if (a.disease && a.disease.clinical !== "none") {
    a.health = bound(a.health - dt * 0.035);
    a.energy = bound(a.energy - dt * 0.05);
  }
  a.loneliness = bound(a.loneliness + dt * 0.045);
  a.boredom = bound(
    a.boredom + dt * (still && a.act === "park" ? -0.7 : 0.035),
  );
}
export function body(a) {
  const {
    hunger,
    fatigue,
    energy,
    health,
    age,
    thirst,
    sleeping,
    resources,
    loneliness,
    boredom,
    speed,
  } = a;
  return {
    hunger,
    fatigue,
    energy,
    health,
    age,
    thirst,
    sleeping,
    resources,
    loneliness,
    boredom,
    speed,
  };
}
