// HTTP helpers and offline FIFO mutation queue (idempotent via mutation_id).
import { QUEUE_KEY, state } from './state.js';
import { uuid } from './ui.js';

export function loadQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]'); }
  catch { return []; }
}

export function saveQueue(q) {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  updateSyncBadge();
}

export function updateSyncBadge() {
  const badge = document.getElementById('sync-badge');
  if (!badge) return;
  const q = loadQueue();
  if (!navigator.onLine) {
    badge.className = 'sync-badge offline';
    badge.textContent = q.length ? `Offline · ${q.length}` : 'Offline';
  } else if (state.syncing) {
    badge.className = 'sync-badge pending';
    badge.textContent = `Syncing (${q.length})...`;
  } else if (q.length > 0) {
    badge.className = 'sync-badge pending';
    badge.textContent = `Retry · ${q.length}`;
  } else {
    badge.className = 'sync-badge synced';
    badge.textContent = 'Synced';
  }
}

export function enqueueMutation(method, url, body) {
  const q = loadQueue();
  q.push({ id: body.mutation_id || uuid(), method, url, body, created_at: Date.now() });
  saveQueue(q);
  flushQueue();
}

export async function flushQueue() {
  if (state.syncing || !navigator.onLine) { updateSyncBadge(); return; }
  const q = loadQueue();
  if (!q.length) { updateSyncBadge(); return; }

  state.syncing = true;
  updateSyncBadge();

  while (q.length > 0) {
    const item = q[0];
    try {
      const res = await fetch(item.url, {
        method: item.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.body),
      });
      if (res.ok || res.status === 400 || res.status === 404) {
        q.shift();
        saveQueue(q);
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.workout_log_id && state.dayData) {
            for (const part of state.dayData.parts) {
              if (part.day_slot.id === item.body.day_slot_id && !part.workout_log_id) {
                part.workout_log_id = data.workout_log_id;
              }
            }
          }
        }
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  state.syncing = false;
  updateSyncBadge();
}

export async function apiGet(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Unified JSON request helper for online mutations (returns { ok, status, data, error, offline }).
export async function apiJson(method, url, body = null) {
  try {
    const opts = { method };
    if (body !== null) {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, status: res.status, data, error: (data && data.error) || `HTTP ${res.status}`, offline: false };
    }
    return { ok: true, status: res.status, data, error: null, offline: false };
  } catch {
    return { ok: false, status: 0, data: null, error: 'Offline — try again when connected', offline: true };
  }
}
