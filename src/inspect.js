import { body } from "./model/health.js";
export function inspect(a) {
  return {
    Body: body(a),
    Personality: a.personality,
    Needs: a.needs,
    Affect: a.affect,
    Perception: a.memory.working,
    Beliefs: a.beliefs,
    Goals: a.goals,
    Intention: a.intention,
    Plan: a.plan,
    "Day plan": a.agenda ?? null,
    "Decision traces": a.traces.slice().reverse(),
    Episodes: a.memory.episodic.slice().reverse(),
    Semantic: a.memory.semantic,
    Relationships: a.memory.social,
    "Learning history": a.history,
  };
}
