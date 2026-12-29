// Placeholder weekly program. Replace with the real split later (Settings page).
// Day numbers follow JavaScript: 0 = Sunday ... 6 = Saturday.
export const DEFAULT_SETS = 3;
export const DEFAULT_REPS = 8;
export const DEFAULT_REST_SECONDS = 90;

const ex = (name, sets, reps) => ({ name, sets: sets ?? null, reps: reps ?? null });

// 3-day Push / Pull / Legs, based on the Built With Science 200-person experiment
// (3 workouts a week grew about the same as 6). 3 hard sets per exercise,
// about 9-12 sets per muscle per week. Push every set close to failure.
export const PROGRAM = {
  1: { split: 'Push', exercises: [
    ex('Bench Press'), ex('Incline Dumbbell Press'), ex('Overhead Press'),
    ex('Lateral Raise'), ex('Tricep Pushdown'), ex('Overhead Tricep Extension') ] },
  3: { split: 'Pull', exercises: [
    ex('Lat Pulldown'), ex('Barbell Row'), ex('Seated Cable Row'),
    ex('Rear Delt Fly'), ex('Barbell Curl'), ex('Hammer Curl') ] },
  5: { split: 'Legs', exercises: [
    ex('Squat'), ex('Romanian Deadlift'), ex('Leg Press'),
    ex('Leg Curl'), ex('Leg Extension'), ex('Calf Raise') ] },
  2: null, 4: null, 6: null, 0: null, // rest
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
