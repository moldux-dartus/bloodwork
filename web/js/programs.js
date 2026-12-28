// Programs list, overarching Program Schedule overview, and permanent Edit Program mode.
import {
  fmtRest, fmtRpe, formatSetsRange, hooks, parseSetsRange, state,
} from './state.js';
import { el, showToast, updateTabs } from './ui.js';
import { apiGet, apiJson } from './api.js';
import { openExercisePickerModal } from './picker.js';

export async function loadPrograms() {
  try {
    state.programs = await apiGet('/api/programs');
    renderPrograms();
  } catch {
    showToast('Offline — programs unavailable');
  }
}

export async function loadProgramSchedule(slug, keepFilters = false) {
  try {
    const data = await apiGet(`/api/programs/${slug}/schedule`);
    state.scheduleSlug = slug;
    state.scheduleData = data;
    if (!keepFilters) {
      state.scheduleEditMode = false;
      state.scheduleSearch = '';
      if (data.blocks && data.blocks.length > 0) {
        state.scheduleBlockId = data.blocks[0].id;
        state.scheduleWeekNum = data.blocks.length > 1 ? data.blocks[0].week_start : 0;
      } else {
        state.scheduleBlockId = 0;
        state.scheduleWeekNum = 0;
      }
    }
    renderPrograms();
  } catch {
    showToast('Could not load program schedule');
  }
}

export function renderPrograms() {
  if (state.scheduleSlug && state.scheduleData) {
    renderProgramSchedule();
    return;
  }
  const root = document.getElementById('view-programs');
  const activeSlug = state.dayData ? state.dayData.run.program_slug : '';
  const cards = state.programs.map((p) => {
    const isActive = p.slug === activeSlug;
    const children = [
      el('div', { class: 'day-header-top' }, [
        el('div', {}, [
          el('h3', { text: p.name }),
          el('p', { text: `${p.author} · ${p.cycle_days}-day cycle${isActive ? ' · ACTIVE' : ''}` }),
        ]),
      ]),
      el('p', { text: p.overview }),
      el('div', { class: 'card-actions' }, [
        el('button', {
          class: 'btn-chip active', type: 'button',
          style: 'min-height:44px;padding:0 14px;font-size:14px',
          text: 'View Schedule', onclick: () => loadProgramSchedule(p.slug, false),
        }),
        el('button', {
          class: 'btn', type: 'button',
          text: isActive ? 'Restart Day 1' : 'Start Program',
          onclick: () => startProgram(p.slug, []),
        }),
      ]),
    ];

    if (p.allow_block_reorder) {
      const blockNames = { 1: 'Back', 2: 'Chest/Shld', 3: 'Legs', 4: 'Arms' };
      children.push(el('div', { class: 'block-order-box' }, [
        el('strong', { text: 'Custom Block Order (no back-to-back repeats):' }),
        el('div', { class: 'block-chips' }, [1, 2, 3, 4].map((ord) =>
          el('button', {
            class: 'btn-chip', type: 'button', text: `+ ${blockNames[ord]}`,
            onclick: () => {
              if (state.customBlockSeq[state.customBlockSeq.length - 1] === ord) {
                showToast('Cannot repeat the same block back-to-back');
                return;
              }
              state.customBlockSeq.push(ord);
              renderPrograms();
            },
          })
        )),
        el('div', { class: 'block-order-row' }, [
          el('span', {
            style: 'font-size:13px;color:var(--text-soft)',
            text: state.customBlockSeq.length
              ? state.customBlockSeq.map((o) => blockNames[o]).join(' → ')
              : 'Default: Back → Chest/Shld → Legs → Arms',
          }),
          state.customBlockSeq.length ? el('button', { class: 'btn-chip', type: 'button', text: 'Clear', onclick: () => { state.customBlockSeq = []; renderPrograms(); } }) : null,
          state.customBlockSeq.length ? el('button', { class: 'btn-chip active', type: 'button', text: 'Start Custom', onclick: () => startProgram(p.slug, state.customBlockSeq) }) : null,
        ]),
      ]));
    }
    return el('div', { class: 'card' }, children);
  });

  const fileInput = el('input', {
    type: 'file',
    accept: '.json,application/json',
    multiple: true,
    class: 'hidden',
    onchange: async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (!files.length) return;
      let imported = 0;
      for (const file of files) {
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const res = await apiJson('POST', '/api/programs/import', parsed);
          if (!res.ok) {
            showToast(`Failed ${file.name}: ${res.error || 'invalid JSON'}`);
            continue;
          }
          imported += 1;
          showToast(`Imported ${res.data.name}`);
        } catch {
          showToast(`Could not parse ${file.name}`);
        }
      }
      if (imported > 0) await loadPrograms();
    },
  });

  cards.push(el('div', { class: 'card' }, [
    el('h3', { text: 'Import Private / Custom Routine' }),
    el('p', { text: 'Load a Bloodwork program JSON directly into the database (or drop .json files into /data/seeds).' }),
    el('div', { class: 'card-actions' }, [
      el('button', {
        class: 'btn', type: 'button',
        text: 'Import Program JSON',
        onclick: () => fileInput.click(),
      }),
      fileInput,
    ]),
  ]));

  root.replaceChildren(...cards);
}

function renderProgramSchedule() {
  const root = document.getElementById('view-programs');
  const data = state.scheduleData;
  const prog = data.program;
  const blocks = data.blocks || [];
  const days = data.days || [];
  const groups = data.groups || [];
  const prescriptions = data.prescriptions || [];

  const groupsByDay = new Map();
  for (const g of groups) {
    if (!groupsByDay.has(g.day_slot_id)) groupsByDay.set(g.day_slot_id, []);
    groupsByDay.get(g.day_slot_id).push(g);
  }
  const rxsByGroup = new Map();
  const exCount = new Map();
  for (const rx of prescriptions) {
    if (!rxsByGroup.has(rx.group_id)) rxsByGroup.set(rx.group_id, []);
    rxsByGroup.get(rx.group_id).push(rx);
    exCount.set(rx.primary_exercise_id, (exCount.get(rx.primary_exercise_id) || 0) + 1);
  }

  const nodes = [
    el('div', { class: 'sched-topbar' }, [
      el('button', {
        class: 'btn-chip', type: 'button', text: '‹ Programs',
        onclick: () => {
          state.scheduleSlug = null; state.scheduleData = null;
          state.scheduleEditMode = false; state.scheduleSearch = '';
          renderPrograms();
        },
      }),
      el('button', {
        class: `btn-chip ${state.scheduleEditMode ? 'active' : ''}`, type: 'button',
        text: state.scheduleEditMode ? 'Done Editing' : 'Edit Program',
        onclick: () => { state.scheduleEditMode = !state.scheduleEditMode; renderProgramSchedule(); },
      }),
    ]),
    el('div', { class: 'day-header-card' }, [
      el('h1', { class: 'day-title', text: prog.name }),
      el('div', { class: 'day-meta', text: `${prog.author} · ${prog.cycle_days}-day cycle · ${prescriptions.length} exercises` }),
    ]),
  ];

  if (state.scheduleEditMode) {
    nodes.push(el('div', { class: 'edit-banner' }, [
      el('span', { text: `Editing ${prog.name} — changes save immediately and apply to active & future workouts.` }),
    ]));
  }

  const searchQuery = state.scheduleSearch.trim().toLowerCase();
  const isMultiBlock = blocks.length > 1;
  if (isMultiBlock) {
    const searchInput = el('input', {
      class: 'search-input sched-search-input', type: 'text',
      placeholder: 'Search exercises across all blocks & weeks...',
      value: state.scheduleSearch,
      oninput: (e) => {
        state.scheduleSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderProgramSchedule();
        const fresh = root.querySelector('.sched-search-input');
        if (fresh) { fresh.focus(); if (pos != null) fresh.setSelectionRange(pos, pos); }
      },
    });
    nodes.push(searchInput);

    if (!searchQuery) {
      nodes.push(el('div', { class: 'picker-cats' }, blocks.map((blk) =>
        el('button', {
          class: `btn-chip ${state.scheduleBlockId === blk.id ? 'active' : ''}`, type: 'button',
          text: `Block ${blk.ordinal}: ${blk.name}`,
          onclick: () => { state.scheduleBlockId = blk.id; state.scheduleWeekNum = blk.week_start; renderProgramSchedule(); },
        })
      )));
      const activeBlock = blocks.find((b) => b.id === state.scheduleBlockId) || blocks[0];
      if (activeBlock) {
        const wkBtns = [];
        for (let w = activeBlock.week_start; w <= activeBlock.week_end; w++) {
          const wk = w;
          wkBtns.push(el('button', {
            class: `btn-chip ${state.scheduleWeekNum === wk ? 'active' : ''}`, type: 'button',
            text: `Week ${wk}`, onclick: () => { state.scheduleWeekNum = wk; renderProgramSchedule(); },
          }));
        }
        wkBtns.push(el('button', {
          class: `btn-chip ${state.scheduleWeekNum === 0 ? 'active' : ''}`, type: 'button',
          text: 'All', onclick: () => { state.scheduleWeekNum = 0; renderProgramSchedule(); },
        }));
        nodes.push(el('div', { class: 'picker-cats' }, wkBtns));
      }
    }
  }

  const visibleDays = days.filter((d) => {
    if (isMultiBlock && !searchQuery) {
      if (state.scheduleBlockId && d.block_id !== state.scheduleBlockId) return false;
      if (state.scheduleWeekNum > 0 && d.week_num !== state.scheduleWeekNum) return false;
    }
    if (searchQuery) {
      const dGroups = groupsByDay.get(d.id) || [];
      if (d.title.toLowerCase().includes(searchQuery)) return true;
      return dGroups.some((g) => (rxsByGroup.get(g.id) || []).some((rx) => rx.primary_exercise_name.toLowerCase().includes(searchQuery)));
    }
    return true;
  });

  if (!visibleDays.length) nodes.push(el('div', { class: 'card' }, [el('p', { text: 'No matching days or exercises.' })]));

  const saveRxTargets = async (rx, setsInput, repsInput) => {
    const parsed = parseSetsRange(setsInput.value, rx.sets_min, rx.sets_max);
    const repsVal = repsInput.value.trim() || rx.reps_display;
    if (parsed.sets_min === rx.sets_min && parsed.sets_max === rx.sets_max && repsVal === rx.reps_display) {
      setsInput.value = formatSetsRange(rx.sets_min, rx.sets_max);
      repsInput.value = rx.reps_display;
      return;
    }
    const res = await apiJson('PUT', `/api/prescriptions/${rx.id}`, {
      sets_min: parsed.sets_min, sets_max: parsed.sets_max, reps_display: repsVal,
    });
    if (!res.ok) { showToast(res.error || 'Could not update target'); return; }
    rx.sets_min = res.data.sets_min; rx.sets_max = res.data.sets_max; rx.reps_display = res.data.reps_display;
    setsInput.value = formatSetsRange(res.data.sets_min, res.data.sets_max);
    repsInput.value = res.data.reps_display;
    state.programDirty = true;
    showToast('Target saved');
  };

  const moveRx = async (rxId, direction) => {
    const res = await apiJson('POST', `/api/prescriptions/${rxId}/move`, { direction });
    if (!res.ok) { showToast(res.error || 'Could not reorder'); return; }
    state.programDirty = true;
    await loadProgramSchedule(prog.slug, true);
  };

  const deleteRx = async (rx) => {
    const res = await apiJson('DELETE', `/api/prescriptions/${rx.id}`);
    if (!res.ok) { showToast(res.error || 'Could not remove exercise'); return; }
    state.programDirty = true;
    showToast(`Removed ${rx.primary_exercise_name}`);
    await loadProgramSchedule(prog.slug, true);
  };

  for (const d of visibleDays) {
    const dGroups = groupsByDay.get(d.id) || [];
    const hasRx = dGroups.some((g) => (rxsByGroup.get(g.id) || []).length > 0);
    if (!hasRx) {
      if (!state.scheduleEditMode) {
        nodes.push(el('div', { class: 'sched-rest-row' }, [
          el('span', { class: 'sched-day-badge muted', text: `Day ${d.rel_day}` }),
          el('span', { text: d.title || 'Rest' }),
        ]));
      } else {
        nodes.push(el('div', { class: 'sched-day-card' }, [
          el('div', { class: 'sched-day-head' }, [
            el('span', { class: 'sched-day-badge muted', text: `Day ${d.rel_day}` }),
            el('strong', { text: d.title || 'Rest' }),
            el('button', {
              class: 'btn-chip', type: 'button', style: 'margin-left:auto', text: '+ Add Exercise',
              onclick: () => openProgramExercisePicker({ mode: 'add', daySlot: d, programSlug: prog.slug }),
            }),
          ]),
        ]));
      }
      continue;
    }

    const dayChildren = [
      el('div', { class: 'sched-day-head' }, [
        el('span', { class: 'sched-day-badge', text: `Day ${d.rel_day}` }),
        el('strong', { text: d.title }),
        d.day_part !== 'full' ? el('span', { class: 'pill subtle', text: d.day_part.toUpperCase() }) : null,
      ]),
    ];

    dGroups.forEach((g, gIdx) => {
      const rxs = rxsByGroup.get(g.id) || [];
      if (!rxs.length) return;
      if (g.kind !== 'straight' && g.label) {
        dayChildren.push(el('div', { class: `group-label ${g.kind}`, style: 'margin-top:6px', text: g.label }));
      }
      rxs.forEach((rx, rIdx) => {
        if (searchQuery && !rx.primary_exercise_name.toLowerCase().includes(searchQuery) && !d.title.toLowerCase().includes(searchQuery)) return;
        const canUp = rxs.length > 1 ? rIdx > 0 : gIdx > 0;
        const canDown = rxs.length > 1 ? rIdx < rxs.length - 1 : gIdx < dGroups.length - 1;
        const targetTxt = `${formatSetsRange(rx.sets_min, rx.sets_max)} × ${rx.reps_display}`;

        if (!state.scheduleEditMode) {
          const extraPills = [];
          const rpeStr = fmtRpe(rx.rpe_min, rx.rpe_max);
          const restStr = fmtRest(rx.rest_min, rx.rest_max);
          if (rpeStr) extraPills.push(el('span', { class: 'pill subtle', text: `RPE ${rpeStr}` }));
          if (restStr) extraPills.push(el('span', { class: 'pill subtle', text: `Rest ${restStr}` }));
          if (rx.short_cue) extraPills.push(el('span', { class: 'pill cue', text: rx.short_cue }));
          dayChildren.push(el('div', { class: 'sched-rx-row' }, [
            el('div', { class: 'sched-rx-view' }, [
              el('span', { class: 'sched-rx-name', text: rx.primary_exercise_name }),
              el('span', { class: 'ex-target-inline', text: targetTxt }),
            ]),
            extraPills.length ? el('div', { class: 'sched-rx-meta' }, extraPills) : null,
          ]));
        } else {
          const setsInput = el('input', {
            class: 'sched-mini-input', type: 'text', inputmode: 'text',
            value: formatSetsRange(rx.sets_min, rx.sets_max), 'aria-label': 'Sets target',
            onblur: () => saveRxTargets(rx, setsInput, repsInput),
            onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); setsInput.blur(); } },
          });
          const repsInput = el('input', {
            class: 'sched-mini-input reps', type: 'text', inputmode: 'text',
            value: rx.reps_display, 'aria-label': 'Reps target',
            onblur: () => saveRxTargets(rx, setsInput, repsInput),
            onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); repsInput.blur(); } },
          });
          dayChildren.push(el('div', { class: 'sched-rx-row editing' }, [
            el('div', { class: 'sched-rx-top' }, [
              el('span', { class: 'sched-rx-name', text: rx.primary_exercise_name }),
              el('div', { class: 'sched-rx-actions' }, [
                el('button', {
                  class: 'btn-chip', type: 'button', text: 'Replace',
                  onclick: () => openProgramExercisePicker({
                    mode: 'replace', rx, programSlug: prog.slug,
                    occurrenceCount: exCount.get(rx.primary_exercise_id) || 1,
                  }),
                }),
                el('button', { class: 'sched-icon-btn', type: 'button', 'aria-label': 'Move up', text: '↑', disabled: !canUp, onclick: () => moveRx(rx.id, 'up') }),
                el('button', { class: 'sched-icon-btn', type: 'button', 'aria-label': 'Move down', text: '↓', disabled: !canDown, onclick: () => moveRx(rx.id, 'down') }),
                el('button', { class: 'sched-icon-btn danger', type: 'button', 'aria-label': 'Remove exercise', text: '×', onclick: () => deleteRx(rx) }),
              ]),
            ]),
            el('div', { class: 'sched-rx-edit-row' }, [
              el('span', { class: 'sched-edit-lbl', text: 'Sets' }), setsInput,
              el('span', { class: 'sched-edit-lbl', text: '×' }),
              el('span', { class: 'sched-edit-lbl', text: 'Reps' }), repsInput,
            ]),
          ]));
        }
      });
    });

    if (state.scheduleEditMode) {
      dayChildren.push(el('div', { class: 'sched-day-footer' }, [
        el('button', {
          class: 'btn-chip', type: 'button', text: '+ Add Exercise',
          onclick: () => openProgramExercisePicker({ mode: 'add', daySlot: d, programSlug: prog.slug }),
        }),
      ]));
    }
    nodes.push(el('div', { class: 'sched-day-card' }, dayChildren));
  }

  root.replaceChildren(...nodes);
}

async function openProgramExercisePicker(opts) {
  const isReplace = opts.mode === 'replace';
  let replaceAll = false;
  const topNodes = [];
  let addSetsInput = null;
  let addRepsInput = null;

  if (isReplace && opts.occurrenceCount > 1) {
    const scopeSeg = el('div', { class: 'sched-scope-seg' });
    const renderScope = () => {
      scopeSeg.replaceChildren(
        el('button', { class: `btn-chip ${!replaceAll ? 'active' : ''}`, type: 'button', text: 'This slot only', onclick: () => { replaceAll = false; renderScope(); } }),
        el('button', { class: `btn-chip ${replaceAll ? 'active' : ''}`, type: 'button', text: `All ${opts.occurrenceCount} slots in program`, onclick: () => { replaceAll = true; renderScope(); } }),
      );
    };
    renderScope();
    topNodes.push(el('div', { class: 'sched-scope-box' }, [
      el('div', { class: 'picker-section-title', style: 'margin:0 0 6px', text: 'Replace scope' }),
      scopeSeg,
    ]));
  } else if (!isReplace) {
    addSetsInput = el('input', { class: 'sched-mini-input', type: 'text', value: '3', 'aria-label': 'Sets target' });
    addRepsInput = el('input', { class: 'sched-mini-input reps', type: 'text', value: '8-12', 'aria-label': 'Reps target' });
    topNodes.push(el('div', { class: 'sched-scope-box' }, [
      el('div', { class: 'picker-section-title', style: 'margin:0 0 6px', text: 'Default target' }),
      el('div', { class: 'sched-add-targets' }, [
        el('span', { class: 'sched-edit-lbl', text: 'Sets' }), addSetsInput,
        el('span', { class: 'sched-edit-lbl', text: '×' }),
        el('span', { class: 'sched-edit-lbl', text: 'Reps' }), addRepsInput,
      ]),
    ]));
  }

  await openExercisePickerModal({
    title: isReplace ? `Replace: ${opts.rx.primary_exercise_name}` : `Add to Day ${opts.daySlot.rel_day}`,
    initialCategory: isReplace ? opts.rx.primary_muscle : 'All',
    defaultMuscle: isReplace ? opts.rx.primary_muscle : 'Chest',
    topNodes,
    createLabel: isReplace ? 'Create & Replace' : 'Create & Add',
    onPick: async (ex) => {
      if (isReplace) {
        if (replaceAll) {
          const res = await apiJson('POST', `/api/programs/${opts.programSlug}/replace-exercise`, {
            from_exercise_id: opts.rx.primary_exercise_id, to_exercise_id: ex.id,
          });
          if (!res.ok) { showToast(res.error || 'Could not replace exercise'); return; }
          showToast(`Replaced ${res.data.updated_count} occurrences with ${ex.name}`);
        } else {
          const res = await apiJson('PUT', `/api/prescriptions/${opts.rx.id}`, { primary_exercise_id: ex.id });
          if (!res.ok) { showToast(res.error || 'Could not replace exercise'); return; }
          showToast(`Replaced slot with ${ex.name}`);
        }
      } else {
        const parsed = parseSetsRange(addSetsInput ? addSetsInput.value : '3', 3, 3);
        const repsVal = (addRepsInput && addRepsInput.value.trim()) || '8-12';
        const res = await apiJson('POST', `/api/day-slots/${opts.daySlot.id}/prescriptions`, {
          exercise_id: ex.id, sets_min: parsed.sets_min, sets_max: parsed.sets_max, reps_display: repsVal,
        });
        if (!res.ok) { showToast(res.error || 'Could not add exercise'); return; }
        showToast(`Added ${ex.name} to Day ${opts.daySlot.rel_day}`);
      }
      state.programDirty = true;
      await loadProgramSchedule(opts.programSlug, true);
    },
  });
}

async function startProgram(slug, blockOrder) {
  const res = await apiJson('POST', '/api/runs', { program_slug: slug, block_order: blockOrder });
  if (!res.ok) { showToast(res.error || 'Could not start program'); return; }
  state.tab = 'today';
  updateTabs();
  await hooks.loadToday();
  showToast('Program started!');
}
