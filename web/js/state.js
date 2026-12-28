// Shared constants, app state, and pure formatting/parsing helpers.

export const QUEUE_KEY = 'gym_tracker_offline_queue_v1';
export const CACHE_KEY_DAY = 'gym_tracker_cached_day_v1';
export const SHOW_INFO_KEY = 'gym_tracker_show_info_v1';

export const RPE_TABLE = [
  { val: '6.0', desc: 'Warm-up weight, fast bar speed (4+ RIR)' },
  { val: '7.0', desc: 'Challenging warm-up or speed set (3 RIR)' },
  { val: '8.0', desc: '2 reps left in the tank' },
  { val: '8.5', desc: '1-2 reps left in the tank' },
  { val: '9.0', desc: '1 rep left in the tank' },
  { val: '9.5', desc: 'Could maybe grind 1 more rep' },
  { val: '10', desc: 'Maximal effort, 0 reps left in the tank' },
];

export const WORKOUT_TAGS = [
  { key: 'incomplete', label: 'Incomplete', kind: 'warn' },
  { key: 'sick', label: 'Sick', kind: 'warn' },
  { key: 'fatigued', label: 'Fatigued', kind: 'warn' },
  { key: 'poor_sleep', label: 'Poor Sleep', kind: 'warn' },
  { key: 'rushed', label: 'Rushed', kind: 'warn' },
  { key: 'sore', label: 'Sore / Tweaked', kind: 'warn' },
  { key: 'felt_strong', label: 'Felt Strong', kind: 'good' },
];

export const BODY_PARTS = [
  'Chest',
  'Back',
  'Shoulders',
  'Quads',
  'Hamstrings & Glutes',
  'Biceps',
  'Triceps',
  'Calves',
  'Abs',
];

export const CARDIO_COLORS = {
  warmup: '#b91c1c',
  work: '#f4f4f6',
  recovery: '#f87171',
  rest: '#a1a1aa',
  steady: '#dc2626',
  cooldown: '#71717a',
};

export const CARDIO_MODALITIES = ['Incline Walk', 'Bike', 'StairMaster', 'Rower', 'Elliptical', 'Run'];
export const LOAD_MODE_LABELS = ['Weighted', 'Bodyweight', 'Assisted'];

export const state = {
  tab: 'today',
  dayData: null,
  programs: [],
  scheduleSlug: null,
  scheduleData: null,
  scheduleEditMode: false,
  scheduleBlockId: 0,
  scheduleWeekNum: 0,
  scheduleSearch: '',
  programDirty: false,
  exercises: [],
  exLibCategory: 'All',
  exLibSearch: '',
  exLibNotesOnly: false,
  exLibShowNew: false,
  cardioProtocols: [],
  cardioLogs: [],
  cardioSound: true,
  cardioAudioCtx: null,
  cardioRunner: null,
  selectedExerciseId: 0,
  historyRounds: [],
  historyMode: 'recent', // 'recent' | 'cardio' | 'exercise'
  histCategory: 'All',
  histSearch: '',
  histLoggedOnly: true,
  recentWorkouts: [],
  reviewShownFor: 0,
  restSecLeft: 0,
  restTimerId: null,
  syncing: false,
  showInfo: localStorage.getItem(SHOW_INFO_KEY) === '1',
  customBlockSeq: [],
  drafts: new Map(), // key `${day_slot_id}:${rx_id}`
  contextDrafts: new Map(), // key `${day_slot_id}`
};

// Cross-module callbacks registered once in main.js to avoid circular imports.
export const hooks = {
  renderToday: () => {},
  loadToday: () => {},
  renderHistory: () => {},
  loadHistoryTab: () => {},
  loadWorkoutForEdit: () => {},
  openCardioModal: () => {},
};

export function tagMeta(key) {
  return WORKOUT_TAGS.find((t) => t.key === key) || { key, label: key, kind: 'warn' };
}

export function fmtWeight(x100) {
  if (!x100) return '';
  const v = x100 / 100;
  return String(v);
}

export function parseWeightX100(str) {
  const clean = String(str || '').trim();
  if (!clean) return 0;
  const n = Number(clean);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function fmtRest(minS, maxS) {
  if (!minS && !maxS) return '';
  const f = (s) => (s >= 60 && s % 60 === 0 ? `${s / 60}m` : `${s}s`);
  return minS === maxS ? f(minS) : `${f(minS)}-${f(maxS)}`;
}

export function fmtRpe(minT, maxT) {
  if (!minT && !maxT) return '';
  const f = (t) => (t % 10 === 0 ? String(t / 10) : (t / 10).toFixed(1));
  return minT === maxT ? f(minT) : `${f(minT)}-${f(maxT)}`;
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function fmtDurationHuman(sec) {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
}

export function parseSetsRange(str, fallbackMin, fallbackMax) {
  const clean = String(str || '').trim();
  const m = clean.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m) return { sets_min: fallbackMin, sets_max: fallbackMax };
  const lo = Math.max(1, parseInt(m[1], 10));
  const hi = m[2] ? Math.max(lo, parseInt(m[2], 10)) : lo;
  return { sets_min: lo, sets_max: hi };
}

export function formatSetsRange(sMin, sMax) {
  return sMin === sMax ? String(sMin) : `${sMin}-${sMax}`;
}
