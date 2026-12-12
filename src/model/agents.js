import { groups } from "./space.js";
export function residents(population, minute, { rand, pick }) {
  return Array.from({ length: population }, (_, i) => {
    let home = pick(groups[0]),
      work = pick(groups[1]);
    return {
      i,
      y: 0,
      home,
      work,
      x: home.doorX + (rand() - 0.5) * 4,
      z: home.doorZ,
      hunger: rand() * 50,
      fatigue: rand() * 30,
      social: rand(),
      speed: 0.7 + rand() * 0.7,
      goal: home,
      act: "home",
      next: minute + rand() * 30,
      route: [],
    };
  });
}
