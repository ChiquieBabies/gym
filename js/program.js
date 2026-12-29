// Placeholder weekly program. Replace with the real split later (Settings page).
// Day numbers follow JavaScript: 0 = Sunday ... 6 = Saturday.
export const DEFAULT_SETS = 4;
export const DEFAULT_REPS = 8;
export const DEFAULT_REST_SECONDS = 90;

const ex = (name, sets, reps) => ({ name, sets: sets ?? null, reps: reps ?? null });

export const PROGRAM = {
  1: { split: 'Chest / Triceps', exercises: [
    ex('Bench Press'), ex('Incline Dumbbell Press'), ex('Cable Fly'),
    ex('Tricep Pushdown'), ex('Overhead Tricep Extension') ] },
  2: { split: 'Back / Biceps', exercises: [
    ex('Lat Pulldown'), ex('Barbell Row'), ex('Seated Cable Row'),
    ex('Barbell Curl'), ex('Hammer Curl') ] },
  3: { split: 'Legs', exercises: [
    ex('Squat'), ex('Romanian Deadlift'), ex('Leg Press'),
    ex('Leg Curl'), ex('Calf Raise') ] },
  4: { split: 'Shoulders', exercises: [
    ex('Overhead Press'), ex('Lateral Raise'), ex('Rear Delt Fly'), ex('Shrugs') ] },
  5: { split: 'Arms', exercises: [
    ex('EZ Bar Curl'), ex('Skull Crushers'), ex('Incline Dumbbell Curl'),
    ex('Tricep Dips'), ex('Cable Curl') ] },
  6: null, // rest
  0: null, // rest
};

export function planFor(date) {
  return PROGRAM[date.getDay()] || null;
}

export function nextWorkout(date) {
  for (let i = 1; i <= 7; i++) {
    const d = new Date(date);
    d.setDate(d.getDate() + i);
    const p = planFor(d);
    if (p) return { date: d, plan: p };
  }
  return null;
}
