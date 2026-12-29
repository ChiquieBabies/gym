# Gym

Personal workout tracker. Installable web app (PWA) that works offline.

**Open on iPhone:** https://chiquiebabies.github.io/gym/ in Safari → Share → Add to Home Screen.

## Structure
- `js/app.js` – app shell and bottom tabs; pages are modules in `js/modules/`
- `js/modules/workout.js` – Workout page (today's split, sets/reps/weight, rest timer, summary)
- `js/program.js` – weekly program (placeholder until the Settings page exists)
- `js/progress.js` – compares a workout with the last time the same split was done
- `js/store.js` – on-device storage; `js/backup.js` – backup/restore file
- `sw.js` – offline cache (bump `VERSION` on every release)
