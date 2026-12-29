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
  3: { split: 'Push', exercises: [
    ex('Bench Press'), ex('Incline Dumbbell Press'), ex('Overhead Press'),
    ex('Lateral Raise'), ex('Tricep Pushdown'), ex('Overhead Tricep Extension') ] },
  5: { split: 'Pull', exercises: [
    ex('Lat Pulldown'), ex('Barbell Row'), ex('Seated Cable Row'),
    ex('Rear Delt Fly'), ex('Barbell Curl'), ex('Hammer Curl') ] },
  0: { split: 'Legs', exercises: [
    ex('Squat'), ex('Romanian Deadlift'), ex('Leg Press'),
    ex('Leg Curl'), ex('Leg Extension'), ex('Calf Raise') ] },
  2: { split: 'Cardio', cardio: true },
  4: { split: 'Cardio', cardio: true },
  1: null, 6: null, // rest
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

// Cardio days: pick one option for the day. Each item is a card with rounds;
// "work" is what to do each round and "rest" is the rest timer (seconds) after a round.
const c = (name, rounds, work, rest, note) => ({ name, rounds, work, rest, note });
export const CARDIO = {
  jumprope: { label: 'Jump Rope', items: [
    c('Quiet Bounce Drill (no rope)', 2, '30 s', 30, 'Small, soft hops on the balls of your feet to find the rhythm before adding the rope.'),
    c('Basic Bounce', 5, '30 s', 30, 'Both feet together, jump just high enough to clear the rope (1–2 in). Knees soft.'),
    c('Alternate-Foot Step', 4, '30 s', 30, 'Jog in place over the rope, landing one foot at a time.'),
    c('Boxer Skip', 4, '20 s', 40, 'Shift your weight side to side, light tap with the other foot.'),
    c('Scissor Step', 3, '20 s', 40, 'One foot forward, one back; switch every jump.'),
    c('Jump Rope Jacks', 3, '20 s', 40, 'Feet out and in like a jumping jack as the rope passes.'),
  ] },
  run: { label: 'Run', items: [
    c('Warm-up Walk', 1, '5 min', 0, 'Brisk, easy walk.'),
    c('Dynamic Warm-up', 2, '10 lunges + 10 squats', 30, 'Bodyweight lunges and squats to loosen up.'),
    c('Run / Walk Intervals', 8, 'Run 1 min', 90, 'Run 1 minute at a comfortable pace, then walk 90 s (the rest timer). Repeat.'),
    c('Pick-ups', 4, '30 s at ~85% effort', 60, 'Faster running, then easy jog or walk 60 s.'),
    c('Cool-down Walk', 1, '5 min', 0, 'Easy walk to bring your heart rate down.'),
    c('Stretch', 1, 'Calves, hamstrings, quads, lower back', 0, 'About 30 s per stretch.'),
  ] },
  swim: { label: 'Swim', items: [] },
};
