// Active workout (Today) view, drafts, rest timer, swap flow, context tags, and review modal.
import {
  CACHE_KEY_DAY, SHOW_INFO_KEY, WORKOUT_TAGS,
  fmtRest, fmtRpe, fmtWeight, hooks, parseWeightX100, state,
} from './state.js';
import { el, iconSvg, openRpeModal, renderTagMini, showToast, updateTabs, uuid } from './ui.js';
import { apiGet, apiJson, enqueueMutation, flushQueue, updateSyncBadge } from './api.js';
import { openExerciseEditor, openExercisePickerModal } from './picker.js';
import { renderCardioLogRow } from './cardio.js';

function draftKey(slotId, rxId) { return `${slotId}:${rxId}`; }

function getOrInitDraft(slotId, rx) {
  const key = draftKey(slotId, rx.id);
  if (state.drafts.has(key)) return state.drafts.get(key);

  let sets = [];
  let exercise_id = rx.primary_exercise_id;
  let exercise_name = rx.primary_exercise_name;
  let load_mode = rx.default_load_mode || 0;
  let exercise_notes = rx.exercise_notes || '';
  let exercise_video_url = rx.exercise_video_url || '';
  let notes = '';

  const bm = rx.benchmark;
  const bmSets = bm && bm.compromised && bm.clean_sets && bm.clean_sets.length > 0
    ? bm.clean_sets
    : (bm && bm.sets ? bm.sets : []);
  const defaultReps = /^\d+$/.test(rx.reps_display) ? rx.reps_display : '';

  if (rx.current_session && rx.current_session.sets && rx.current_session.sets.length > 0) {
    exercise_id = rx.current_session.exercise_id;
    exercise_name = rx.current_session.exercise_name || rx.primary_exercise_name;
    notes = rx.current_session.notes || '';
    load_mode = rx.current_session.sets[0].load_mode || 0;
    sets = rx.current_session.sets.map((s, idx) => {
      const bmSet = bmSets[idx] || bmSets[bmSets.length - 1] || null;
      const prefillReps = !s.completed && !s.reps
        ? (bmSet && bmSet.reps ? String(bmSet.reps) : defaultReps)
        : (s.reps ? String(s.reps) : '');
      return {
        set_index: idx + 1,
        weight_str: s.load_mode === 1 ? '' : fmtWeight(s.weight_x100),
        reps_str: prefillReps,
        load_mode: s.load_mode || 0,
        completed: !!s.completed,
      };
    });
  } else {
    const targetCount = bmSets.length > 0
      ? Math.max(rx.sets_min || 1, bmSets.length)
      : Math.max(1, rx.sets_min || 3);
    if (bmSets.length > 0 && rx.default_load_mode == null) load_mode = bmSets[0].load_mode || 0;
    for (let i = 0; i < targetCount; i++) {
      const bmSet = bmSets[i] || bmSets[bmSets.length - 1] || null;
      sets.push({
        set_index: i + 1,
        weight_str: bmSet && bmSet.load_mode !== 1 ? fmtWeight(bmSet.weight_x100) : '',
        reps_str: bmSet && bmSet.reps ? String(bmSet.reps) : defaultReps,
        load_mode,
        completed: false,
      });
    }
  }

  const draft = {
    exercise_id, exercise_name, exercise_notes, exercise_video_url,
    override_benchmark: undefined, load_mode, notes, sets, editing_sets: false,
  };
  state.drafts.set(key, draft);
  return draft;
}

function saveDraftToServer(part, rx, group, markCompleted = false) {
  const draft = getOrInitDraft(part.day_slot.id, rx);
  if (draft._saveTimer) {
    clearTimeout(draft._saveTimer);
    draft._saveTimer = null;
  }
  const run = state.dayData.run;
  const allDone = draft.sets.length > 0 && draft.sets.every((s) => s.completed);
  const status = markCompleted || allDone ? 'completed' : 'in_progress';

  const payloadSets = draft.sets.map((s, idx) => ({
    id: 0, session_id: 0, set_index: idx + 1,
    reps: parseInt(s.reps_str, 10) || 0,
    weight_x100: draft.load_mode === 1 ? 0 : parseWeightX100(s.weight_str),
    load_mode: draft.load_mode, rpe_tenth: 0, completed: !!s.completed,
  }));

  enqueueMutation('PUT', '/api/workouts/session', {
    mutation_id: uuid(), run_id: run.id, day_slot_id: part.day_slot.id,
    rel_day: state.dayData.logical_rel_day, cycle_number: run.cycle_number,
    prescription_id: rx.id, exercise_id: draft.exercise_id,
    round_index: group.pass_index || 1, status, notes: draft.notes || '', sets: payloadSets,
  });
}

function scheduleSaveDraft(part, rx, group) {
  const draft = getOrInitDraft(part.day_slot.id, rx);
  if (draft._saveTimer) clearTimeout(draft._saveTimer);
  draft._saveTimer = setTimeout(() => {
    draft._saveTimer = null;
    saveDraftToServer(part, rx, group);
  }, 350);
}

function getOrInitContextDraft(part) {
  const key = String(part.day_slot.id);
  if (state.contextDrafts.has(key)) return state.contextDrafts.get(key);
  const cd = { tags: new Set(part.workout_tags || []), notes: part.workout_notes || '' };
  state.contextDrafts.set(key, cd);
  return cd;
}

function saveContextToServer(part) {
  const run = state.dayData.run;
  const cd = getOrInitContextDraft(part);
  enqueueMutation('PUT', '/api/workouts/context', {
    mutation_id: uuid(), run_id: run.id, day_slot_id: part.day_slot.id,
    rel_day: state.dayData.logical_rel_day, cycle_number: run.cycle_number,
    tags: Array.from(cd.tags), notes: cd.notes || '',
  });
}

function startRestTimer(seconds) {
  if (!seconds || seconds <= 0) return;
  state.restSecLeft = seconds;
  const box = document.getElementById('rest-timer');
  const out = document.getElementById('rest-countdown');
  box.classList.remove('hidden');
  clearInterval(state.restTimerId);
  const tick = () => {
    const m = Math.floor(state.restSecLeft / 60);
    const s = state.restSecLeft % 60;
    out.textContent = `${m}:${String(s).padStart(2, '0')}`;
    if (state.restSecLeft <= 0) {
      clearInterval(state.restTimerId);
      box.classList.add('hidden');
      showToast('Rest complete — next set!');
      if (navigator.vibrate) navigator.vibrate([180, 80, 180]);
    }
    state.restSecLeft -= 1;
  };
  tick();
  state.restTimerId = setInterval(tick, 1000);
}

export async function loadToday(relDay = null) {
  try {
    const url = relDay && state.dayData
      ? `/api/runs/${state.dayData.run.id}/day/${relDay}`
      : '/api/today';
    const data = await apiGet(url);
    state.dayData = data;
    state.drafts.clear();
    state.contextDrafts.clear();
    localStorage.setItem(CACHE_KEY_DAY, JSON.stringify(data));
    renderToday();
    if (data.auto_closed_notice) showToast(data.auto_closed_notice);
    if (data.pending_review && data.pending_review.workout_log_id !== state.reviewShownFor) {
      state.reviewShownFor = data.pending_review.workout_log_id;
      openReviewModal(data.pending_review);
    }
  } catch {
    const cached = localStorage.getItem(CACHE_KEY_DAY);
    if (cached) {
      state.dayData = JSON.parse(cached);
      renderToday();
      showToast('Showing cached day (offline)');
    } else {
      document.getElementById('view-today').replaceChildren(
        el('div', { class: 'card' }, [
          el('h3', { text: 'Unable to reach server' }),
          el('p', { text: 'Check your Tailscale connection and tap Sync to retry.' }),
        ])
      );
    }
  }
  updateSyncBadge();
}

export async function loadWorkoutForEdit(workoutId) {
  try {
    const data = await apiGet(`/api/workouts/${workoutId}`);
    state.dayData = data;
    state.drafts.clear();
    state.contextDrafts.clear();
    state.tab = 'today';
    updateTabs();
    renderToday();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    showToast('Could not load workout (offline?)');
  }
}

async function applySwap(part, rx, group, chosenEx) {
  const draft = getOrInitDraft(part.day_slot.id, rx);
  draft.exercise_id = chosenEx.id;
  draft.exercise_name = chosenEx.name;
  draft.load_mode = chosenEx.default_load_mode != null ? chosenEx.default_load_mode : 0;
  const cachedEx = state.exercises.find((e) => e.id === chosenEx.id);
  draft.exercise_notes = chosenEx.custom_notes != null
    ? chosenEx.custom_notes
    : (chosenEx.id === rx.primary_exercise_id ? (rx.exercise_notes || '') : (cachedEx ? (cachedEx.custom_notes || '') : ''));
  draft.exercise_video_url = chosenEx.custom_video_url != null
    ? chosenEx.custom_video_url
    : (chosenEx.id === rx.primary_exercise_id ? (rx.exercise_video_url || '') : (cachedEx ? (cachedEx.custom_video_url || '') : ''));

  try {
    const resp = await apiGet(`/api/exercises/${chosenEx.id}/benchmark?prescription_id=${rx.id}&exclude_workout_id=${part.workout_log_id || 0}`);
    const newBm = resp && resp.benchmark ? resp.benchmark : null;
    draft.override_benchmark = newBm;
    const bmSets = newBm && newBm.compromised && newBm.clean_sets && newBm.clean_sets.length > 0
      ? newBm.clean_sets
      : (newBm && newBm.sets ? newBm.sets : []);
    if (bmSets.length > 0 && chosenEx.default_load_mode == null) {
      draft.load_mode = bmSets[0].load_mode || 0;
    }
    const defaultReps = /^\d+$/.test(rx.reps_display) ? rx.reps_display : '';
    draft.sets.forEach((s, idx) => {
      if (!s.completed) {
        const bmSet = bmSets[idx] || bmSets[bmSets.length - 1] || null;
        s.weight_str = draft.load_mode === 1 ? '' : (bmSet && bmSet.load_mode !== 1 ? fmtWeight(bmSet.weight_x100) : '');
        s.reps_str = bmSet && bmSet.reps ? String(bmSet.reps) : defaultReps;
        s.load_mode = draft.load_mode;
      }
    });
  } catch {
    draft.override_benchmark = null;
  }

  saveDraftToServer(part, rx, group);
  renderToday();
  showToast(chosenEx.id !== rx.primary_exercise_id ? `Swapped to ${chosenEx.name}` : `Reverted to ${rx.primary_exercise_name}`);
}

async function openSwapPicker(part, rx, group) {
  const modal = document.getElementById('exercise-picker-modal');
  const draft = getOrInitDraft(part.day_slot.id, rx);
  const currentDisplayName = draft.exercise_name || rx.primary_exercise_name;

  const suggested = [];
  const seenSug = new Set([rx.primary_exercise_id]);
  for (const a of (rx.alternatives || [])) {
    if (!seenSug.has(a.id)) { seenSug.add(a.id); suggested.push({ ...a, tag: 'Alt' }); }
  }
  for (const rs of (rx.recent_swaps || [])) {
    if (!seenSug.has(rs.id)) { seenSug.add(rs.id); suggested.push({ ...rs, tag: 'Prev sub' }); }
  }

  const modeOptions = [
    { value: 0, label: 'Weighted' },
    { value: 1, label: 'Bodyweight' },
    { value: 2, label: 'Assisted' },
  ];
  const modeSeg = el('div', { class: 'mode-seg' });
  const renderModeSeg = () => {
    modeSeg.replaceChildren(...modeOptions.map((opt) =>
      el('button', {
        class: `btn-chip ${draft.load_mode === opt.value ? 'active' : ''}`,
        type: 'button', text: opt.label,
        onclick: async () => {
          const res = await apiJson('PUT', `/api/exercises/${draft.exercise_id}/load-mode`, { default_load_mode: opt.value });
          if (!res.ok) { showToast(res.error || 'Could not update load type'); return; }
          draft.load_mode = opt.value;
          draft.sets.forEach((s) => { s.load_mode = opt.value; if (opt.value === 1) s.weight_str = ''; });
          const cachedEx = state.exercises.find((e) => e.id === draft.exercise_id);
          if (cachedEx) cachedEx.default_load_mode = opt.value;
          if (draft.exercise_id === rx.primary_exercise_id) rx.default_load_mode = opt.value;
          for (const alt of (rx.alternatives || [])) if (alt.id === draft.exercise_id) alt.default_load_mode = opt.value;
          for (const rs of (rx.recent_swaps || [])) if (rs.id === draft.exercise_id) rs.default_load_mode = opt.value;
          saveDraftToServer(part, rx, group);
          renderModeSeg();
          renderToday();
          showToast(`${currentDisplayName}: ${opt.label}`);
        },
      })
    ));
  };
  renderModeSeg();

  const modeBox = el('div', { class: 'mode-setting-box' }, [
    el('div', { class: 'mode-setting-head' }, [
      el('div', { class: 'picker-section-title', style: 'margin:0', text: `Load type for ${currentDisplayName}` }),
      el('button', {
        class: 'btn-chip', type: 'button', text: 'Edit Exercise Info',
        onclick: () => {
          const targetEx = state.exercises.find((e) => e.id === draft.exercise_id) || {
            id: draft.exercise_id, name: currentDisplayName, primary_muscle: rx.primary_muscle,
            default_load_mode: draft.load_mode, custom_notes: draft.exercise_notes || '',
            custom_video_url: draft.exercise_video_url || '',
          };
          modal.classList.add('hidden');
          openExerciseEditor(targetEx, (updated) => {
            draft.exercise_name = updated.name;
            draft.load_mode = updated.default_load_mode;
            draft.exercise_notes = updated.custom_notes || '';
            draft.exercise_video_url = updated.custom_video_url || '';
            if (updated.id === rx.primary_exercise_id) {
              rx.primary_exercise_name = updated.name;
              rx.primary_muscle = updated.primary_muscle;
              rx.default_load_mode = updated.default_load_mode;
              rx.exercise_notes = updated.custom_notes || '';
              rx.exercise_video_url = updated.custom_video_url || '';
            }
            draft.sets.forEach((s) => { s.load_mode = updated.default_load_mode; if (updated.default_load_mode === 1) s.weight_str = ''; });
            renderToday();
          });
        },
      }),
    ]),
    modeSeg,
  ]);

  await openExercisePickerModal({
    title: `Swap: ${rx.primary_exercise_name}`,
    initialCategory: rx.primary_muscle,
    defaultMuscle: rx.primary_muscle,
    topNodes: [modeBox],
    suggested,
    createLabel: 'Create & Swap',
    onPick: (ex) => applySwap(part, rx, group, ex),
  });
}

function renderExerciseCard(part, group, rx) {
  const draft = getOrInitDraft(part.day_slot.id, rx);
  const allDone = draft.sets.length > 0 && draft.sets.every((s) => s.completed);
  const card = el('div', { class: `ex-card ${allDone ? 'done' : ''}` });

  const targetSets = rx.sets_min === rx.sets_max ? `${rx.sets_min}` : `${rx.sets_min}-${rx.sets_max}`;
  const rpeStr = fmtRpe(rx.rpe_min, rx.rpe_max);
  const restStr = fmtRest(rx.rest_min, rx.rest_max);

  const hasNotes = !!(rx.coaching_notes || rx.swap_notes || rx.goal);
  const isSubbed = draft.exercise_id !== rx.primary_exercise_id;
  const displayName = draft.exercise_name || rx.primary_exercise_name;

  card.appendChild(el('div', { class: 'ex-head' }, [
    el('div', { class: 'ex-title-wrap' }, [
      el('div', { class: 'ex-title-line' }, [
        el('h3', { class: 'ex-name', text: displayName }),
        el('span', { class: 'ex-target-inline', text: `${targetSets} × ${rx.reps_display}` }),
      ]),
      isSubbed ? el('div', { class: 'sub-badge', text: `Subbed for ${rx.primary_exercise_name}` }) : null,
    ]),
    el('div', { class: 'ex-head-actions' }, [
      isSubbed ? el('button', {
        class: 'btn-chip', type: 'button', text: 'Revert',
        onclick: () => applySwap(part, rx, group, {
          id: rx.primary_exercise_id, name: rx.primary_exercise_name,
          default_load_mode: rx.default_load_mode || 0,
        }),
      }) : null,
      el('button', {
        class: 'btn-chip', type: 'button', text: 'Swap',
        onclick: () => openSwapPicker(part, rx, group),
      }),
    ]),
  ]));

  const pills = [];
  if (rpeStr) pills.push(el('span', { class: 'pill subtle', text: `RPE ${rpeStr}` }));
  if (restStr) pills.push(el('span', { class: 'pill', text: `Rest ${restStr}` }));
  if (rx.short_cue) pills.push(el('span', { class: 'pill cue', text: rx.short_cue }));
  for (const lnk of rx.links || []) {
    const isPrimary = lnk.kind === 'primary_video';
    pills.push(el('a', {
      class: `pill-link ${isPrimary ? '' : 'alt'}`, href: lnk.url,
      target: '_blank', rel: 'noopener',
    }, isPrimary ? [iconSvg('play'), 'Video'] : (lnk.kind === 'equipment' ? [iconSvg('external'), 'Gear'] : [iconSvg('play'), 'Alt'])));
  }
  if (draft.exercise_video_url && !(rx.links || []).some((l) => l.url === draft.exercise_video_url)) {
    pills.push(el('a', {
      class: 'pill-link', href: draft.exercise_video_url,
      target: '_blank', rel: 'noopener',
    }, [iconSvg('play'), 'Video']));
  }
  if (pills.length > 0) card.appendChild(el('div', { class: 'ex-target-row' }, pills));

  if (draft.exercise_notes) {
    card.appendChild(el('div', { class: 'ex-custom-note', text: draft.exercise_notes }));
  }

  const activeBm = draft.override_benchmark !== undefined ? draft.override_benchmark : rx.benchmark;
  const hasTags = !!(activeBm && activeBm.tags && activeBm.tags.length > 0);
  const hasSub = !!(activeBm && activeBm.last_sub_note);
  if (hasTags || hasSub) {
    const bm = activeBm;
    const barChildren = [];
    if (bm.summary) {
      barChildren.push(el('div', { class: 'benchmark-bar-main' }, [
        el('span', { text: `${bm.source_label}: ${bm.summary}` }),
        ...(bm.tags || []).map((t) => renderTagMini(t)),
      ]));
    }
    if (bm.compromised && bm.clean_summary) {
      barChildren.push(el('div', { class: 'benchmark-clean', text: `Last clean (${bm.clean_source_label}): ${bm.clean_summary}` }));
    }
    if (bm.last_sub_note) {
      barChildren.push(el('div', { class: 'benchmark-sub', text: bm.last_sub_note }));
    }
    card.appendChild(el('div', { class: 'benchmark-bar' }, barChildren));
  }

  if (state.showInfo && hasNotes) {
    card.appendChild(el('div', { class: 'ex-notes-drawer' }, [
      rx.goal ? el('p', {}, [el('strong', { text: 'Goal: ' }), rx.goal]) : null,
      rx.coaching_notes ? el('p', { text: rx.coaching_notes }) : null,
      rx.swap_notes ? el('p', {}, [el('strong', { text: 'Options: ' }), rx.swap_notes]) : null,
    ]));
  }

  const isEditingSets = !!draft.editing_sets;
  const weightColLabel = draft.load_mode === 1 ? 'BW' : (draft.load_mode === 2 ? 'Assist' : 'Weight');
  card.appendChild(el('div', { class: 'set-header' }, [
    el('div', { text: '#' }),
    el('div', { text: weightColLabel }),
    el('div', { text: 'Reps' }),
    el('div', { text: isEditingSets ? '' : 'Done' }),
  ]));

  draft.sets.forEach((s, idx) => {
    const wInput = el('input', {
      class: 'set-input', type: 'text', inputmode: 'decimal',
      placeholder: draft.load_mode === 1 ? 'BW' : '0',
      value: draft.load_mode === 1 ? 'BW' : s.weight_str,
      disabled: draft.load_mode === 1,
      oninput: (e) => { s.weight_str = e.target.value; },
      onblur: () => saveDraftToServer(part, rx, group),
    });
    const rInput = el('input', {
      class: 'reps-input', type: 'text', inputmode: 'numeric',
      placeholder: '0', value: s.reps_str,
      oninput: (e) => { s.reps_str = e.target.value; },
      onblur: () => saveDraftToServer(part, rx, group),
    });
    const stepReps = (delta) => {
      const cur = parseInt(s.reps_str, 10);
      const next = Math.max(0, (Number.isFinite(cur) ? cur : 0) + delta);
      s.reps_str = String(next);
      rInput.value = s.reps_str;
      scheduleSaveDraft(part, rx, group);
    };
    const repsStepper = el('div', { class: 'reps-stepper' }, [
      el('button', { class: 'reps-step-btn', type: 'button', 'aria-label': 'Decrease reps', text: '−', onclick: () => stepReps(-1) }),
      rInput,
      el('button', { class: 'reps-step-btn', type: 'button', 'aria-label': 'Increase reps', text: '+', onclick: () => stepReps(1) }),
    ]);
    const actionBtn = isEditingSets
      ? el('button', {
        class: 'set-delete', type: 'button', 'aria-label': 'Delete set', text: '×',
        disabled: draft.sets.length <= 1,
        onclick: () => {
          draft.sets.splice(idx, 1);
          draft.sets.forEach((row, i) => { row.set_index = i + 1; });
          saveDraftToServer(part, rx, group);
          renderToday();
        },
      })
      : el('button', {
        class: `set-check ${s.completed ? 'checked' : ''}`, type: 'button', text: '✓',
        onclick: () => {
          s.completed = !s.completed;
          saveDraftToServer(part, rx, group);
          if (s.completed) startRestTimer(rx.rest_min || 90);
          renderToday();
        },
      });
    card.appendChild(el('div', { class: `set-row ${s.completed ? 'checked' : ''}` }, [
      el('div', { class: 'set-num', text: String(idx + 1) }),
      wInput, repsStepper, actionBtn,
    ]));
  });

  card.appendChild(el('div', { class: 'ex-footer' }, [
    el('div', { class: 'ex-footer-left' }, isEditingSets
      ? [
        el('button', {
          class: 'btn-chip', type: 'button', text: '+ Add Set',
          onclick: () => {
            const prev = draft.sets[draft.sets.length - 1];
            draft.sets.push({
              set_index: draft.sets.length + 1,
              weight_str: prev ? prev.weight_str : '',
              reps_str: prev ? prev.reps_str : '',
              load_mode: draft.load_mode, completed: false,
            });
            saveDraftToServer(part, rx, group);
            renderToday();
          },
        }),
        el('button', {
          class: 'btn-chip active', type: 'button', text: 'Done',
          onclick: () => { draft.editing_sets = false; renderToday(); },
        }),
      ]
      : [
        el('button', {
          class: 'btn-chip', type: 'button', text: 'Edit Sets',
          onclick: () => { draft.editing_sets = true; renderToday(); },
        }),
      ]),
  ]));

  return card;
}

export function renderToday() {
  const root = document.getElementById('view-today');
  const data = state.dayData;
  if (!data) return;

  const run = data.run;
  document.getElementById('top-title').textContent = run.program_name;
  document.getElementById('top-sub').textContent = `Cycle ${run.cycle_number} · Day ${data.logical_rel_day} of ${run.cycle_days}`;

  const firstPart = data.parts[0];
  const lastPart = data.parts[data.parts.length - 1];
  const isTraining = data.parts.some((p) => p.day_slot.kind === 'training' && p.groups.length > 0);
  const totalDays = run.allow_block_reorder && run.block_order_json && JSON.parse(run.block_order_json).length
    ? JSON.parse(run.block_order_json).length * 28
    : run.cycle_days;

  const picker = el('select', { class: 'day-picker', onchange: (e) => loadToday(parseInt(e.target.value, 10)) });
  for (let d = 1; d <= totalDays; d++) {
    picker.appendChild(el('option', {
      value: d, text: d === run.current_rel_day ? `Day ${d} (Current)` : `Day ${d}`,
      selected: d === data.logical_rel_day,
    }));
  }

  const controls = el('div', { class: 'day-controls' }, [
    el('div', { class: 'day-nav-group' }, [
      el('button', { class: 'btn', type: 'button', text: '‹', disabled: data.logical_rel_day <= 1, onclick: () => loadToday(data.logical_rel_day - 1) }),
      picker,
      el('button', { class: 'btn', type: 'button', text: '›', disabled: data.logical_rel_day >= totalDays, onclick: () => loadToday(data.logical_rel_day + 1) }),
    ]),
    el('button', {
      class: `btn-chip ${state.showInfo ? 'active' : ''}`, type: 'button',
      text: state.showInfo ? 'Hide Info' : 'Info',
      onclick: () => {
        state.showInfo = !state.showInfo;
        localStorage.setItem(SHOW_INFO_KEY, state.showInfo ? '1' : '0');
        renderToday();
      },
    }),
  ]);

  const mainTitle = firstPart
    ? (data.parts.length > 1 ? `Day ${data.logical_rel_day} · AM / PM` : firstPart.day_slot.title)
    : `Day ${data.logical_rel_day}`;
  const metaParts = [];
  if (firstPart) {
    metaParts.push(firstPart.block.name);
    metaParts.push(`Week ${firstPart.day_slot.week_num}`);
    if (data.mapped_rel_day !== data.logical_rel_day) metaParts.push(`Source Day ${data.mapped_rel_day}`);
  }

  const hasRpeRef = !!(data.reference_links && data.reference_links.length > 0);
  const hasDayNotes = hasRpeRef || data.parts.some((p) => p.day_slot.diet_note || p.day_slot.flavor_note || p.block.notes);
  const infoDrawer = state.showInfo && hasDayNotes
    ? el('div', { class: 'day-info-drawer' }, [
      ...data.parts.flatMap((p) => [
        p.day_slot.diet_note ? el('div', { class: 'day-info-row' }, [el('span', { class: 'diet-pill', text: `Diet: ${p.day_slot.diet_note}` })]) : null,
        p.day_slot.flavor_note ? el('div', { class: 'day-info-row', text: p.day_slot.flavor_note }) : null,
      ]),
      firstPart && firstPart.block.notes ? el('div', { class: 'day-info-row', text: `Block: ${firstPart.block.notes}` }) : null,
      hasRpeRef ? el('div', { class: 'day-info-row' }, [el('button', { class: 'btn-chip', type: 'button', text: 'RPE Scale', onclick: openRpeModal })]) : null,
    ])
    : null;

  const headerCard = el('div', { class: 'day-header-card' }, [
    el('div', { class: 'day-header-top' }, [
      el('div', {}, [el('h1', { class: 'day-title', text: mainTitle }), el('div', { class: 'day-meta', text: metaParts.join(' · ') })]),
    ]),
    infoDrawer,
  ]);

  const isEditing = !!(data.editing_workout_id && data.editing_workout_id > 0);
  const nodes = isEditing
    ? [
      el('div', { class: 'edit-banner' }, [
        el('span', { text: `Editing Cycle ${run.cycle_number} · Day ${data.logical_rel_day}` }),
        el('button', { class: 'btn-chip active', type: 'button', text: 'Done Editing → Today', onclick: () => loadToday() }),
      ]),
      headerCard,
    ]
    : [controls, headerCard];

  for (const part of data.parts) {
    const pctx = part.prev_day_context;
    if (pctx && ((pctx.tags && pctx.tags.length > 0) || pctx.notes)) {
      nodes.push(el('div', { class: 'prev-context-banner' }, [
        el('div', { class: 'prev-context-head' }, [
          el('span', { text: `Last Day ${pctx.rel_day} (Cycle ${pctx.cycle_number}):` }),
          ...(pctx.tags || []).map((t) => renderTagMini(t)),
        ]),
        pctx.notes ? el('div', { class: 'prev-context-note', text: pctx.notes }) : null,
      ]));
    }
  }

  const renderContextCard = (part, labelText) => {
    const cd = getOrInitContextDraft(part);
    const tagRow = el('div', { class: 'tag-row' }, WORKOUT_TAGS.map((t) =>
      el('button', {
        class: `tag-chip ${t.kind} ${cd.tags.has(t.key) ? 'active' : ''}`, type: 'button', text: t.label,
        onclick: () => {
          if (cd.tags.has(t.key)) cd.tags.delete(t.key);
          else cd.tags.add(t.key);
          saveContextToServer(part);
          renderToday();
        },
      })
    ));
    const noteInput = el('textarea', {
      class: 'context-textarea',
      placeholder: `Note for next Day ${data.logical_rel_day} (e.g. felt weak, skipped last 2 movements, shoulder tight)...`,
      oninput: (e) => { cd.notes = e.target.value; },
      onblur: () => saveContextToServer(part),
    });
    noteInput.value = cd.notes;
    return el('div', { class: 'context-card' }, [el('div', { class: 'context-title', text: labelText }), tagRow, noteInput]);
  };

  const renderDayCardioLogs = () => {
    const logs = data.cardio_logs || [];
    if (!logs.length) return null;
    return el('div', { class: 'cardio-day-list' }, logs.map((c) => renderCardioLogRow(c, true)));
  };

  if (!isTraining) {
    nodes.push(el('div', { class: 'rest-card' }, [
      el('h3', { text: firstPart ? firstPart.day_slot.title : 'Rest Day' }),
      el('p', { text: (firstPart && firstPart.day_slot.flavor_note) || 'No lifting scheduled today. Recover and advance when ready.' }),
      el('div', { class: 'rest-actions' }, [
        el('button', { class: 'btn-secondary-full btn', type: 'button', onclick: () => hooks.openCardioModal() }, [iconSvg('timer'), 'Start / Log Cardio']),
        !isEditing ? el('button', {
          class: 'btn-primary', type: 'button', text: 'Done / Next Day ›',
          onclick: () => {
            enqueueMutation('POST', `/api/runs/${run.id}/skip`, { mutation_id: uuid() });
            const next = data.logical_rel_day < totalDays ? data.logical_rel_day + 1 : 1;
            showToast(`Advancing to Day ${next}`);
            loadToday(next);
          },
        }) : null,
      ]),
    ]));
    const dayCardio = renderDayCardioLogs();
    if (dayCardio) nodes.push(dayCardio);
    if (firstPart) nodes.push(renderContextCard(firstPart, 'Rest day notes (optional, auto-advances after 24h)'));
    root.replaceChildren(...nodes);
    return;
  }

  for (const part of data.parts) {
    if (data.parts.length > 1 || part.day_slot.day_part !== 'full') {
      nodes.push(el('div', { class: 'part-banner', text: `${part.day_slot.day_part.toUpperCase()} — ${part.day_slot.title}` }));
    }
    if (part.day_slot.kind !== 'training' || part.groups.length === 0) {
      nodes.push(el('div', { class: 'card' }, [
        el('h3', { text: part.day_slot.title }),
        el('p', { text: part.day_slot.flavor_note || 'Optional light session.' }),
      ]));
      continue;
    }
    for (const group of part.groups) {
      const isGrouped = group.kind !== 'straight';
      const gWrap = el('div', { class: `group-wrap ${isGrouped ? 'grouped' : ''}` });
      if (isGrouped && group.label) gWrap.appendChild(el('div', { class: `group-label ${group.kind}`, text: group.label }));
      for (const rx of group.prescriptions) gWrap.appendChild(renderExerciseCard(part, group, rx));
      nodes.push(gWrap);
    }
  }

  const dayCardio = renderDayCardioLogs();
  if (dayCardio) nodes.push(dayCardio);

  const primaryTrainingPart = [...data.parts].reverse().find((p) => p.day_slot.kind === 'training') || lastPart;
  if (primaryTrainingPart) {
    nodes.push(renderContextCard(primaryTrainingPart, isEditing ? 'Workout tags & notes (auto-saved)' : 'How did today feel? (shown next time)'));
  }
  nodes.push(el('div', { class: 'cardio-adhoc-bar' }, [
    el('button', { class: 'btn btn-secondary-full', type: 'button', onclick: () => hooks.openCardioModal() }, [iconSvg('timer'), 'Add Cardio']),
  ]));
  if (!isEditing) {
    nodes.push(el('div', { class: 'finish-bar' }, [
      el('button', { class: 'btn-primary', type: 'button', text: 'Finish Workout → Next Day', onclick: () => finishWorkout(primaryTrainingPart, totalDays) }),
    ]));
  }

  root.replaceChildren(...nodes);
}

async function finishWorkout(part, totalDays) {
  const run = state.dayData.run;
  for (const p of state.dayData.parts) {
    for (const g of p.groups) {
      for (const rx of g.prescriptions) {
        const d = state.drafts.get(draftKey(p.day_slot.id, rx.id));
        if (d && d.sets.some((s) => s.completed || s.reps_str)) saveDraftToServer(p, rx, g, true);
      }
    }
  }
  const cd = part ? getOrInitContextDraft(part) : null;
  const hasCtx = !!(cd && (cd.tags.size > 0 || (cd.notes && cd.notes.trim().length > 0)));
  enqueueMutation('POST', '/api/workouts/complete-day', {
    mutation_id: uuid(), run_id: run.id, day_slot_id: part.day_slot.id,
    rel_day: state.dayData.logical_rel_day, cycle_number: run.cycle_number,
    has_context: hasCtx, tags: hasCtx ? Array.from(cd.tags) : [],
    notes: hasCtx ? (cd.notes || '') : '',
  });
  await flushQueue();
  showToast('Workout saved — moving to next day!');
  const next = state.dayData.logical_rel_day < totalDays ? state.dayData.logical_rel_day + 1 : 1;
  await loadToday(next);
}

function openReviewModal(review) {
  const title = document.getElementById('review-title');
  const body = document.getElementById('review-body');
  const modal = document.getElementById('review-modal');
  title.textContent = `Day ${review.rel_day} looked unfinished (${review.logged_exercises}/${review.total_exercises})`;

  const tags = new Set(review.tags || ['incomplete']);
  let noteText = review.notes || '';
  const tagRow = el('div', { class: 'tag-row' });
  const renderChips = () => {
    tagRow.replaceChildren(...WORKOUT_TAGS.filter((t) => t.key !== 'felt_strong').map((t) =>
      el('button', {
        class: `tag-chip ${t.kind} ${tags.has(t.key) ? 'active' : ''}`, type: 'button', text: t.label,
        onclick: () => { if (tags.has(t.key)) tags.delete(t.key); else tags.add(t.key); renderChips(); },
      })
    ));
  };
  renderChips();

  const noteArea = el('textarea', {
    class: 'context-textarea',
    placeholder: 'Optional note (e.g. forgot to log last 2 movements, felt sick)...',
    oninput: (e) => { noteText = e.target.value; },
  });
  noteArea.value = noteText;

  const resolveAnd = async (afterFn) => {
    enqueueMutation('POST', `/api/workouts/${review.workout_log_id}/resolve-review`, {
      mutation_id: uuid(), has_context: true, tags: Array.from(tags), notes: noteText,
    });
    await flushQueue();
    modal.classList.add('hidden');
    if (afterFn) afterFn();
  };

  body.replaceChildren(
    el('p', { style: 'margin:0 0 10px;font-size:13px;color:var(--text-soft)', text: `${review.title} was auto-closed because less than 60% of exercises were logged. Tag why so next week's targets stay accurate:` }),
    tagRow, noteArea,
    el('div', { class: 'modal-actions' }, [
      el('button', { class: 'btn-primary', type: 'button', text: 'Save & Continue', onclick: () => resolveAnd() }),
      el('button', { class: 'btn btn-secondary-full', type: 'button', text: 'Fill In Missing Sets', onclick: () => resolveAnd(() => loadWorkoutForEdit(review.workout_log_id)) }),
    ]),
  );
  modal.classList.remove('hidden');
}
