import { groups, types, route } from "./space.js";
export function decide(a, minute, { rand, pick }) {
  const hour = (minute % 1440) / 60;
  if (minute >= a.next && !a.route.length) {
    let scores = [
      (hour < 6 || hour > 21 ? 95 : 5) + a.fatigue * 0.7,
      hour >= 8 && hour < 17 ? 85 : 0,
      a.hunger * 1.3,
      35 * a.social + (hour > 17 && hour < 21 ? 30 : 0),
    ].map((s) => s + rand() * 18);
    let k = scores.indexOf(Math.max(...scores)),
      p = k === 0 ? a.home : k === 1 ? a.work : pick(groups[k]);
    a.act = types[k];
    a.next = minute + 25 + rand() * 60;
    if (p !== a.goal) {
      a.route = route(a, p);
      a.goal = p;
    }
  }
}
