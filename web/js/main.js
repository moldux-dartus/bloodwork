// App bootstrap: registers cross-module hooks, binds global listeners, starts SW & loads Today.
import { hooks, state } from './state.js';
import { iconSvg, showToast, updateTabs, uuid } from './ui.js';
import { enqueueMutation, flushQueue, updateSyncBadge } from './api.js';
import { loadToday, loadWorkoutForEdit, renderToday } from './today.js';
import { loadPrograms } from './programs.js';
import { loadExercisesLibrary } from './exercises.js';
import { loadHistoryTab, renderHistory } from './history.js';
import { openCardioModal, stopCardioRunner } from './cardio.js';

hooks.renderToday = renderToday;
hooks.loadToday = loadToday;
hooks.renderHistory = renderHistory;
hooks.loadHistoryTab = loadHistoryTab;
hooks.loadWorkoutForEdit = loadWorkoutForEdit;
hooks.openCardioModal = openCardioModal;

function init() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      updateTabs();
      if (state.tab === 'today' && state.programDirty) {
        state.programDirty = false;
        loadToday(state.dayData && !state.dayData.editing_workout_id ? state.dayData.logical_rel_day : null);
      }
      if (state.tab === 'programs') loadPrograms();
      if (state.tab === 'exercises') loadExercisesLibrary();
      if (state.tab === 'history') loadHistoryTab();
    });
  });

  document.getElementById('sync-badge').addEventListener('click', () => {
    flushQueue().then(() => loadToday(state.dayData && !state.dayData.editing_workout_id ? state.dayData.logical_rel_day : null));
  });
  document.getElementById('rest-plus').addEventListener('click', () => { state.restSecLeft += 30; });
  document.getElementById('rest-dismiss').addEventListener('click', () => {
    clearInterval(state.restTimerId);
    document.getElementById('rest-timer').classList.add('hidden');
  });

  const bindClose = (ids, modalId, onClose) => {
    for (const id of ids) {
      document.getElementById(id).addEventListener('click', () => {
        if (onClose) onClose();
        document.getElementById(modalId).classList.add('hidden');
      });
    }
  };
  bindClose(['rpe-close', 'rpe-backdrop'], 'rpe-modal');
  bindClose(['picker-close', 'picker-backdrop'], 'exercise-picker-modal');
  bindClose(['ex-edit-close', 'ex-edit-backdrop'], 'exercise-edit-modal');
  bindClose(['cardio-close', 'cardio-backdrop'], 'cardio-modal', stopCardioRunner);

  document.getElementById('review-close').addEventListener('click', () => {
    if (state.dayData && state.dayData.pending_review) {
      enqueueMutation('POST', `/api/workouts/${state.dayData.pending_review.workout_log_id}/resolve-review`, {
        mutation_id: uuid(), has_context: false, tags: [], notes: '',
      });
    }
    document.getElementById('review-modal').classList.add('hidden');
  });
  document.getElementById('review-backdrop').addEventListener('click', () => document.getElementById('review-modal').classList.add('hidden'));

  document.getElementById('cardio-sound-btn').addEventListener('click', () => {
    state.cardioSound = !state.cardioSound;
    const b = document.getElementById('cardio-sound-btn');
    b.replaceChildren(iconSvg(state.cardioSound ? 'sound-on' : 'sound-off'));
    b.classList.toggle('active', state.cardioSound);
  });

  window.addEventListener('online', () => { showToast('Back online — syncing queue'); flushQueue(); });
  window.addEventListener('offline', updateSyncBadge);

  updateSyncBadge();
  flushQueue();
  loadToday();
}

init();
