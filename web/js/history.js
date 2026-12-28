// History view: Recent Workouts, Cardio Logs, By Exercise rounds, and Off-Device Backups.
import { BODY_PARTS, LOAD_MODE_LABELS, fmtWeight, hooks, state } from './state.js';
import { el, iconSvg, renderTagMini } from './ui.js';
import { apiGet } from './api.js';
import { openExerciseEditor } from './picker.js';
import { loadCardioLogs, renderCardioLogRow } from './cardio.js';

export async function loadRecentWorkouts() {
  try { state.recentWorkouts = await apiGet('/api/workouts/recent?limit=30'); }
  catch { state.recentWorkouts = []; }
}

export async function loadExercises() {
  try {
    state.exercises = await apiGet('/api/exercises');
    if (!state.selectedExerciseId && state.exercises.length) state.selectedExerciseId = state.exercises[0].id;
    await loadExerciseHistory(state.selectedExerciseId);
  } catch { /* offline */ }
  renderHistory();
}

export async function loadExerciseHistory(exId) {
  if (!exId) { state.historyRounds = []; return; }
  try { state.historyRounds = await apiGet(`/api/exercises/${exId}/history?limit=40`); }
  catch { state.historyRounds = []; }
}

export async function loadHistoryTab() {
  if (state.historyMode === 'recent') {
    await loadRecentWorkouts();
    renderHistory();
  } else if (state.historyMode === 'cardio') {
    await loadCardioLogs();
    renderHistory();
  } else {
    await loadExercises();
  }
}

export function renderHistory() {
  const root = document.getElementById('view-history');
  const nodes = [
    el('div', { class: 'card' }, [
      el('h3', { text: 'Off-Device Backups' }),
      el('p', { text: 'Download your complete workout history directly from the SQLite server.' }),
      el('div', { class: 'backup-grid', style: 'margin-top:10px' }, [
        el('a', { class: 'btn', href: '/api/export/json', download: 'bloodwork_backup.json' }, [iconSvg('download'), 'Export JSON']),
        el('a', { class: 'btn', href: '/api/export/db', download: 'bloodwork.db' }, [iconSvg('download'), 'Export SQLite']),
      ]),
    ]),
    el('div', { class: 'seg-switch three' }, [
      el('button', { class: `seg-btn ${state.historyMode === 'recent' ? 'active' : ''}`, type: 'button', text: 'Workouts', onclick: () => { state.historyMode = 'recent'; loadHistoryTab(); } }),
      el('button', { class: `seg-btn ${state.historyMode === 'cardio' ? 'active' : ''}`, type: 'button', text: 'Cardio', onclick: () => { state.historyMode = 'cardio'; loadHistoryTab(); } }),
      el('button', { class: `seg-btn ${state.historyMode === 'exercise' ? 'active' : ''}`, type: 'button', text: 'By Exercise', onclick: () => { state.historyMode = 'exercise'; loadHistoryTab(); } }),
    ]),
  ];

  if (state.historyMode === 'cardio') {
    nodes.push(el('div', { style: 'margin-bottom:10px' }, [
      el('button', { class: 'btn-primary', type: 'button', onclick: () => hooks.openCardioModal() }, [iconSvg('timer'), 'Start / Log Cardio']),
    ]));
    if (!state.cardioLogs.length) nodes.push(el('div', { class: 'card' }, [el('p', { text: 'No cardio sessions logged yet.' })]));
    else for (const c of state.cardioLogs) nodes.push(renderCardioLogRow(c, false));
    root.replaceChildren(...nodes);
    return;
  }

  if (state.historyMode === 'recent') {
    if (!state.recentWorkouts.length) {
      nodes.push(el('div', { class: 'card' }, [el('p', { text: 'No completed workouts yet.' })]));
    } else {
      for (const w of state.recentWorkouts) {
        const dt = w.completed_at ? new Date(w.completed_at * 1000).toLocaleDateString() : '';
        const countLabel = w.total_exercises > 0 ? `${w.logged_exercises}/${w.total_exercises} ex` : 'Rest/Note';
        nodes.push(el('div', { class: 'hist-round' }, [
          el('div', { class: 'hist-top' }, [
            el('div', { style: 'display:flex;align-items:center;flex-wrap:wrap;gap:6px' }, [
              el('strong', { text: `Cycle ${w.cycle_number} · Day ${w.rel_day} — ${w.title}` }),
              ...(w.tags || []).map((t) => renderTagMini(t)),
            ]),
            el('span', { class: 'hist-meta', text: `${dt} · ${countLabel}` }),
          ]),
          w.notes ? el('div', { class: 'hist-note', text: w.notes }) : null,
          el('div', { class: 'card-actions' }, [
            el('button', { class: 'btn-chip active', type: 'button', text: 'Edit', onclick: () => hooks.loadWorkoutForEdit(w.workout_log_id) }),
          ]),
        ]));
      }
    }
    root.replaceChildren(...nodes);
    return;
  }

  const searchInput = el('input', {
    class: 'search-input', type: 'text', placeholder: 'Search exercises...',
    value: state.histSearch,
    oninput: (e) => { state.histSearch = e.target.value; renderHistory(); },
  });
  const catRow = el('div', { class: 'picker-cats' }, ['All', ...BODY_PARTS].map((cat) => {
    const cnt = state.exercises.filter((ex) => {
      if (state.histLoggedOnly && !(ex.logged_count > 0)) return false;
      if (cat !== 'All' && ex.primary_muscle !== cat) return false;
      return true;
    }).length;
    return el('button', {
      class: `btn-chip ${state.histCategory === cat ? 'active' : ''}`, type: 'button',
      text: `${cat} (${cnt})`, onclick: () => { state.histCategory = cat; renderHistory(); },
    });
  }));

  const q = state.histSearch.trim().toLowerCase();
  const visibleExs = state.exercises.filter((ex) => {
    if (state.histLoggedOnly && !(ex.logged_count > 0)) return false;
    if (state.histCategory !== 'All' && ex.primary_muscle !== state.histCategory) return false;
    if (q && !ex.name.toLowerCase().includes(q)) return false;
    return true;
  });

  nodes.push(el('div', { class: 'card' }, [
    el('div', { class: 'hist-filter-row' }, [
      searchInput,
      el('button', {
        class: `btn-chip ${state.histLoggedOnly ? 'active' : ''}`, type: 'button',
        style: 'white-space:nowrap;min-height:44px',
        text: state.histLoggedOnly ? 'Logged Only' : 'All Exercises',
        onclick: () => { state.histLoggedOnly = !state.histLoggedOnly; renderHistory(); },
      }),
    ]),
    catRow,
    el('div', { class: 'hist-ex-grid' }, visibleExs.length ? visibleExs.map((ex) =>
      el('button', {
        class: `picker-item ${ex.id === state.selectedExerciseId ? 'active' : ''}`, type: 'button',
        onclick: async () => {
          state.selectedExerciseId = ex.id;
          await loadExerciseHistory(ex.id);
          renderHistory();
        },
      }, [
        el('span', { text: ex.name }),
        el('span', { class: 'picker-item-meta', text: ex.logged_count ? `${ex.logged_count} rounds` : ex.primary_muscle }),
      ])
    ) : [el('p', { style: 'margin:4px 0', text: 'No matching exercises.' })]),
  ]));

  const selectedEx = state.exercises.find((e) => e.id === state.selectedExerciseId);
  if (selectedEx) {
    nodes.push(el('div', { class: 'card ex-selected-card' }, [
      el('div', { class: 'day-header-top' }, [
        el('div', {}, [
          el('h3', { text: selectedEx.name }),
          el('p', { text: `${selectedEx.primary_muscle} · ${LOAD_MODE_LABELS[selectedEx.default_load_mode] || 'Weighted'}` }),
        ]),
        el('button', { class: 'btn-chip active', type: 'button', text: 'Edit', onclick: () => openExerciseEditor(selectedEx, () => renderHistory()) }),
      ]),
      selectedEx.custom_notes ? el('div', { class: 'ex-custom-note', text: selectedEx.custom_notes }) : null,
      selectedEx.custom_video_url ? el('div', { style: 'margin-top:6px' }, [
        el('a', { class: 'pill-link', href: selectedEx.custom_video_url, target: '_blank', rel: 'noopener' }, [iconSvg('play'), 'Demo Video']),
      ]) : null,
    ]));
  }

  if (!state.historyRounds.length) {
    nodes.push(el('div', { class: 'card' }, [el('p', { text: 'No completed rounds logged for this exercise yet.' })]));
  } else {
    for (const r of state.historyRounds) {
      const dt = r.completed_at ? new Date(r.completed_at * 1000).toLocaleDateString() : '';
      nodes.push(el('div', { class: 'hist-round' }, [
        el('div', { class: 'hist-top' }, [
          el('div', { style: 'display:flex;align-items:center;flex-wrap:wrap;gap:6px' }, [
            el('strong', { text: `Cycle ${r.cycle_number} · Day ${r.rel_day}` }),
            ...(r.tags || []).map((t) => renderTagMini(t)),
          ]),
          el('span', { class: 'hist-meta', text: dt }),
        ]),
        r.substituted_for_name ? el('div', { class: 'sub-badge', text: `Subbed for ${r.substituted_for_name}` }) : null,
        el('div', { class: 'hist-summary', text: r.summary || '—' }),
        el('div', { class: 'hist-sets', text: r.sets.map((s) => `S${s.set_index}: ${s.reps} × ${s.load_mode === 1 ? 'BW' : fmtWeight(s.weight_x100) || '0'}`).join('  ·  ') }),
        el('div', { class: 'card-actions' }, [
          el('button', { class: 'btn-chip', type: 'button', text: 'Edit Workout', onclick: () => hooks.loadWorkoutForEdit(r.workout_log_id) }),
        ]),
      ]));
    }
  }

  root.replaceChildren(...nodes);
}
