#!/usr/bin/env python3
"""Seed ~3 months (12 cycles, 48 workouts) of realistic Break-in Upper/Lower history.

Usage:
  python3 scripts/seed_dummy_data.py [--db data/heem.db]
"""

from __future__ import annotations

import argparse
from datetime import date, timedelta
import json
import random
import sqlite3
import time
import urllib.request
from pathlib import Path

DEFAULT_DB = Path(__file__).resolve().parent.parent / "data" / "heem.db"

# (start_weight_lb, end_weight_lb, step_lb, reps_lo, reps_hi)
PROGRESSION: dict[tuple[int, str], tuple[float, float, float, int, int]] = {
    # Day 1 — Upper A
    (1, "Bench Press"): (155.0, 180.0, 5.0, 6, 8),
    (1, "Cable Row"): (120.0, 145.0, 5.0, 6, 8),
    (1, "Incline Flye"): (30.0, 40.0, 2.5, 12, 15),
    (1, "Cable Pullover"): (50.0, 65.0, 2.5, 12, 15),
    (1, "Side Raise"): (22.5, 30.0, 2.5, 6, 8),
    (1, "Rear Raise"): (20.0, 27.5, 2.5, 6, 8),
    (1, "Biceps Curl"): (75.0, 90.0, 2.5, 6, 8),
    (1, "Triceps Extension"): (60.0, 75.0, 2.5, 6, 8),
    # Day 4 — Upper B
    (4, "Bench Press"): (155.0, 180.0, 5.0, 6, 8),
    (4, "Cable Row"): (120.0, 145.0, 5.0, 6, 8),
    (4, "Incline Flye"): (30.0, 40.0, 2.5, 12, 15),
    (4, "Cable Pullover"): (50.0, 65.0, 2.5, 12, 15),
    (4, "Side Raise"): (15.0, 20.0, 2.5, 12, 15),
    (4, "Rear Raise"): (12.5, 17.5, 2.5, 12, 15),
    (4, "Biceps Curl"): (75.0, 90.0, 2.5, 6, 8),
    (4, "Triceps Extension"): (60.0, 75.0, 2.5, 6, 8),
    # Day 2 — Lower A
    (2, "Squat"): (185.0, 225.0, 5.0, 6, 8),
    (2, "RDL"): (165.0, 205.0, 5.0, 6, 8),
    (2, "Leg Extension"): (110.0, 140.0, 5.0, 12, 15),
    (2, "Seated Leg Curl"): (95.0, 120.0, 5.0, 12, 15),
    (2, "Crunch"): (40.0, 60.0, 5.0, 6, 8),
    (2, "Back Extension"): (25.0, 45.0, 5.0, 6, 8),
    # Day 5 — Lower B
    (5, "Leg Press"): (270.0, 340.0, 10.0, 6, 8),
    (5, "Leg Curl"): (95.0, 120.0, 5.0, 6, 8),
    (5, "Leg Extension"): (110.0, 140.0, 5.0, 12, 15),
    (5, "Seated Leg Curl"): (95.0, 120.0, 5.0, 12, 15),
    (5, "Crunch"): (40.0, 60.0, 5.0, 6, 8),
    (5, "Back Extension"): (25.0, 45.0, 5.0, 6, 8),
}

# Realistic context tags & notes showcasing every banner/benchmark state
CONTEXT_EVENTS: dict[tuple[int, int], tuple[list[str], str]] = {
    (3, 2): (["poor_sleep"], "Only got 5 hours of sleep, bar felt heavy."),
    (5, 4): (["rushed"], "Only had 30 min, skipped arms at the end."),
    (7, 1): (["felt_strong"], "Great session, bench moved fast."),
    (9, 5): (["sore"], "Hamstrings tight from hiking, kept leg curls lighter."),
    (10, 2): (["fatigued"], "Long work week, stayed shy of failure."),
    (12, 1): (
        ["sick"],
        "Head cold — dropped 15-20 lb on compounds and cut curls short. Don't lower next week's targets!",
    ),
    (12, 2): (["felt_strong"], "Squats felt locked in — ready to bump to 230 next week."),
}


def round_to_step(value: float, step: float) -> float:
    return round(round(value / step) * step, 2)


def compute_sets(
    cycle: int,
    rel_day: int,
    ex_name: str,
    sets_count: int,
    tags: list[str],
) -> list[tuple[int, int, int]]:
    """Return list of (set_index, reps, weight_x100)."""
    start_w, end_w, step_w, rep_lo, rep_hi = PROGRESSION[(rel_day, ex_name)]

    # Double progression over 12 cycles (0..11)
    progress = (cycle - 1) / 11.0
    if cycle == 11 and rel_day == 1 and ex_name == "Bench Press":
        # Make Cycle 11 Day 1 Bench an explicit clean high-water mark: 8, 7, 7 @ 180
        return [(1, 8, 18000), (2, 7, 18000), (3, 7, 18000)]

    weight = round_to_step(start_w + (end_w - start_w) * progress, step_w)
    span = rep_hi - rep_lo + 1
    base_reps = rep_lo + ((cycle - 1 + (1 if rel_day in (4, 5) else 0)) % span)

    # Apply realistic dip on flagged compromised sessions
    if cycle == 12 and rel_day == 1:
        if ex_name == "Bench Press":
            return [(1, 7, 16000), (2, 6, 16000), (3, 6, 16000)]
        weight = max(step_w, round_to_step(weight * 0.88, step_w))
        base_reps = max(rep_lo, base_reps - 1)
    elif "poor_sleep" in tags or "fatigued" in tags:
        weight = max(step_w, round_to_step(weight * 0.95, step_w))
        base_reps = max(rep_lo, base_reps - 1)
    elif "sore" in tags and "Leg Curl" in ex_name:
        weight = max(step_w, round_to_step(weight * 0.85, step_w))
        base_reps = rep_lo
    elif "felt_strong" in tags:
        base_reps = min(rep_hi, base_reps + 1)

    weight_x100 = int(round(weight * 100))
    out: list[tuple[int, int, int]] = []
    for idx in range(1, sets_count + 1):
        # Slight natural rep decay on later sets (e.g. 8, 7, 7)
        if sets_count >= 3 and idx == 2 and base_reps > rep_lo and (cycle + idx) % 2 == 0:
            reps = base_reps - 1
        elif sets_count >= 3 and idx == 3 and base_reps > rep_lo:
            reps = base_reps - 1
        else:
            reps = base_reps
        out.append((idx, reps, weight_x100))
    return out


def _lerp_anchors(day_idx: int, anchors: list[tuple[int, float]]) -> float:
    if day_idx <= anchors[0][0]:
        return anchors[0][1]
    for i in range(1, len(anchors)):
        d0, w0 = anchors[i - 1]
        d1, w1 = anchors[i]
        if day_idx <= d1:
            t = (day_idx - d0) / float(d1 - d0) if d1 > d0 else 1.0
            return w0 + (w1 - w0) * t
    return anchors[-1][1]


def generate_year_bodyweight(end_date: date = date(2026, 12, 29)) -> list[dict[str, object]]:
    """Generate a realistic deterministic 1-year cut -> bulk -> cut bodyweight series.

    Includes initial glycogen drops, cortisol/water stalls followed by whooshes, a 2-week
    diet break, weekend eating drift, correlated AR(1) water retention, travel/holiday spikes,
    a 6-day vacation gap with no weigh-ins, and an accidental maintenance plateau during the bulk.
    """
    rng = random.Random(1337)
    start_date = end_date - timedelta(days=364)

    # Underlying tissue + phase-dependent glycogen/water baseline (days 0..364)
    anchors: list[tuple[int, float]] = [
        # Cut 1 (209.5 -> ~180.2)
        (0, 209.5),
        (10, 205.0),   # initial glycogen/water drop
        (26, 201.0),   # steady deficit
        (36, 200.6),   # cortisol/water stall
        (39, 198.0),   # whoosh (-2.6 lb)
        (42, 197.2),
        (45, 199.4),   # 2-week diet break glycogen rebound
        (56, 199.2),   # diet break maintenance
        (62, 196.5),   # post-break water drop
        (89, 190.4),   # deficit (wedding spike overlaid at days 76..80)
        (96, 190.1),   # mid-cut plateau
        (99, 187.7),   # whoosh
        (105, 186.5),
        (124, 183.0),  # slower late-cut loss
        (135, 182.6),  # stubborn 11-day stall
        (139, 180.4),  # final whoosh
        (145, 180.2),
        # Lean Bulk (180.2 -> 195.2)
        (154, 183.4),  # surplus transition glycogen/gut-content jump
        (220, 189.6),  # lean bulk (vacation gap 185..190 + post-travel bump)
        (238, 189.9),  # accidental maintenance plateau
        (278, 195.2),  # surplus resumed
        # Cut 2 (195.2 -> ~183.8)
        (286, 192.2),  # initial water drop
        (315, 188.2),  # cut (holiday feast spike overlaid at days 300..304)
        (326, 187.6),  # 10-day plateau
        (329, 185.4),  # whoosh
        (334, 186.2),  # slight rebound before final 30D stretch
        (352, 185.2),  # 30D cut (carb/sodium spike overlaid at days 346..348)
        (357, 185.0),  # 5-day mini-stall
        (361, 183.6),  # late whoosh
        (364, 183.8),
    ]

    milestones = {
        0: "Cut start",
        39: "Whoosh",
        42: "2-week diet break",
        76: "Wedding travel",
        139: "Post-whoosh fasted",
        145: "Bulk start",
        191: "Post-vacation",
        220: "Plateau check-in",
        278: "Second cut start",
        300: "Holiday feast",
        346: "Big carb dinner",
        361: "Post-whoosh fasted",
        364: "Morning fasted",
    }

    # Short-lived transient spikes: (start_day, peak_lb, decay_days)
    spikes: list[tuple[int, float, int]] = [
        (76, 3.0, 4),   # wedding weekend travel
        (191, 2.6, 5),  # post-vacation water retention
        (270, 1.8, 3),  # salty restaurant dinner near bulk peak
        (300, 3.4, 5),  # holiday feast
        (346, 2.4, 4),  # 30D carb/sodium spike
    ]

    water = 0.0
    entries: list[dict[str, object]] = []
    for day_idx in range(365):
        # Update correlated AR(1) water retention every calendar day
        water = max(-1.8, min(2.2, 0.62 * water + rng.gauss(0.0, 0.55)))

        # 6-day vacation gap with no scale access
        if 185 <= day_idx <= 190:
            continue

        # Realistic ~85% adherence on non-milestone days
        if day_idx not in milestones and rng.random() < 0.15:
            continue

        cur_date = start_date + timedelta(days=day_idx)
        base = _lerp_anchors(day_idx, anchors)

        # Transient travel/holiday/carb spikes with exponential-like decay
        spike_lb = 0.0
        for s_start, s_peak, s_days in spikes:
            delta = day_idx - s_start
            if 0 <= delta <= s_days:
                spike_lb += s_peak * ((s_days - delta + 1) / float(s_days + 1))

        # Weekend eating cycle: heavier Sun/Mon, leaner Wed/Thu
        wd = cur_date.weekday()  # Mon=0 .. Sun=6
        if wd in (6, 0):
            weekend_lb = rng.uniform(0.35, 0.85)
        elif wd in (2, 3):
            weekend_lb = -0.25
        else:
            weekend_lb = 0.0

        noise = rng.gauss(0.0, 0.35)
        weight = round(max(178.0, min(213.0, base + water + spike_lb + weekend_lb + noise)), 1)
        entries.append({
            "date": cur_date.isoformat(),
            "weight": weight,
            "weight_x100": int(round(weight * 100)),
            "notes": milestones.get(day_idx, ""),
        })
    return entries


def seed_bodyweight_db(conn: sqlite3.Connection, entries: list[dict[str, object]]) -> int:
    now_sec = int(time.time())
    with conn:
        for e in entries:
            conn.execute(
                """
                INSERT INTO bodyweight_entries(measured_date, weight_x100, recorded_at, notes)
                VALUES(?, ?, ?, ?)
                ON CONFLICT(measured_date) DO UPDATE SET
                    weight_x100 = excluded.weight_x100,
                    recorded_at = excluded.recorded_at,
                    notes = excluded.notes
                """,
                (e["date"], e["weight_x100"], now_sec, e["notes"]),
            )
    return len(entries)


def seed_bodyweight_api(api_url: str, entries: list[dict[str, object]]) -> str:
    url = api_url.rstrip("/") + "/api/bodyweight/import"
    payload = json.dumps({"entries": entries, "overwrite": True}).encode("utf-8")
    req = urllib.request.Request(url, data=payload, method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read().decode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=DEFAULT_DB)
    parser.add_argument("--bodyweight-only", action="store_true", help="Only seed bodyweight entries into --db")
    parser.add_argument("--api-url", type=str, default="", help="POST 1-year bodyweight series to <url>/api/bodyweight/import")
    args = parser.parse_args()

    bw_entries = generate_year_bodyweight()
    if args.api_url:
        result = seed_bodyweight_api(args.api_url, bw_entries)
        print(f"Imported {len(bw_entries)} bodyweight entries to {args.api_url}: {result}")
        return

    if not args.db.exists():
        raise SystemExit(f"Database not found: {args.db}")

    conn = sqlite3.connect(str(args.db), timeout=10.0)
    conn.execute("PRAGMA foreign_keys = ON;")
    if args.bodyweight_only:
        count = seed_bodyweight_db(conn, bw_entries)
        conn.close()
        print(f"Seeded {count} bodyweight entries into {args.db}")
        return

    cur = conn.cursor()

    prog = cur.execute("SELECT id FROM programs WHERE slug = 'generic-bulking-routine'").fetchone()
    if not prog:
        raise SystemExit("generic-bulking-routine program not found in DB")
    prog_id = prog[0]

    slot_rows = cur.execute(
        """
        SELECT id, rel_day
        FROM day_slots
        WHERE program_id = ? AND kind = 'training'
        ORDER BY rel_day
        """,
        (prog_id,),
    ).fetchall()
    slots = [(row[0], row[1]) for row in slot_rows]
    assert [rd for _, rd in slots] == [1, 2, 4, 5], f"Unexpected Break-in training days: {slots}"

    # Load prescriptions per day_slot_id
    rx_by_slot: dict[int, list[tuple[int, int, str, int]]] = {}
    for slot_id, _ in slots:
        rows = cur.execute(
            """
            SELECT p.id, p.primary_exercise_id, e.name, p.sets_min
            FROM prescriptions p
            JOIN exercise_groups g ON g.id = p.group_id
            JOIN exercises e ON e.id = p.primary_exercise_id
            WHERE g.day_slot_id = ?
            ORDER BY g.ordinal, p.ordinal
            """,
            (slot_id,),
        ).fetchall()
        rx_by_slot[slot_id] = [(r[0], r[1], r[2], r[3]) for r in rows]

    now_sec = int(time.time())
    start_epoch = now_sec - 86 * 86400

    workouts_added = 0
    sessions_added = 0
    sets_added = 0

    with conn:
        cur.execute("UPDATE program_runs SET active = 0 WHERE active = 1")
        cur.execute(
            """
            INSERT INTO program_runs(program_id, cycle_number, current_rel_day, block_order_json, started_at, active)
            VALUES(?, 13, 1, '[]', ?, 1)
            """,
            (prog_id, start_epoch),
        )
        run_id = cur.lastrowid

        for cycle in range(1, 13):
            for slot_id, rel_day in slots:
                day_offset = (cycle - 1) * 7 + (rel_day - 1)
                started_at = start_epoch + day_offset * 86400 + 17 * 3600  # ~5 PM local-ish
                completed_at = started_at + 52 * 60

                tags, note = CONTEXT_EVENTS.get((cycle, rel_day), ([], ""))
                tags_json = json.dumps(tags)

                cur.execute(
                    """
                    INSERT INTO workout_logs(run_id, day_slot_id, rel_day, cycle_number, started_at, completed_at, notes, tags_json)
                    VALUES(?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (run_id, slot_id, rel_day, cycle, started_at, completed_at, note, tags_json),
                )
                workout_id = cur.lastrowid
                workouts_added += 1

                for rx_id, ex_id, ex_name, sets_min in rx_by_slot[slot_id]:
                    # Cycle 5 Day 4: rushed -> skipped arms at the end
                    if (cycle, rel_day) == (5, 4) and ex_name in ("Biceps Curl", "Triceps Extension"):
                        continue

                    # Cycle 12 Day 1: sick -> cut curls short (1 set instead of 2)
                    effective_sets = sets_min
                    if (cycle, rel_day) == (12, 1) and ex_name in ("Biceps Curl", "Triceps Extension"):
                        effective_sets = 1

                    cur.execute(
                        """
                        INSERT INTO exercise_sessions(workout_log_id, prescription_id, exercise_id, round_index, status, completed_at, notes)
                        VALUES(?, ?, ?, 1, 'completed', ?, '')
                        """,
                        (workout_id, rx_id, ex_id, completed_at),
                    )
                    session_id = cur.lastrowid
                    sessions_added += 1

                    for set_idx, reps, weight_x100 in compute_sets(cycle, rel_day, ex_name, effective_sets, tags):
                        cur.execute(
                            """
                            INSERT INTO set_entries(session_id, set_index, reps, weight_x100, load_mode, rpe_tenth, completed)
                            VALUES(?, ?, ?, ?, 0, 0, 1)
                            """,
                            (session_id, set_idx, reps, weight_x100),
                        )
                        sets_added += 1

    bw_count = seed_bodyweight_db(conn, bw_entries)
    conn.close()
    print(f"Seeded run_id={run_id} (active at Cycle 13 Day 1)")
    print(f"Added: {workouts_added} workouts, {sessions_added} exercise_sessions, {sets_added} set_entries, {bw_count} bodyweight_entries")


if __name__ == "__main__":
    main()
