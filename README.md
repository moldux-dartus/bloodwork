# Bloodwork



https://github.com/user-attachments/assets/63a45abc-3a08-467b-9ce2-79be9291b09a



Single-binary (`6.8 MB`) **Blood (v0.0.25)** HTTP + SQLite (`sql` / `sql.sqlite` / `bsqlite`) workout tracker with a mobile-first offline PWA frontend, zero-click inline round benchmarking, relative-day scheduling, live guided LISS/HIIT cardio timer, and an offline mutation queue for gym reception dead zones.

## Highlights
- **Zero-click inline benchmarking:** Every active exercise card shows your previous round's set-by-set outcome right in place, auto-populates sets/reps from your last clean session, and isolates ad-hoc substitutions and fatigue tags (`Sick`, etc.) so bad days never skew your progression targets.
- **Relative-day cycles (no calendar lock-in):** Programs run on 1-indexed relative days across their cycle with optional time-based auto-advance and customizable non-repeating block order.
- **Live guided cardio timer:** Built-in dual-ring SVG dial timer with audio chimes, wake lock, editable stages, and manual logging (includes **LISS**, **Simple HIIT**, and **Sprint & Steady Hybrid**).
- **Exercise & schedule editors:** Deduplicated exercise library grouped by body part with custom notes, load modes (`Weighted`, `Bodyweight`, `Assisted`), routine demo links, and full program schedule editing (swap, reorder, add/remove slots across single or all occurrences).
- **Refined dark UI:** Neutral obsidian-charcoal interface with restrained Blood-crimson accents and a unified custom geometric SVG icon set.
- **Idiomatic Blood v0.0.25:** Built with `RelDay` refinement types (`1..=366`), `ensures` postcondition contracts, algebraic effects (`needs { sql.Db, std.sys.Clock }` + `Clock.Test` virtual time), typed `ApiError` dispatch, `pkg/verify` property tests, VM tape fuzzing, `pkg/regex`, and `pkg/log`.

## Included Programs (`seeds/`)
- **Generic Bulking Routine (Upper/Lower)** (`generic-bulking-routine`, Lyle McDonald): 7-day cycle (Lower A / Upper A / Rest / Lower B / Upper B / Rest / Rest) with set/rep ranges and rest targets.
- **PHAT (Power Hypertrophy Adaptive Training)** (`phat-5day`, Layne Norton): 7-day cycle with 2 heavy power days, 3 speed + volume hypertrophy days, and 2 rest days.
- **Built-in Cardio Protocols:** **LISS (Steady State)**, **Simple HIIT**, and **Sprint & Steady Hybrid** (original multi-stage conditioning protocol).

Public seeds are generated deterministically by `python3 scripts/generate_seeds.py`.

## Importing Private / Custom Routines
Bloodwork automatically loads any extra `*.json` seed files without shipping copyrighted routines in the repo or Docker image:
1. **Drop-in folder (auto-loaded on startup):** place custom `SeedProgram` JSON files in `/data/seeds` (or set `GYM_EXTRA_SEEDS_DIR`).
2. **In the browser:** open the **Programs** tab and click **Import Program JSON** (`POST /api/programs/import`) to upload one or more `.json` files directly into SQLite.

## Run Locally
```sh
blood check
blood test
blood build gym_tracker.main -o ./gym_tracker
./gym_tracker
```
Open `http://localhost:8080`.

Environment variables:
- `GYM_PORT` (default `8080`)
- `GYM_DB_PATH` (default `data/gym_tracker.db`)
- `GYM_SEEDS_DIR` (default `seeds`)
- `GYM_EXTRA_SEEDS_DIR` (optional; defaults to `<dir-of-db>/seeds`)
- `GYM_WEB_DIR` (default `web`)
- `PUID` / `PGID` (Docker entrypoint ownership, default `1000:1000`)

## Docker + Tailscale Deployment
Pre-built production images are published to GitHub Container Registry by CI/CD on every push to `main`:
```sh
docker pull ghcr.io/moldux-dartus/bloodwork:latest
```
Or build locally (self-contained multi-stage build — no local Blood install required):
```sh
docker compose up -d --build
```
Access from your phone over Tailscale at `http://<server-tailscale-ip>:8083` and choose **Add to Home screen** in Chrome to install as a standalone PWA.

## Backups & Migration
All state lives in a single SQLite file (`data/gym_tracker.db`), plus 1-tap export endpoints under the **History** tab:
- `GET /api/export/json` — full JSON backup of runs, workouts, grouped `ExerciseSession` rounds, and sets.
- `GET /api/export/db` — WAL-checkpointed SQLite `.db` snapshot download.

## Offline Mode
The PWA registers a Service Worker (`sw.js`) for the app shell and queues mutations in `localStorage` with unique `mutation_id` tokens. The Blood backend deduplicates via `client_mutations`, so automatic retries when signal returns never double-log or double-advance.

## Showcase Videos
- `video/`: Standalone Blood video generator (`motion`, `timeline`, `color`, `audio`, `audio.sfx`) including the pure-Blood 128 BPM dark industrial techno synthesizer (`techno.blood`).
- `video_bloodshot/`: Archived Bloodshot 3D + 2D showcase sources (`bloodwork_bloodshot.bloodshot`, `bloodwork_epic.bloodshot`).
- `video/out/bloodwork_epic.mp4`: Full 37.5s 1080p 8-act Bloodwork showcase film.
