# Bloodwork

https://github.com/user-attachments/assets/dc60a55d-f2ee-455a-942e-a7cb7c51b6e6

A self-hosted workout tracker written end-to-end in **Blood** — one shared pure-Blood UI codebase (`packages/app_ui`) compiled to both **zero-import WebAssembly** (served at `/`) and a **native Vulkan 1.1 Android APK** (built automatically in GitHub Actions), backed by a single SQLite database. It works offline when gym reception drops, shows your previous session right on each exercise card, and lets you edit or import any training program.

## Features
- **Last session on every card:** Weights and reps pre-fill from your last clean workout so you do not have to dig through a history screen between sets.
- **Relative-day schedules:** Programs count days (`Day 1`, `Day 2`, ...) instead of locking to weekdays. Rest days advance automatically, and forgetting to tap Finish triggers a quick review prompt next time you open the app.
- **Bad-day tags and one-day swaps:** Tag a session (`Sick`, `Fatigued`, etc.) or swap an occupied machine for the day without changing your program or skewing next cycle's numbers.
- **Schedule and exercise editors:** Permanently swap, reorder, add, or remove exercises in any program, and keep personal notes, demo video links, and load modes (`Weighted`, `Bodyweight`, `Assisted`) on each exercise.
- **Guided cardio timer:** Includes a live LISS/HIIT dial timer with editable stages, audio cues, and screen wake lock, alongside manual cardio logging.
- **Offline support and portable data:** Saves changes locally when offline and syncs them automatically when you reconnect. Everything lives in one SQLite file with one-tap JSON and `.db` exports.

## Screenshots

| Active Workout & Inline Benchmarks | Guided HIIT / LISS Dial Timer |
| :---: | :---: |
| <img src="docs/screenshots/today.png" width="260" alt="Active workout card showing pre-filled sets, rest timer, coaching note, and demo video button" /> | <img src="docs/screenshots/cardio.png" width="260" alt="Live dual-ring SVG cardio dial timer running Sprint and Steady Hybrid" /> |

| Program Schedule & Editor | Exercise Notes & Demo Links |
| :---: | :---: |
| <img src="docs/screenshots/schedule.png" width="260" alt="PHAT program schedule overview with days, sets, reps, rest ranges, and edit controls" /> | <img src="docs/screenshots/exercises.png" width="260" alt="Exercise editor showing muscle group, load type, personal notes, routine cues, and verified YouTube demo link" /> |

## How to Use
1. **Pick or edit a program:** Open the **Programs** tab to select a routine with **Start Program**, or tap **View Schedule** to inspect and edit days, sets, reps, and exercises.
2. **Log your workout:** On the **Today** tab, enter weights and reps (pre-filled from your last clean round). Use **Swap** for a one-day machine substitution, tap **INFO** to view day cues or coaching notes, and edit set counts as needed.
3. **Wrap up:** If a day went poorly for outside reasons, add a tag or short note at the bottom so you have context next cycle, then tap **Finish Workout**.
4. **Track cardio, history, and exercises:** Log LISS/HIIT sessions on rest days or after lifting. Use the **History** tab to review or edit past workouts and export backups, and the **Exercises** tab to maintain notes, demo links, and load modes across programs.

### Included Programs
- **Generic Bulking Routine (Upper/Lower)** (`generic-bulking-routine`, Lyle McDonald) — 7-day cycle with Lower A, Upper A, Rest, Lower B, Upper B, Rest, Rest.
- **PHAT (Power Hypertrophy Adaptive Training)** (`phat-5day`, Layne Norton) — 7-day cycle with 2 power days, 3 hypertrophy days, and 2 rest days.
- **Demo videos included:** All 44 bundled exercises link to verified YouTube demonstrations (primarily John Meadows / `mountaindog1`).
- **Cardio presets:** **LISS (Steady State)**, **Simple HIIT**, and **Sprint & Steady Hybrid**.

### Importing Your Own Programs
You can add custom or third-party routines without rebuilding the app or committing them to the repo:
1. **In the browser:** Open the **Programs** tab and click **Import Program JSON** (`POST /api/programs/import`) to upload one or more `.json` files directly into SQLite.
2. **Via CLI / `curl`:**
   ```sh
   curl -fsS -X POST http://<server-ip>:8083/api/programs/import \
     -H 'Content-Type: application/json' \
     --data-binary @my-program.json
   ```
3. **Drop-in folder (auto-loaded on startup):** Place `*.json` files in `/data/seeds` (or whatever directory `GYM_EXTRA_SEEDS_DIR` points to) and restart the server.

Imports are idempotent and keyed by `slug`. Re-importing an existing `slug` is a no-op; use a new `slug` for a variant, or edit the existing routine in **Programs → View Schedule**. To generate a valid JSON file from a routine PDF or text, see the [AI Agent Program Authoring Spec](#ai-agent-program-authoring-spec) at the bottom of this page.

## How to Deploy

### Docker Compose (Recommended)
Pre-built images are published to GitHub Container Registry on every push to `main`. Add this service to your `docker-compose.yml`:

```yaml
services:
  bloodwork:
    image: ghcr.io/moldux-dartus/bloodwork:latest
    container_name: bloodwork
    restart: unless-stopped
    ports:
      - "8083:8080"
    volumes:
      - ./data:/data
    environment:
      PUID: "1000"
      PGID: "1000"
      GYM_PORT: "8080"
      GYM_DB_PATH: /data/bloodwork.db
      GYM_SEEDS_DIR: /app/seeds
      GYM_WEB_DIR: /app/web
      TZ: America/Chicago
```

Start it with:

```sh
docker compose up -d
```

To build the image yourself instead of pulling from GHCR (no local Blood toolchain required), clone this repo and run:

```sh
docker compose up -d --build
```

### Install on Your Phone (PWA)
Open `http://<server-ip>:8083` over your local network or Tailscale in Chrome/Safari and choose **Add to Home screen** to use Bloodwork as a full-screen app with offline caching.

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `GYM_PORT` | `8080` | HTTP port the server listens on inside the container or host. |
| `GYM_DB_PATH` | `data/gym_tracker.db` | Path to the SQLite database file (`/data/bloodwork.db` in Docker). |
| `GYM_SEEDS_DIR` | `seeds` | Directory containing bundled public program JSON files. |
| `GYM_EXTRA_SEEDS_DIR` | `<dir-of-db>/seeds` | Optional folder scanned on startup for custom `*.json` programs (`/data/seeds` in Docker). |
| `GYM_WEB_DIR` | `web` | Directory serving the frontend assets. |
| `PUID` / `PGID` | `1000` / `1000` | User and group IDs used by the Docker entrypoint to own `/data`. |
| `TZ` | system default | Time zone for container logs and date boundaries (e.g., `America/Chicago`). |

### Backups & Migration
All workout history lives in a single SQLite database (`bloodwork.db` in Docker, `data/gym_tracker.db` locally). You can copy that file directly or export from the **History** tab:
- `GET /api/export/json` — full JSON backup of runs, workouts, grouped rounds, sets, and cardio logs.
- `GET /api/export/db` — WAL-checkpointed SQLite `.db` snapshot download.

## Technical Overview
The backend is a single ~7 MB native binary written in **Blood v0.0.25** using `sql`, `sql.sqlite`, `bsqlite`, `http`, `regex`, `log`, and `verify`, paired with a plain HTML/CSS/JS PWA frontend.

- **Single-file storage & offline sync:** SQLite runs in WAL mode. The Service Worker (`sw.js`) caches the app shell, and the frontend queues writes in `localStorage` with unique `mutation_id` tokens deduplicated by `client_mutations`, so retries after losing reception never double-log or double-advance.
- **Blood language features used:** `RelDay` refinement types (`1..=366`), `ensures` postcondition contracts, algebraic effects (`needs { sql.Db, std.sys.Clock }` with `Clock.Test` virtual time in tests), typed `ApiError` routing, `pkg/verify` property tests, and VM tape fuzzing.
- **Post-import normalization:** `normalize_exercise_catalog()` runs automatically after every import to apply Smart Title Case to exercise names, infer load modes (`Weighted`, `Bodyweight`, `Assisted`), fix muscle-group classifications, and scrub stray URL fragments from `coaching_notes`.

### Building from Source
```sh
blood pkg fetch
blood check
blood test
blood build gym_tracker.main -o ./bloodwork
./bloodwork
```
Open `http://localhost:8080`. To regenerate the bundled public seed files in `seeds/` (with verified YouTube demo links), run `python3 scripts/generate_seeds.py`.

### Showcase Videos
- `video/` — standalone Blood video generator (`motion`, `timeline`, `color`, `audio`, `audio.sfx`) including the dark techno synthesizer (`techno.blood`).
- `video_bloodshot/` — archived Bloodshot showcase sources (`bloodwork_bloodshot.bloodshot`, `bloodwork_epic.bloodshot`).
- `video/out/bloodwork_epic.mp4` — full 37.5s 1080p showcase film rendered from the clean public baseline.

## AI Agent Program Authoring Spec
Use this section when asking an AI agent or script to convert a routine PDF, spreadsheet, or text write-up into a Bloodwork-compatible JSON file.

- **Canonical schema:** [`src/domain/program.blood`](src/domain/program.blood)
- **Full working examples:** [`seeds/gbr.json`](seeds/gbr.json) and [`seeds/phat.json`](seeds/phat.json)
- **Upload endpoint:** `POST /api/programs/import` (or upload via **Programs → Import Program JSON**)

> **Important (strict JSON decoder):** Blood's `@derive(std.Json)` requires **every field on every object to be present** — do not omit optional or unused fields. Use `""`, `0`, `false`, or `[]` instead.

### Minimal Valid Example (all 7 schema structs)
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

### Field & Convention Reference
- **Relative day numbering:** `rel_day` is 1-indexed from `1..=cycle_days` (hard limit `1..=366`). Set `week_num` (`1..`) and `day_in_week` (`1..7`), and include explicit rest days with `"kind": "rest"` and `"groups": []`. Every `block_ordinal` must match an `ordinal` in `blocks`.
- **Two-a-days (`day_part`):** `"full"` for normal days, or `"am"` and `"pm"` as two `days[]` entries sharing the same `rel_day`.
- **Day kind (`kind`):** `"training"` or `"rest"`.
- **Exercise groups (`groups[].kind`):** `"straight"`, `"superset"`, `"circuit_pass"`, or `"giant_set"`. Non-`straight` groups render `label` as a visual header. Use `pass_index` (`1`, `2`, ...) to distinguish repeated passes of a circuit on the same day.
- **Canonical `primary_muscle` values:** One of the 9 `MuscleGroup` values defined in [`src/domain/types.blood`](src/domain/types.blood):
  `Chest`, `Back`, `Shoulders`, `Quads`, `Hamstrings & Glutes`, `Biceps`, `Triceps`, `Calves`, `Abs`.
- **Consistent `exercise_slug` values:** Reuse the same lowercase kebab-case `exercise_slug` across days/cycles so previous-session history links automatically.
- **Links (`links[].kind`):** `"primary_video"` (Video pill), `"alt_video"` (Alt pill), or `"equipment"` (Gear pill). Program-level links go in `reference_links`.
- **Sets, reps, rest, RPE:**
  - `sets_min` / `sets_max`: true work sets (`3` and `4` render as `3-4`).
  - `reps_display`: string (e.g. `"6-8"`, `"10-12"`, `"AMRAP"`).
  - `rest_min` / `rest_max` and `default_rest_min` / `default_rest_max`: **seconds** (`0` if unspecified).
  - `rpe_min` / `rpe_max`: `1..10` (`0` if unused).
- **`allow_block_reorder`:** Set to `false` for normal sequential splits.

### Example Agent Prompt
> Convert this routine PDF/text into a single `SeedProgram` JSON file following the **AI Agent Program Authoring Spec** in `README.md` (`src/domain/program.blood`). Include every required field (use `""`/`0`/`false`/`[]` when unused), normalize weekdays to 1-indexed `rel_day` slots with explicit rest days, reuse `exercise_slug` values consistently, validate with `python3 -m json.tool`, and POST it to `http://<server-ip>:8083/api/programs/import` (or save it for upload via **Programs → Import Program JSON**).
