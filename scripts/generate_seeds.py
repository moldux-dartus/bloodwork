#!/usr/bin/env python3
"""Generate clean, public-domain/publicly documented seed JSON files for Bloodwork:
  seeds/gbr.json  - Lyle McDonald's Generic Bulking Routine (Upper/Lower)
  seeds/phat.json - Layne Norton's PHAT (Power Hypertrophy Adaptive Training)
"""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEEDS_DIR = ROOT / "seeds"

# Verified YouTube demo links (35 John Meadows / mountaindog1, 9 standard form tutorials)
VIDEO_LINKS: dict[str, str] = {
    "barbell-back-squat": "https://youtu.be/rN81cettC3Y?t=220",
    "barbell-curl": "https://www.youtube.com/watch?v=Z9KBAV3Ng2Q",
    "barbell-row": "https://www.youtube.com/watch?v=RQU8wZPbioA",
    "cable-lateral-raise": "https://www.youtube.com/watch?v=GFxVeOZEP_U",
    "cable-triceps-kickback": "https://www.youtube.com/watch?v=WQRJacR4tuc",
    "cable-triceps-pushdown": "https://www.youtube.com/watch?v=QMVRFB83CSk",
    "chin-up": "https://www.youtube.com/watch?v=oBtTRdbFX7k",
    "close-grip-lat-pulldown": "https://www.youtube.com/watch?v=-pj-1n9X3P0&t=13s",
    "conventional-deadlift": "https://www.youtube.com/watch?v=djJXkEnysDI",
    "dumbbell-concentration-curl": "https://www.youtube.com/watch?v=3Y7wWx8xGAw",
    "dumbbell-curl": "https://youtu.be/y0HRltrdcLw?t=95",
    "dumbbell-lateral-raise": "https://www.youtube.com/watch?v=oe5h5auBSIo",
    "dumbbell-row": "https://www.youtube.com/watch?v=D-k0Z2piOk4&t=2s",
    "ez-bar-curl": "https://www.youtube.com/watch?v=feSrwxsmfV4",
    "ez-bar-preacher-curl": "https://www.youtube.com/watch?v=ZSB9JdskZXc",
    "flat-barbell-bench-press": "https://youtu.be/Q7oYVC4uidE?t=220",
    "flat-dumbbell-bench-press": "https://www.youtube.com/watch?v=BZWIfncVw_c",
    "glute-ham-raise": "https://www.youtube.com/watch?v=Wfu_cqHZBGs",
    "hack-squat": "https://www.youtube.com/watch?v=iV1Wr9L5YMA",
    "incline-cable-flye": "https://www.youtube.com/watch?v=78m5bRCO69I",
    "incline-dumbbell-flye": "https://www.youtube.com/watch?v=bscXcMgQLWo",
    "incline-dumbbell-press": "https://www.youtube.com/watch?v=aewj4iEvEJI",
    "lat-pulldown": "https://www.youtube.com/watch?v=cvhllTSWimE",
    "leg-extension": "https://www.youtube.com/watch?v=yiEDToHWs2E&t=2s",
    "leg-press": "https://www.youtube.com/watch?v=shfjAySnCo4",
    "lying-leg-curl": "https://www.youtube.com/watch?v=VZlt4Bp37-U",
    "lying-triceps-extension": "https://www.youtube.com/watch?v=2azK5QfuWFk&t=95s",
    "machine-chest-press": "https://www.youtube.com/watch?v=rp3uCQjrGRI&t=38s",
    "machine-row": "https://www.youtube.com/watch?v=E3fu_osT39A",
    "overhead-press": "https://www.youtube.com/watch?v=wol7Hko8RhY",
    "pendlay-row": "https://www.youtube.com/watch?v=h4nkoayPFWw",
    "rack-chin": "https://www.youtube.com/watch?v=Iq3-trU7GLQ",
    "romanian-deadlift": "https://www.youtube.com/watch?v=90lWhg1YOxQ",
    "seated-cable-row": "https://www.youtube.com/watch?v=J7woEcgtArY&t=52s",
    "seated-calf-raise": "https://youtu.be/a-H71S8rXVA?t=149",
    "seated-dumbbell-shoulder-press": "https://youtu.be/zuhMWtTUEoE?t=286",
    "seated-leg-curl": "https://youtu.be/9lNE0vPaJS8?t=53",
    "seated-overhead-dumbbell-extension": "https://www.youtube.com/watch?v=YbX7Wd8jQ-Q",
    "spider-curl": "https://www.youtube.com/watch?v=PWhIhFut6Tc",
    "standing-calf-raise": "https://www.youtube.com/watch?v=5xpI4HtUCzs&t=75s",
    "stiff-legged-deadlift": "https://www.youtube.com/watch?v=Xy1O99wrKYE",
    "upright-row": "https://www.youtube.com/watch?v=K0dYqPCaO14",
    "weighted-dip": "https://www.youtube.com/watch?v=ybjGSN9IwaA",
    "weighted-pull-up": "https://www.youtube.com/watch?v=zoI1az_pWcE",
}


def slugify(name: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s or "exercise"


def alt(name: str, muscle: str) -> dict:
    return {"slug": slugify(name), "name": name, "primary_muscle": muscle}


def rx(
    ordinal: int,
    name: str,
    muscle: str,
    sets_min: int,
    sets_max: int,
    reps: str,
    rest_min: int = 0,
    rest_max: int = 0,
    *,
    cue: str = "",
    notes: str = "",
    alts: list[dict] | None = None,
    equipment: str = "",
) -> dict:
    slug = slugify(name)
    url = VIDEO_LINKS.get(slug, "")
    links = [{"kind": "primary_video", "label": f"{name} Demo", "url": url}] if url else []
    return {
        "ordinal": ordinal,
        "exercise_slug": slug,
        "exercise_name": name,
        "primary_muscle": muscle,
        "equipment_note": equipment,
        "alternatives": alts or [],
        "sets_min": sets_min,
        "sets_max": sets_max,
        "reps_display": reps,
        "rpe_min": 0,
        "rpe_max": 0,
        "rest_min": rest_min,
        "rest_max": rest_max,
        "goal": "",
        "short_cue": cue,
        "coaching_notes": notes,
        "swap_notes": "",
        "links": links,
    }


def straight_groups(items: list[dict]) -> list[dict]:
    return [
        {
            "ordinal": idx,
            "kind": "straight",
            "label": "",
            "rounds_min": 1,
            "rounds_max": 1,
            "pass_index": 1,
            "prescriptions": [item],
        }
        for idx, item in enumerate(items, start=1)
    ]


def day_slot(rel_day: int, title: str, kind: str, items: list[dict] | None = None, note: str = "") -> dict:
    return {
        "rel_day": rel_day,
        "week_num": 1,
        "day_in_week": rel_day,
        "block_ordinal": 1,
        "day_part": "full",
        "kind": kind,
        "title": title,
        "diet_note": "",
        "flavor_note": note,
        "groups": straight_groups(items or []) if kind == "training" else [],
    }


def build_gbr() -> dict:
    lower_a = [
        rx(1, "Barbell Back Squat", "Quads", 3, 4, "6-8", 180, 180, cue="1-2 RIR"),
        rx(
            1, "Romanian Deadlift", "Hamstrings & Glutes", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Lying Leg Curl", "Hamstrings & Glutes")],
        ),
        rx(1, "Leg Press", "Quads", 2, 3, "10-12", 120, 120),
        rx(
            1, "Seated Leg Curl", "Hamstrings & Glutes", 2, 3, "10-12", 120, 120,
            alts=[alt("Lying Leg Curl", "Hamstrings & Glutes")],
        ),
        rx(1, "Standing Calf Raise", "Calves", 3, 4, "6-8", 120, 120),
        rx(1, "Seated Calf Raise", "Calves", 2, 3, "10-12", 90, 120),
    ]
    upper_a = [
        rx(
            1, "Flat Barbell Bench Press", "Chest", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Flat Dumbbell Bench Press", "Chest")],
        ),
        rx(
            1, "Barbell Row", "Back", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Dumbbell Row", "Back")],
        ),
        rx(
            1, "Incline Dumbbell Press", "Chest", 2, 3, "10-12", 120, 120,
            alts=[alt("Overhead Press", "Shoulders")],
        ),
        rx(
            1, "Lat Pulldown", "Back", 2, 3, "10-12", 120, 120,
            alts=[alt("Chin-Up", "Back")],
        ),
        rx(1, "Cable Triceps Pushdown", "Triceps", 1, 2, "12-15", 90, 90),
        rx(
            1, "Barbell Curl", "Biceps", 1, 2, "12-15", 90, 90,
            alts=[alt("Dumbbell Curl", "Biceps")],
        ),
    ]
    lower_b = [
        rx(
            1, "Barbell Back Squat", "Quads", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Conventional Deadlift", "Back")],
        ),
        rx(
            1, "Romanian Deadlift", "Hamstrings & Glutes", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Lying Leg Curl", "Hamstrings & Glutes")],
        ),
        rx(1, "Leg Press", "Quads", 2, 3, "10-12", 120, 120),
        rx(
            1, "Seated Leg Curl", "Hamstrings & Glutes", 2, 3, "10-12", 120, 120,
            alts=[alt("Lying Leg Curl", "Hamstrings & Glutes")],
        ),
        rx(1, "Standing Calf Raise", "Calves", 3, 4, "6-8", 120, 120),
        rx(1, "Seated Calf Raise", "Calves", 2, 3, "10-12", 90, 120),
    ]
    upper_b = [
        rx(
            1, "Flat Barbell Bench Press", "Chest", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Flat Dumbbell Bench Press", "Chest")],
        ),
        rx(
            1, "Barbell Row", "Back", 3, 4, "6-8", 180, 180,
            cue="1-2 RIR", alts=[alt("Dumbbell Row", "Back")],
        ),
        rx(
            1, "Overhead Press", "Shoulders", 2, 3, "10-12", 120, 120,
            alts=[alt("Incline Dumbbell Press", "Chest")],
        ),
        rx(
            1, "Chin-Up", "Back", 2, 3, "10-12", 120, 120,
            alts=[alt("Lat Pulldown", "Back")],
        ),
        rx(1, "Cable Triceps Pushdown", "Triceps", 1, 2, "12-15", 90, 90),
        rx(
            1, "Dumbbell Curl", "Biceps", 1, 2, "12-15", 90, 90,
            alts=[alt("Barbell Curl", "Biceps")],
        ),
    ]

    return {
        "slug": "generic-bulking-routine",
        "name": "Generic Bulking Routine (Upper/Lower)",
        "author": "Lyle McDonald",
        "cycle_days": 7,
        "repeatable": True,
        "allow_block_reorder": False,
        "overview": "4-day upper/lower hypertrophy split (Lower/Upper/Off/Lower/Upper/Off/Off). Stop most sets ~1 rep short of failure and add weight once you hit the top of the rep range across all sets.",
        "default_rest_min": 90,
        "default_rest_max": 180,
        "reference_links": [],
        "blocks": [
            {
                "ordinal": 1,
                "name": "Upper/Lower Rotation",
                "week_start": 1,
                "week_end": 1,
                "description": "4 training days, 3 rest days per 7-day cycle.",
                "notes": "Start at the lower end of each set range and build up as recovery allows.",
            }
        ],
        "days": [
            day_slot(1, "Lower A", "training", lower_a, "Stop main sets 1-2 reps short of failure."),
            day_slot(2, "Upper A", "training", upper_a, "Stop main sets 1-2 reps short of failure."),
            day_slot(3, "Rest Day", "rest", note="Optional light cardio or mobility work."),
            day_slot(4, "Lower B", "training", lower_b, "Optional swap: Conventional Deadlift for heavy hinge."),
            day_slot(5, "Upper B", "training", upper_b, "Focus on smooth eccentric control and clean reps."),
            day_slot(6, "Rest Day", "rest", note="Recovery day."),
            day_slot(7, "Rest Day", "rest", note="Recovery day."),
        ],
    }


def build_phat() -> dict:
    upper_power = [
        rx(1, "Pendlay Row", "Back", 3, 3, "3-5", 180, 240, alts=[alt("Barbell Row", "Back")]),
        rx(1, "Weighted Pull-Up", "Back", 2, 2, "6-10", 120, 180, alts=[alt("Lat Pulldown", "Back")]),
        rx(1, "Rack Chin", "Back", 2, 2, "6-10", 120, 150, alts=[alt("Seated Cable Row", "Back")]),
        rx(1, "Flat Dumbbell Bench Press", "Chest", 3, 3, "3-5", 180, 240, alts=[alt("Flat Barbell Bench Press", "Chest")]),
        rx(1, "Weighted Dip", "Chest", 2, 2, "6-10", 120, 150),
        rx(1, "Seated Dumbbell Shoulder Press", "Shoulders", 3, 3, "6-10", 120, 150),
        rx(1, "EZ-Bar Curl", "Biceps", 3, 3, "6-10", 90, 120),
        rx(1, "Lying Triceps Extension", "Triceps", 3, 3, "6-10", 90, 120),
    ]
    lower_power = [
        rx(1, "Barbell Back Squat", "Quads", 3, 3, "3-5", 180, 300),
        rx(1, "Hack Squat", "Quads", 2, 2, "6-10", 120, 180),
        rx(1, "Leg Extension", "Quads", 2, 2, "6-10", 90, 120),
        rx(1, "Stiff-Legged Deadlift", "Hamstrings & Glutes", 3, 3, "5-8", 150, 180),
        rx(1, "Lying Leg Curl", "Hamstrings & Glutes", 2, 2, "6-10", 90, 120, alts=[alt("Glute-Ham Raise", "Hamstrings & Glutes")]),
        rx(1, "Standing Calf Raise", "Calves", 3, 3, "6-10", 90, 120),
        rx(1, "Seated Calf Raise", "Calves", 2, 2, "6-10", 60, 90),
    ]
    back_shoulders_hyp = [
        rx(1, "Pendlay Row", "Back", 6, 6, "3", 60, 90, cue="Speed work 65-70%", notes="Explosive concentric with 65-70% of power day load."),
        rx(1, "Rack Chin", "Back", 3, 3, "8-12", 90, 120),
        rx(1, "Seated Cable Row", "Back", 3, 3, "8-12", 90, 120),
        rx(1, "Dumbbell Row", "Back", 2, 2, "12-15", 60, 90, alts=[alt("Machine Row", "Back")]),
        rx(1, "Close-Grip Lat Pulldown", "Back", 2, 2, "15-20", 60, 90),
        rx(1, "Seated Dumbbell Shoulder Press", "Shoulders", 3, 3, "8-12", 90, 120),
        rx(1, "Upright Row", "Shoulders", 2, 2, "12-15", 60, 90),
        rx(1, "Dumbbell Lateral Raise", "Shoulders", 3, 3, "12-20", 60, 90, alts=[alt("Cable Lateral Raise", "Shoulders")]),
    ]
    lower_hyp = [
        rx(1, "Barbell Back Squat", "Quads", 6, 6, "3", 60, 90, cue="Speed work 65-70%", notes="Explosive concentric with 65-70% of power day load."),
        rx(1, "Hack Squat", "Quads", 3, 3, "8-12", 90, 120),
        rx(1, "Leg Press", "Quads", 2, 2, "12-15", 90, 120),
        rx(1, "Leg Extension", "Quads", 3, 3, "15-20", 60, 90),
        rx(1, "Romanian Deadlift", "Hamstrings & Glutes", 3, 3, "8-12", 90, 120),
        rx(1, "Lying Leg Curl", "Hamstrings & Glutes", 2, 2, "12-15", 60, 90),
        rx(1, "Seated Leg Curl", "Hamstrings & Glutes", 2, 2, "15-20", 60, 90),
        rx(1, "Standing Calf Raise", "Calves", 4, 4, "10-15", 60, 90),
        rx(1, "Seated Calf Raise", "Calves", 3, 3, "15-20", 60, 90),
    ]
    chest_arms_hyp = [
        rx(1, "Flat Dumbbell Bench Press", "Chest", 6, 6, "3", 60, 90, cue="Speed work 65-70%", notes="Explosive concentric with 65-70% of power day load."),
        rx(1, "Incline Dumbbell Press", "Chest", 3, 3, "8-12", 90, 120),
        rx(1, "Machine Chest Press", "Chest", 3, 3, "12-15", 60, 90),
        rx(1, "Incline Cable Flye", "Chest", 2, 2, "15-20", 60, 90, alts=[alt("Incline Dumbbell Flye", "Chest")]),
        rx(1, "EZ-Bar Preacher Curl", "Biceps", 3, 3, "8-12", 60, 90),
        rx(1, "Dumbbell Concentration Curl", "Biceps", 2, 2, "12-15", 60, 90),
        rx(1, "Spider Curl", "Biceps", 2, 2, "15-20", 60, 90),
        rx(1, "Seated Overhead Dumbbell Extension", "Triceps", 3, 3, "8-12", 60, 90),
        rx(1, "Cable Triceps Pushdown", "Triceps", 2, 2, "12-15", 60, 90),
        rx(1, "Cable Triceps Kickback", "Triceps", 2, 2, "15-20", 60, 90),
    ]

    return {
        "slug": "phat-5day",
        "name": "PHAT (Power Hypertrophy Adaptive Training)",
        "author": "Layne Norton",
        "cycle_days": 7,
        "repeatable": True,
        "allow_block_reorder": False,
        "overview": "5-day powerbuilding split combining 2 heavy power days (Days 1-2) with 3 explosive speed + high-volume hypertrophy days (Days 4-6).",
        "default_rest_min": 60,
        "default_rest_max": 180,
        "reference_links": [],
        "blocks": [
            {
                "ordinal": 1,
                "name": "Power & Hypertrophy Week",
                "week_start": 1,
                "week_end": 1,
                "description": "2 power days + 3 hypertrophy days per 7-day cycle.",
                "notes": "Rest 3-5 minutes on heavy power compounds; keep hypertrophy rest 60-90s.",
            }
        ],
        "days": [
            day_slot(1, "Upper Body Power", "training", upper_power, "Heavy compound focus. Rest 3-5m on primary lifts."),
            day_slot(2, "Lower Body Power", "training", lower_power, "Heavy compound focus. Rest 3-5m on squats."),
            day_slot(3, "Rest Day", "rest", note="Active recovery or optional LISS cardio."),
            day_slot(4, "Back & Shoulders Hypertrophy", "training", back_shoulders_hyp, "Open with 6x3 explosive speed rows at 65-70% load."),
            day_slot(5, "Lower Body Hypertrophy", "training", lower_hyp, "Open with 6x3 explosive speed squats at 65-70% load."),
            day_slot(6, "Chest & Arms Hypertrophy", "training", chest_arms_hyp, "Open with 6x3 explosive speed presses at 65-70% load."),
            day_slot(7, "Rest Day", "rest", note="Recovery day."),
        ],
    }


def main() -> None:
    SEEDS_DIR.mkdir(parents=True, exist_ok=True)
    for filename, payload in [("gbr.json", build_gbr()), ("phat.json", build_phat())]:
        out = SEEDS_DIR / filename
        out.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        print(f"wrote {out.relative_to(ROOT)} ({len(payload['days'])} days)")


if __name__ == "__main__":
    main()
