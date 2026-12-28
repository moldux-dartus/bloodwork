// Dedicated Exercises Library tab: browse, filter, create, and 1-tap edit exercises.
import { BODY_PARTS, LOAD_MODE_LABELS, state } from './state.js';
import { el, showToast } from './ui.js';
import { apiGet, apiJson } from './api.js';
import { openExerciseEditor } from './picker.js';

export async function loadExercisesLibrary() {
  try {
    state.exercises = await apiGet('/api/exercises');
  } catch {
    if (!state.exercises.length) showToast('Offline — exercises unavailable');
  }
  renderExercisesLibrary();
}

export function renderExercisesLibrary() {
  const root = document.getElementById('view-exercises');
  const nodes = [];

  const searchInput = el('input', {
    class: 'search-input ex-lib-search',
    type: 'text',
    placeholder: 'Search exercises...',
    value: state.exLibSearch,
    oninput: (e) => {
      state.exLibSearch = e.target.value;
      const pos = e.target.selectionStart;
      renderExercisesLibrary();
      const fresh = root.querySelector('.ex-lib-search');
      if (fresh) {
        fresh.focus();
        if (pos != null) fresh.setSelectionRange(pos, pos);
      }
    },
  });

  nodes.push(el('div', { class: 'ex-lib-top' }, [
    searchInput,
    el('button', {
      class: `btn-chip ${state.exLibNotesOnly ? 'active' : ''}`,
      type: 'button',
      style: 'min-height:44px;white-space:nowrap',
      text: 'With Notes',
      onclick: () => { state.exLibNotesOnly = !state.exLibNotesOnly; renderExercisesLibrary(); },
    }),
    el('button', {
      class: `btn-chip ${state.exLibShowNew ? 'active' : ''}`,
      type: 'button',
      style: 'min-height:44px;white-space:nowrap',
      text: state.exLibShowNew ? 'Cancel' : '+ New',
      onclick: () => { state.exLibShowNew = !state.exLibShowNew; renderExercisesLibrary(); },
    }),
  ]));

  if (state.exLibShowNew) {
    const nName = el('input', { class: 'search-input', type: 'text', placeholder: 'New exercise name (e.g. JM Press)', style: 'margin-bottom:0' });
    const nCat = el('select', { class: 'select-input', style: 'margin-bottom:0' },
      BODY_PARTS.map((bp) => el('option', { value: bp, text: bp, selected: state.exLibCategory === bp })));
    const nMode = el('select', { class: 'select-input', style: 'margin-bottom:0' }, [
      el('option', { value: '0', text: 'Weighted (lb)' }),
      el('option', { value: '1', text: 'Bodyweight' }),
      el('option', { value: '2', text: 'Assisted' }),
    ]);
    const nNotes = el('textarea', {
      class: 'context-textarea',
      placeholder: 'Optional cue / setup note (shown on every card)...',
      style: 'min-height:60px',
    });
    nodes.push(el('div', { class: 'card ex-edit-form', style: 'margin-bottom:10px' }, [
      el('div', { class: 'picker-section-title', style: 'margin:0', text: 'Create Custom Exercise' }),
      nName,
      el('div', { class: 'add-ex-row' }, [nCat, nMode]),
      nNotes,
      el('button', {
        class: 'btn-primary',
        type: 'button',
        text: 'Create Exercise',
        onclick: async () => {
          const nm = nName.value.trim();
          if (!nm) { showToast('Enter an exercise name'); return; }
          const res = await apiJson('POST', '/api/exercises', {
            name: nm,
            primary_muscle: nCat.value,
            default_load_mode: parseInt(nMode.value, 10) || 0,
          });
          if (!res.ok) { showToast(res.error || 'Could not create exercise'); return; }
          let created = res.data;
          const customNote = nNotes.value.trim();
          if (customNote) {
            const nRes = await apiJson('PUT', `/api/exercises/${created.id}`, { has_custom_notes: true, custom_notes: customNote });
            if (nRes.ok) created = nRes.data;
          }
          state.exercises.push({ ...created, logged_count: 0 });
          state.exLibShowNew = false;
          showToast(`Added ${created.name}`);
          renderExercisesLibrary();
        },
      }),
    ]));
  }

  nodes.push(el('div', { class: 'picker-cats' }, ['All', ...BODY_PARTS].map((cat) => {
    const cnt = state.exercises.filter((ex) => {
      if (state.exLibNotesOnly && !ex.custom_notes) return false;
      if (cat !== 'All' && ex.primary_muscle !== cat) return false;
      return true;
    }).length;
    return el('button', {
      class: `btn-chip ${state.exLibCategory === cat ? 'active' : ''}`,
      type: 'button',
      text: `${cat} (${cnt})`,
      onclick: () => { state.exLibCategory = cat; renderExercisesLibrary(); },
    });
  })));

  const q = state.exLibSearch.trim().toLowerCase();
  const filtered = state.exercises.filter((ex) => {
    if (state.exLibNotesOnly && !ex.custom_notes) return false;
    if (state.exLibCategory !== 'All' && ex.primary_muscle !== state.exLibCategory) return false;
    if (q && !ex.name.toLowerCase().includes(q) && !(ex.custom_notes || '').toLowerCase().includes(q)) return false;
    return true;
  });

  if (!filtered.length) {
    nodes.push(el('div', { class: 'card' }, [el('p', { text: 'No matching exercises.' })]));
  } else {
    nodes.push(el('div', { class: 'ex-lib-list' }, filtered.map((ex) => {
      const metaParts = [ex.primary_muscle, LOAD_MODE_LABELS[ex.default_load_mode] || 'Weighted'];
      if (ex.logged_count > 0) metaParts.push(`${ex.logged_count} logged`);
      return el('button', {
        class: 'ex-lib-row',
        type: 'button',
        onclick: () => openExerciseEditor(ex, () => renderExercisesLibrary()),
      }, [
        el('div', { class: 'ex-lib-main' }, [
          el('span', { class: 'ex-lib-name', text: ex.name }),
          el('span', { class: 'ex-lib-sub', text: metaParts.join(' · ') }),
          ex.custom_notes ? el('span', { class: 'ex-lib-note-preview', text: ex.custom_notes }) : null,
        ]),
        el('span', { class: 'ex-lib-edit-hint', text: 'Edit ›' }),
      ]);
    })));
  }

  root.replaceChildren(...nodes);
}
