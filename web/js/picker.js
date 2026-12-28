// Unified Exercise Picker modal (shared by Today Swap & Program Edit) and Exercise Editor modal.
import { BODY_PARTS, hooks, state } from './state.js';
import { el, iconSvg, showToast, updateTabs } from './ui.js';
import { apiGet, apiJson } from './api.js';

export async function ensureExercisesLoaded() {
  if (!state.exercises.length) {
    try { state.exercises = await apiGet('/api/exercises'); } catch { /* offline fallback */ }
  }
}

export async function openExercisePickerModal({
  title,
  initialCategory = 'All',
  defaultMuscle = 'Chest',
  topNodes = [],
  suggested = [],
  createLabel = 'Create & Select',
  onPick,
}) {
  await ensureExercisesLoaded();
  const modal = document.getElementById('exercise-picker-modal');
  const titleEl = document.getElementById('picker-title');
  const body = document.getElementById('picker-body');
  titleEl.textContent = title;

  let activeCat = BODY_PARTS.includes(initialCategory) ? initialCategory : 'All';
  let search = '';

  const searchInput = el('input', {
    class: 'search-input',
    type: 'text',
    placeholder: 'Search exercises...',
    style: 'margin-bottom:8px',
    oninput: (e) => { search = e.target.value.toLowerCase(); renderList(); },
  });
  const catsRow = el('div', { class: 'picker-cats' });
  const listWrap = el('div', {});

  const renderCats = () => {
    const cats = ['All', ...BODY_PARTS];
    catsRow.replaceChildren(...cats.map((c) =>
      el('button', {
        class: `btn-chip ${activeCat === c ? 'active' : ''}`,
        type: 'button',
        text: c,
        onclick: () => { activeCat = c; renderCats(); renderList(); },
      })
    ));
  };

  const pick = async (ex) => {
    modal.classList.add('hidden');
    if (onPick) await onPick(ex);
  };

  const renderList = () => {
    const nodes = [];
    if (!search && suggested.length > 0) {
      nodes.push(el('div', { class: 'picker-section-title', text: 'Suggested for this slot' }));
      nodes.push(el('div', { class: 'picker-list', style: 'max-height:none' }, suggested.map((s) =>
        el('button', {
          class: 'picker-item',
          type: 'button',
          onclick: () => pick(s),
        }, [
          el('span', { text: s.name }),
          el('span', { class: 'picker-item-meta', text: s.tag || s.primary_muscle }),
        ])
      )));
    }
    const filtered = state.exercises.filter((ex) => {
      if (activeCat !== 'All' && ex.primary_muscle !== activeCat) return false;
      if (search && !ex.name.toLowerCase().includes(search)) return false;
      return true;
    });
    nodes.push(el('div', { class: 'picker-section-title', text: `${activeCat} (${filtered.length})` }));
    nodes.push(el('div', { class: 'picker-list' }, filtered.map((ex) =>
      el('button', {
        class: 'picker-item',
        type: 'button',
        onclick: () => pick(ex),
      }, [
        el('span', { text: ex.name }),
        el('span', { class: 'picker-item-meta', text: ex.logged_count ? `${ex.logged_count} logged` : ex.primary_muscle }),
      ])
    )));
    listWrap.replaceChildren(...nodes);
  };

  const newNameInput = el('input', {
    class: 'search-input',
    type: 'text',
    placeholder: 'New exercise name (e.g. Pec Deck)',
    style: 'margin-bottom:0',
  });
  const newCatSelect = el('select', {
    class: 'select-input',
    style: 'margin-bottom:0',
  }, BODY_PARTS.map((bp) => el('option', { value: bp, text: bp, selected: bp === defaultMuscle })));
  const newModeSelect = el('select', {
    class: 'select-input',
    style: 'margin-bottom:0',
  }, [
    el('option', { value: '0', text: 'Weighted (lb)' }),
    el('option', { value: '1', text: 'Bodyweight' }),
    el('option', { value: '2', text: 'Assisted' }),
  ]);
  const addForm = el('div', { class: 'add-ex-form' }, [
    el('div', { class: 'picker-section-title', style: 'margin:0', text: '+ Add custom exercise' }),
    newNameInput,
    el('div', { class: 'add-ex-row' }, [newCatSelect, newModeSelect]),
    el('button', {
      class: 'btn',
      type: 'button',
      text: createLabel,
      onclick: async () => {
        const nm = newNameInput.value.trim();
        if (!nm) { showToast('Enter an exercise name'); return; }
        const res = await apiJson('POST', '/api/exercises', {
          name: nm,
          primary_muscle: newCatSelect.value,
          default_load_mode: parseInt(newModeSelect.value, 10) || 0,
        });
        if (!res.ok) { showToast(res.error || 'Could not create exercise'); return; }
        state.exercises.push({ ...res.data, logged_count: 0 });
        await pick(res.data);
      },
    }),
  ]);

  renderCats();
  renderList();
  body.replaceChildren(...topNodes, catsRow, searchInput, listWrap, addForm);
  modal.classList.remove('hidden');
}

export function openExerciseEditor(ex, onSaved) {
  const modal = document.getElementById('exercise-edit-modal');
  const title = document.getElementById('ex-edit-title');
  const body = document.getElementById('ex-edit-body');
  title.textContent = `Edit: ${ex.name}`;

  const nameInput = el('input', {
    class: 'search-input',
    type: 'text',
    value: ex.name || '',
    style: 'margin-bottom:0',
  });
  const catSelect = el('select', {
    class: 'select-input',
    style: 'margin-bottom:0',
  }, BODY_PARTS.map((bp) => el('option', { value: bp, text: bp, selected: bp === ex.primary_muscle })));
  const modeSelect = el('select', {
    class: 'select-input',
    style: 'margin-bottom:0',
  }, [
    el('option', { value: '0', text: 'Weighted (lb)', selected: (ex.default_load_mode || 0) === 0 }),
    el('option', { value: '1', text: 'Bodyweight', selected: ex.default_load_mode === 1 }),
    el('option', { value: '2', text: 'Assisted', selected: ex.default_load_mode === 2 }),
  ]);
  const notesArea = el('textarea', {
    class: 'context-textarea',
    placeholder: 'Cue, seat pin, band setup, etc. — shown on every card for this exercise.',
    style: 'min-height:92px',
  });
  notesArea.value = ex.custom_notes || '';

  const videoInput = el('input', {
    class: 'search-input',
    type: 'url',
    placeholder: 'Optional demo video URL (https://...)',
    value: ex.custom_video_url || '',
    style: 'margin-bottom:0',
  });

  const saveBtn = el('button', {
    class: 'btn-primary',
    type: 'button',
    text: 'Save Exercise',
    onclick: async () => {
      const nm = nameInput.value.trim();
      if (!nm) { showToast('Name cannot be empty'); return; }
      const res = await apiJson('PUT', `/api/exercises/${ex.id}`, {
        name: nm,
        primary_muscle: catSelect.value,
        default_load_mode: parseInt(modeSelect.value, 10) || 0,
        has_custom_notes: true,
        custom_notes: notesArea.value.trim(),
        has_custom_video_url: true,
        custom_video_url: videoInput.value.trim(),
      });
      if (!res.ok) { showToast(res.error || 'Could not update exercise'); return; }
      const updated = res.data;
      const idx = state.exercises.findIndex((item) => item.id === updated.id);
      if (idx >= 0) state.exercises[idx] = { ...state.exercises[idx], ...updated };
      state.programDirty = true;
      modal.classList.add('hidden');
      showToast(`Saved ${updated.name}`);
      if (onSaved) onSaved(updated);
    },
  });

  const progNotesSlot = el('div', {});
  const existingLinksSlot = el('div', {});

  body.replaceChildren(
    el('div', { class: 'ex-edit-form' }, [
      el('label', { class: 'picker-section-title', style: 'margin:0', text: 'Exercise Name' }),
      nameInput,
      el('div', { class: 'add-ex-row' }, [
        el('div', {}, [
          el('div', { class: 'picker-section-title', style: 'margin:0 0 4px', text: 'Body Part' }),
          catSelect,
        ]),
        el('div', {}, [
          el('div', { class: 'picker-section-title', style: 'margin:0 0 4px', text: 'Load Type' }),
          modeSelect,
        ]),
      ]),
      el('label', { class: 'picker-section-title', style: 'margin:4px 0 0', text: 'Your Exercise Info (shown on every card)' }),
      notesArea,
      progNotesSlot,
      el('label', { class: 'picker-section-title', style: 'margin:4px 0 0', text: 'Custom Demo Video URL (optional)' }),
      videoInput,
      existingLinksSlot,
      el('div', { style: 'margin-top:6px' }, [saveBtn]),
      ex.logged_count > 0 ? el('button', {
        class: 'btn btn-secondary-full',
        type: 'button',
        text: `View History (${ex.logged_count} rounds)`,
        onclick: () => {
          modal.classList.add('hidden');
          state.tab = 'history';
          state.historyMode = 'exercise';
          state.selectedExerciseId = ex.id;
          updateTabs();
          hooks.loadHistoryTab();
        },
      }) : null,
    ]),
  );
  modal.classList.remove('hidden');

  // Asynchronously load seeded YouTube links & routine notes for reference
  apiGet(`/api/exercises/${ex.id}`).then((detail) => {
    if (!detail) return;
    const renderLinks = (links) => {
      if (!links || !links.length) { existingLinksSlot.replaceChildren(); return; }
      existingLinksSlot.replaceChildren(
        el('div', { class: 'ex-ref-section' }, [
          el('div', { class: 'picker-section-title', style: 'margin:0 0 6px', text: `Existing Demo Links (${links.length})` }),
          ...links.map((lnk) => el('div', { class: 'ex-ref-link-row' }, [
            el('div', { class: 'ex-ref-link-main' }, [
              el('a', {
                class: `pill-link ${lnk.kind === 'primary_video' ? '' : 'alt'}`,
                href: lnk.url, target: '_blank', rel: 'noopener',
              }, [iconSvg('play'), lnk.label || 'Demo Video']),
              lnk.context_label ? el('span', { class: 'ex-ref-url', style: 'color:var(--text);font-weight:500', text: lnk.context_label }) : null,
              el('span', { class: 'ex-ref-url', text: lnk.url }),
            ]),
            el('button', {
              class: 'sched-icon-btn danger', type: 'button',
              'aria-label': 'Remove demo link', text: '×',
              onclick: async () => {
                const res = await apiJson('POST', `/api/exercises/${ex.id}/remove-link`, { url: lnk.url });
                if (!res.ok) { showToast(res.error || 'Could not remove link'); return; }
                state.programDirty = true;
                showToast('Demo link removed');
                renderLinks(links.filter((x) => x.url !== lnk.url));
              },
            }),
          ])),
        ]),
      );
    };
    renderLinks(detail.links || []);

    const pNotes = detail.program_notes || [];
    if (pNotes.length) {
      progNotesSlot.replaceChildren(
        el('div', { class: 'ex-ref-section' }, [
          el('div', { class: 'picker-section-title', style: 'margin:0 0 6px', text: `Notes from Routines (${pNotes.length})` }),
          ...pNotes.map((pn) => {
            const combined = [pn.coaching_notes, pn.swap_notes ? `Options: ${pn.swap_notes}` : ''].filter(Boolean).join('\n');
            return el('div', { class: 'ex-ref-note-card' }, [
              el('div', { class: 'ex-ref-note-head' }, [
                el('span', { class: 'pill subtle', text: pn.context_label ? `${pn.program_name} · ${pn.context_label}` : pn.program_name }),
                el('button', {
                  class: 'btn-chip', type: 'button', text: 'Copy to my note',
                  onclick: () => {
                    const cur = notesArea.value.trim();
                    notesArea.value = cur ? `${cur}\n${combined}` : combined;
                    notesArea.focus();
                    showToast('Copied — tap Save Exercise to keep');
                  },
                }),
              ]),
              el('div', { class: 'ex-ref-note-body', text: combined }),
            ]);
          }),
        ]),
      );
    }
  }).catch(() => {});
}
