# Heem



https://github.com/user-attachments/assets/7440ce02-0a55-4a0b-940f-1782275bf87e



**Heem (`v0.5.2`)** is a self-hosted workout, bodyweight, and macro/diet tracker written end-to-end in **Blood v0.0.30** — *heme* is the iron-bearing core of blood — one shared pure-Blood UI codebase (`packages/app_ui`) compiled to both **zero-import Browser WebAssembly** (served at `/`) and a **native Vulkan 1.1 Android APK** (built automatically in GitHub Actions), backed by a single SQLite database. There is zero HTML/CSS/JS frontend framework, zero cloud lock-in, and full offline support when gym reception drops.

## Features
- **One codebase, two native UI targets:** Shared pure-Blood **SerumUI** interface (with 6 live-switchable theme packs: `Crimson`, `Slate`, `Ember`, `Nord`, `Contrast`, `Light`) compiled to zero-import WebAssembly for browsers and native Vulkan 1.1 for Android.
- **Last session on every card:** Weights and reps pre-fill from your last clean workout right on the active card so you never dig through history between sets.
- **Inline rest timer & background alerts:** Checking off a set automatically starts a wall-clock rest countdown using the exercise's rest target (`-15`, `+15`, `Skip`), with haptic confirmation in the foreground and lock-screen Android notifications when backgrounded.
- **Native Android gym-floor UX:** Smart soft keyboards (numeric keypad for weights, URL keyboard for server setup, Search action for filters), system **Back** navigation through nested views, screen wake lock during cardio, and a custom adaptive launcher icon.
- **Relative-day schedules & bad-day context:** Programs count days (`Day 1`, `Day 2`, ...) instead of locking to weekdays. Tag a session (`Sick`, `Fatigued`, etc.) or swap an occupied machine for the day without altering your program or skewing next cycle's targets.
- **Schedule & exercise editors:** Permanently swap, reorder, add, or remove exercises in any program. Maintain personal cues, load modes (`Weighted`, `Bodyweight`, `Assisted`), and verified YouTube demo links using a single-select category dropdown.
- **Quick-log & guided cardio:** Log unstructured cardio in seconds (e.g. `30`, `22.5`, or `1:15`, modality, `General` / `LISS` / `Zone 2` / `HIIT`, `Today` / `Yesterday`, optional title & notes) **without running a timer**, or switch to the dual-ring live LISS/HIIT dial timer (Vulkan canvas on Android, WebGL/canvas WASM in browser) with editable stages, wall-clock tracking, and screen wake lock.
- **Bodyweight tracking & read-only TDEE:** Dedicated **Weight** tab with a live GPU trend graph (dotted daily weigh-ins, solid 7-day moving average, optical pulsing glow on the latest point), 14-day nutrition calorie chart, **read-only rolling expenditure (TDEE)** estimate with confidence indicator, and bulk CSV/JSON time-series import.
- **Macro & diet tracking (zero friction):** Chronological **Food** tab with 132 bundled offline USDA whole-food staples (SQLite FTS5 + `bm25()`), pinned favorites (`★`), tap-to-edit entries, selective copy-from-date drawer, **saved recipes & batch meals**, and quick-add macros.
- **Barcode scanning & AI/OCR label reader:** Live barcode lookup waterfall (local cache → **Open Food Facts v2** → **USDA FoodData Central**), online search, native Android **CameraX + ML Kit** barcode & on-device Nutrition Facts OCR, plus an optional **OpenAI-compatible Vision AI** endpoint (configurable in **History → Settings**) for reading label photos.
- **Exercise progression & backup restore:** **History → By Exercise** now renders an interactive **`Est. 1RM` / `Top Set`** progression chart above your round history. **Settings → Data & Backups** supports JSON/SQLite export and non-destructive JSON restore.
- **First-run setup & automatic offline sync:** No hardcoded server URL — native Android prompts for your LAN or Tailscale server URL on first launch. Mutations queue locally with idempotent `mutation_id` keys and auto-flush the moment connectivity returns (`ConnectivityManager.NetworkCallback` on Android, `online` event in browsers).

## Screenshots

Captured directly from the native Vulkan 1.1 Android APK (`v0.2.0`) running on Android 16:

| Active Workout, Rest Timer & Benchmarks | Guided HIIT / LISS Dual-Ring Dial |
| :---: | :---: |
| <img src="docs/screenshots/today.png" width="260" alt="Today workout screen showing pre-filled sets, inline rest timer bar, numeric weight fields, and green Sync status" /> | <img src="docs/screenshots/cardio.png" width="260" alt="Guided Cardio screen with live dual-ring Vulkan canvas dial timer running LISS" /> |

| Programs & Schedule Overview | Exercise Library & Category Filter |
| :---: | :---: |
| <img src="docs/screenshots/schedule.png" width="260" alt="Program schedule view with relative days, sets, reps, and edit controls" /> | <img src="docs/screenshots/exercises.png" width="260" alt="Exercises library showing clean list cards, single-select Category dropdown, Notes toggle, and New button" /> |

## How to Use
1. **Connect to your server (Android first run):** On first launch, enter your self-hosted Heem URL (e.g. `http://your-server:8083` over LAN or Tailscale) and tap **Connect & Sync**. You can change it anytime in **History → Settings**.
2. **Pick or edit a program:** Open **Programs** to start a routine or tap **View / Edit Schedule** to inspect and permanently customize days, sets, reps, and exercises.
3. **Log your workout:** On **Training**, tap any `wt` box for the numeric keypad, adjust reps with `-`/`+`, and check off sets to trigger the inline rest timer. Use **Swap** for one-day substitutions, **Info** for coaching cues/rest notes, and **Edit** to add/remove sets.
4. **Track food, barcodes, & recipes:** On **Food**, tap **+ Add Food** to search offline USDA staples, star favorites (`★`), query **Open Food Facts / USDA FDC**, scan barcodes or Nutrition Facts labels, or switch to **Recipes** to bundle and log recurring meals. Tap any timeline entry to edit time/quantity in place, or use **Copy** to selectively pull items from a previous day.
5. **Review weight & TDEE:** On **Weight**, track daily weigh-ins against your 7-day moving average alongside the **14-Day Nutrition** bar chart and **Est. Expenditure (TDEE)**.
6. **History, progression, themes, & backups:** Use **History** to review/edit past workouts, plot **Est. 1RM / Top Set** exercise progression under **By Exercise**, browse cardio logs, and open **Settings** to switch theme packs, configure Vision AI / USDA FDC keys, or export/restore backups.

### Included Programs
- **Generic Bulking Routine (Upper/Lower)** (`generic-bulking-routine`, Lyle McDonald) — 7-day cycle with Lower A, Upper A, Rest, Lower B, Upper B, Rest, Rest.
- **PHAT (Power Hypertrophy Adaptive Training)** (`phat-5day`, Layne Norton) — 7-day cycle with 2 power days, 3 hypertrophy days, and 2 rest days.
- **Demo videos included:** All 44 bundled exercises link to verified YouTube demonstrations (primarily John Meadows / `mountaindog1`).
- **Cardio presets:** **LISS (Steady State)**, **Simple HIIT**, and **Sprint & Steady Hybrid**.

### Importing Your Own Programs
Add custom or third-party routines without rebuilding the app or committing them to the repo:
1. **Via CLI / `curl`:**
   ```sh
   curl -fsS -X POST http://<server-ip>:8083/api/programs/import \
     -H 'Content-Type: application/json' \
     --data-binary @my-program.json
   ```
2. **Drop-in folder (auto-loaded on startup):** Place `*.json` files in `/data/seeds` (or whatever directory `GYM_EXTRA_SEEDS_DIR` points to) and restart the server.

Imports are idempotent and keyed by `slug`. Re-importing an existing `slug` is a no-op; use a new `slug` for a variant, or edit the existing routine in **Programs → View / Edit Schedule**. See the [AI Agent Program Authoring Spec](#ai-agent-program-authoring-spec) below to generate valid JSON from any routine text or PDF.

### Importing Bodyweight Time Series
Load historical weigh-ins anytime without modifying the app:
1. **In the app:** Open **Weight → Import**, paste CSV (`YYYY-MM-DD,weight[,notes]`) or JSON, and tap **Import Series**.
2. **Via CLI / `curl`:**
   ```sh
   curl -fsS -X POST http://<server-ip>:8083/api/bodyweight/import \
     -H 'Content-Type: text/csv' \
     --data-binary @bodyweight.csv
   ```
   Also accepts a JSON array (`[{"date":"2026-12-01","weight":182.4,"notes":""}]`) or object (`{"entries":[...],"csv":"...","overwrite":true}`).
3. **Drop-in folder (auto-loaded on startup):** Place `bodyweight.csv` or `bodyweight.json` in `/data/seeds` (or `GYM_EXTRA_SEEDS_DIR`) and restart the server. Startup imports use `overwrite: false` so manual edits are never clobbered.

## How to Deploy

### Docker Compose (Recommended)
Pre-built images are published to GitHub Container Registry on every push to `main`:

```yaml
services:
  heem:
    image: ghcr.io/moldux-dartus/heem:latest
    container_name: heem
    restart: unless-stopped
    ports:
      - "8083:8080"
    volumes:
      - ./data:/data
    environment:
      PUID: "1000"
      PGID: "1000"
      GYM_PORT: "8080"
      GYM_DB_PATH: /data/heem.db
      GYM_SEEDS_DIR: /app/seeds
      GYM_WEB_DIR: /app/web
      TZ: America/Chicago
```

Start with `docker compose up -d`, or build locally with `docker compose up -d --build`.

### Native Android App (`arm64-v8a`)
Every push to `main` builds a fresh APK artifact (`heem-android-arm64`) in GitHub Actions (**Actions → Build Android APK**). Download and sideload it onto your phone — on first launch it prompts for your server URL (LAN or Tailscale).

To build a **signed release APK** locally (so future updates upgrade cleanly in place without wiping local prefs/outbox), set these environment variables before running Gradle:
```sh
export HEEM_KEYSTORE_PATH=/path/to/heem.jks
export HEEM_KEYSTORE_PASSWORD=...
export HEEM_KEY_ALIAS=...
export HEEM_KEY_PASSWORD=...

blood build heem_android.main --emit cdylib --target android-arm64 \
  -o android/gradle/app/src/main/jniLibs/arm64-v8a/libheem.so
cd android/gradle && gradle :app:assembleRelease --no-daemon
```

### Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `GYM_PORT` | `8080` | HTTP port the server listens on inside the container or host. |
| `GYM_DB_PATH` | `data/heem.db` | Path to the SQLite database file (`/data/heem.db` in Docker). |
| `GYM_SEEDS_DIR` | `seeds` | Directory containing bundled public program JSON files. |
| `GYM_EXTRA_SEEDS_DIR` | `<dir-of-db>/seeds` | Optional folder scanned on startup for custom `*.json` programs (`/data/seeds` in Docker). |
| `GYM_WEB_DIR` | `web` | Directory serving the WASM frontend assets. |
| `PUID` / `PGID` | `1000` / `1000` | User and group IDs used by the Docker entrypoint to own `/data`. |
| `TZ` | system default | Time zone for container logs and date boundaries (e.g., `America/Chicago`). |

### Backups & Migration
All workout, bodyweight, and nutrition data lives in a single SQLite file (`heem.db` in Docker, `data/heem.db` locally). Export or restore anytime from **History → Settings → Data & Backups**:
- `GET /api/export/json` — full v2 JSON backup covering **everything**: programs, exercises (with custom notes/links), runs, workouts & sets, cardio protocols & logs, bodyweight entries, nutrition goals, custom/pinned/used foods, food logs, saved recipes, and nutrition settings.
- `GET /api/export/db` — WAL-checkpointed SQLite `.db` snapshot download.
- `POST /api/import/backup` — non-destructively restores both v1 and v2 exported JSON backups (skipping existing records and merging pinned/used food stats). Use **Upload .json File** right inside **History → Settings → Data & Backups** on both Web and native Android (`ACTION_OPEN_DOCUMENT`), or paste JSON.

Recipes support full **editing** (name, servings, cooked batch weight in grams, and ingredient quantity stepping) and **weigh-by-mass logging** (`g`, `oz`, or servings) directly under **Food → + Add Food → Recipes**. Custom and scanned foods can also be edited or deleted directly from the Food picker (bundled USDA staples are protected while keeping logged history intact).

For signed native Android **GitHub Release APKs** on `v*` tags, configure optional repository secrets `HEEM_KEYSTORE_BASE64`, `HEEM_KEYSTORE_PASSWORD`, `HEEM_KEY_ALIAS`, and `HEEM_KEY_PASSWORD` (without them, Android CI publishes the debug APK instead).

Custom nutrition entries can also be auto-seeded at startup by placing `foods_custom.json` alongside your database in `GYM_EXTRA_SEEDS_DIR` (`/data/seeds` in Docker).

For barcode & label scanning, Heem checks local SQLite first, then falls back to **Open Food Facts v2** and **USDA FoodData Central** (optional API key in Settings). Nutrition label photos use on-device **ML Kit OCR** on Android or any configurable OpenAI-compatible **Vision AI** endpoint (`vision_url` / `vision_model` / `vision_api_key` in **History → Settings**, with a live **Test Connection** button).

## Technical Overview
Heem is a 5-member **Blood v0.0.30** monorepo (`workspace.blood`) with zero external frontend frameworks:

| Member | Purpose |
| --- | --- |
| `packages/shared` | Shared DTOs, `RelDay` refinement types, session/benchmark logic, cardio phase expansion. |
| `packages/server` | Native HTTP API + SQLite WAL backend (`sql`, `sql.sqlite`, `bsqlite`, `http`, `regex`, `log`). |
| `packages/app_ui` | Shared pure-Blood UI using vendored MIT **SerumUI** components (`6` live theme packs). |
| `packages/web_wasm` | Zero-import Browser WebAssembly target (`~1.5 MB`) served directly at `/`. |
| `android/` | Native Android `BloodView` Vulkan 1.1 host + JNI bridge, IME, Back navigation, alarms, and adaptive icon. |

- **Language features used:** `RelDay` refinement types (`1..=366`), `ensures` postcondition contracts, algebraic effects (`needs { sql.Db, std.sys.Clock }` with `Clock.Test` virtual time in tests), typed `ApiError` routing, `pkg/verify` property tests, VM tape fuzzing, SQLite FTS5 + `bm25()`, pure-Blood `http.ClientFetch` TLS 1.3 outbound HTTPS/LAN client (statically linked via `tls.awslc`), and **61 passing tests** across all 5 workspace members (`0` lint findings, `0` dead definitions).
- **Offline sync architecture:** Both web and Android queue mutations locally with unique `mutation_id` tokens coalesced per exercise/context and deduplicated server-side by `client_mutations`. Retries after losing reception never double-log or double-advance.
- **Post-import normalization:** `normalize_exercise_catalog()` automatically applies Smart Title Case, infers load modes (`Weighted`, `Bodyweight`, `Assisted`), fixes muscle-group classifications, and scrubs stray URL fragments from coaching notes.

### Building from Source
```sh
blood pkg fetch
blood check
blood test
blood build heem.main --release -o ./heem
blood build heem_web.main --emit cdylib --target wasm32-unknown-unknown -o web/wasm/heem.wasm
./heem
```
Open `http://localhost:8080`. To regenerate the bundled public seed files in `seeds/` (with verified YouTube demo links), run `python3 scripts/generate_seeds.py`.

### Showcase Videos
- `video_bloodshot/heem_epic.bloodshot` — 37.5s 8-act 3D OpenPBR + crimson-halation hero film rendered with Bloodshot (1080p30) to `video/out/heem_epic.mp4`.
- `video/` — standalone 15s Blood SVG + dark techno synthesizer showcase (`video/render.sh` → `video/out/heem_showcase.mp4`).

## AI Agent Program Authoring Spec
Use this section when asking an AI agent or script to convert a routine PDF, spreadsheet, or text write-up into a Heem-compatible JSON file.

- **Canonical schema:** [`packages/shared/src/program.blood`](packages/shared/src/program.blood)
- **Full working examples:** [`seeds/gbr.json`](seeds/gbr.json) and [`seeds/phat.json`](seeds/phat.json)
- **Upload endpoint:** `POST /api/programs/import`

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
- **Canonical `primary_muscle` values:** One of the 9 `MuscleGroup` values defined in [`packages/shared/src/types.blood`](packages/shared/src/types.blood):
  `Chest`, `Back`, `Shoulders`, `Quads`, `Hamstrings & Glutes`, `Biceps`, `Triceps`, `Calves`, `Abs`.
- **Consistent `exercise_slug` values:** Reuse the same lowercase kebab-case `exercise_slug` across days/cycles so previous-session history links automatically.
- **Links (`links[].kind`):** `"primary_video"` (Video pill), `"alt_video"` (Alt pill), or `"equipment"` (Gear pill). Program-level links go in `reference_links`.
- **Sets, reps, rest, RPE:**
  - `sets_min` / `sets_max`: true work sets (`3` and `4` render as `3-4`).
  - `reps_display`: string (e.g. `"6-8"`, `"10-12"`, `"AMRAP"`).
