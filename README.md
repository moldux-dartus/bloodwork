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

## Importing & Authoring Custom Programs
Bloodwork lets you add custom or copyrighted routines **without rebuilding the app or shipping them in the repo/image**.

### 3 Ways to Upload a Program
1. **In the browser:** Open the **Programs** tab and click **Import Program JSON** (`POST /api/programs/import`) to upload one or more `.json` files directly into SQLite.
2. **Via CLI / `curl`:**
   ```sh
   curl -fsS -X POST http://<server-ip>:8083/api/programs/import \
     -H 'Content-Type: application/json' \
     --data-binary @my-program.json
   ```
3. **Drop-in folder (auto-loaded on startup):** Place `*.json` files in `/data/seeds` (on Docker/YAMS: `${INSTALL_DIRECTORY}/config/bloodwork/seeds`, or set `GYM_EXTRA_SEEDS_DIR`) and restart the container.

> **Idempotency:** Imports are keyed by `slug`. Re-importing a program whose `slug` already exists is a no-op (use a new `slug` for a variant, or edit the existing program directly in the **Programs → View Schedule** editor).

### `SeedProgram` JSON Format (Agent / Script Spec)
The canonical schema is defined in [`src/domain/program.blood`](src/domain/program.blood). Full working examples live in [`seeds/gbr.json`](seeds/gbr.json) and [`seeds/phat.json`](seeds/phat.json).

> **Important (strict decoder):** Blood's `@derive(std.Json)` requires **every field on every object to be present** — do not omit optional/unused fields. Use `""`, `0`, `false`, or `[]` instead.

#### Minimal Valid Example (all 7 schema structs)
```json
{
  "slug": "example-upper-lower",
  "name": "Example Upper/Lower",
  "author": "Author Name",
  "cycle_days": 2,
  "repeatable": true,
  "allow_block_reorder": false,
  "overview": "Brief summary shown on the Programs tab.",
  "default_rest_min": 90,
  "default_rest_max": 180,
  "reference_links": [
    {
      "kind": "reference",
      "label": "Program Reference",
      "url": "https://example.com/guide"
    }
  ],
  "blocks": [
    {
      "ordinal": 1,
      "name": "Main Rotation",
      "week_start": 1,
      "week_end": 1,
      "description": "Short block description.",
      "notes": "Optional coaching notes displayed in the day info drawer."
    }
  ],
  "days": [
    {
      "rel_day": 1,
      "week_num": 1,
      "day_in_week": 1,
      "block_ordinal": 1,
      "day_part": "full",
      "kind": "training",
      "title": "Upper A",
      "diet_note": "",
      "flavor_note": "Stop main sets 1-2 reps short of failure.",
      "groups": [
        {
          "ordinal": 1,
          "kind": "straight",
          "label": "",
          "rounds_min": 1,
          "rounds_max": 1,
          "pass_index": 1,
          "prescriptions": [
            {
              "ordinal": 1,
              "exercise_slug": "flat-dumbbell-bench-press",
              "exercise_name": "Flat Dumbbell Bench Press",
              "primary_muscle": "Chest",
              "equipment_note": "",
              "alternatives": [
                {
                  "slug": "incline-dumbbell-press",
                  "name": "Incline Dumbbell Press",
                  "primary_muscle": "Chest"
                }
              ],
              "sets_min": 3,
              "sets_max": 4,
              "reps_display": "6-8",
              "rpe_min": 0,
              "rpe_max": 0,
              "rest_min": 120,
              "rest_max": 180,
              "goal": "",
              "short_cue": "1-2 RIR",
              "coaching_notes": "Control the eccentric.",
              "swap_notes": "",
              "links": [
                {
                  "kind": "primary_video",
                  "label": "Demo",
                  "url": "https://example.com/demo"
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "rel_day": 2,
      "week_num": 1,
      "day_in_week": 2,
      "block_ordinal": 1,
      "day_part": "full",
      "kind": "rest",
      "title": "Rest Day",
      "diet_note": "",
      "flavor_note": "Optional light cardio or mobility.",
      "groups": []
    }
  ]
}
```

#### Field & Convention Reference
- **Relative day numbering (no weekday lock-in):** `rel_day` is 1-indexed from `1..=cycle_days` (hard limit `1..=366`). Set `week_num` (`1..`) and `day_in_week` (`1..7`), and include explicit rest days with `"kind": "rest"` and `"groups": []`. Every `block_ordinal` must match an `ordinal` in `blocks`.
- **Two-a-days (`day_part`):** `"full"` for normal days, or `"am"` and `"pm"` as two `days[]` entries sharing the same `rel_day`.
- **Day kind (`kind`):** `"training"` or `"rest"`.
- **Exercise groups (`groups[].kind`):** `"straight"`, `"superset"`, `"circuit_pass"`, or `"giant_set"`. Non-`straight` groups render `label` as a visual header. Use `pass_index` (`1`, `2`, …) to distinguish repeated passes of a circuit on the same day.
- **Canonical `primary_muscle` values:** Use one of the 9 `MuscleGroup` values defined in [`src/domain/types.blood`](src/domain/types.blood):
  `Chest`, `Back`, `Shoulders`, `Quads`, `Hamstrings & Glutes`, `Biceps`, `Triceps`, `Calves`, `Abs`.
- **Consistent `exercise_slug` values:** Reuse the same lowercase kebab-case `exercise_slug` across days/cycles so inline zero-click benchmarking automatically links prior rounds of the same lift.
- **Links (`links[].kind`):** `"primary_video"` (Video pill), `"alt_video"` (Alt pill), or `"equipment"` (Gear pill). Program-level links go in `reference_links` (e.g., an RPE scale chart).
- **Sets, reps, rest, RPE:**
  - `sets_min` / `sets_max`: true work sets (`3` and `4` render as `3-4`).
  - `reps_display`: string (e.g. `"6-8"`, `"10-12"`, `"AMRAP"`).
  - `rest_min` / `rest_max` and `default_rest_min` / `default_rest_max`: **seconds** (`0` if unspecified).
  - `rpe_min` / `rpe_max`: `1..10` (`0` if unused).
- **`allow_block_reorder`:** Set to `false` for normal sequential splits.

### Automatic Post-Import Cleanup
Immediately after importing, Bloodwork runs `normalize_exercise_catalog()`, which automatically:
- Applies Smart Title Case to exercise names (e.g., `"Flat Dumbbell press"` → `"Flat Dumbbell Press"`).
- Infers load mode (`Weighted`, `Bodyweight`, or `Assisted`) for new exercises.
- Fixes mismatched muscle-group classifications and scrubs stray URL fragments from `coaching_notes`.

### Agent Prompt Example
> Convert this routine PDF/text into a single `SeedProgram` JSON file following the schema and rules in `README.md` (`src/domain/program.blood`). Include every required field (use `""`/`0`/`false`/`[]` when unused), normalize weekdays to 1-indexed `rel_day` slots with explicit rest days, reuse `exercise_slug` values consistently, validate with `python3 -m json.tool`, and POST it to `http://<server-ip>:8083/api/programs/import` (or save it for upload via **Programs → Import Program JSON**).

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
