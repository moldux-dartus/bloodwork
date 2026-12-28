// Cardio protocols, dual-ring SVG dial timer (with in-place tick updates), audio chimes, and logs.
import {
  CARDIO_COLORS, CARDIO_MODALITIES, fmtClock, fmtDurationHuman, hooks, state,
} from './state.js';
import { el, iconSvg, makeCardioStepper, showToast, svgEl, uuid } from './ui.js';
import { apiGet, apiJson, enqueueMutation } from './api.js';

export async function loadCardioProtocols() {
  try {
    state.cardioProtocols = await apiGet('/api/cardio/protocols');
  } catch {
    if (!state.cardioProtocols.length) {
      state.cardioProtocols = [
        {
          id: 0, slug: 'liss', name: 'LISS (Steady State)', kind: 'liss',
          description: 'Low-intensity steady state cardio.', is_builtin: true,
          phases_json: JSON.stringify([{ kind: 'steady', label: 'Steady State', duration_sec: 1800, hint: '20-40m · 130-140 HR · RPE 3-4' }]),
        },
      ];
    }
  }
}

export async function loadCardioLogs() {
  try {
    state.cardioLogs = await apiGet('/api/cardio/logs?limit=50');
  } catch {
    state.cardioLogs = [];
  }
}

export function renderCardioLogRow(c, compact) {
  const dt = c.completed_at ? new Date(c.completed_at * 1000).toLocaleDateString() : '';
  const dayInfo = c.rel_day > 0 ? `Cycle ${c.cycle_number} · Day ${c.rel_day}` : '';
  const meta = [compact ? '' : dt, dayInfo, c.modality].filter(Boolean).join(' · ');
  return el('div', { class: 'cardio-log-row' }, [
    el('div', { class: 'cardio-log-main' }, [
      el('div', { class: 'cardio-log-head' }, [
        el('strong', { text: c.protocol_name }),
        el('span', { class: `cardio-kind-badge ${c.kind}`, text: c.kind.toUpperCase() }),
        el('span', { class: 'ex-target-inline', text: fmtDurationHuman(c.duration_sec) }),
      ]),
      meta ? el('div', { class: 'hist-meta', text: meta }) : null,
      c.notes ? el('div', { class: 'hist-note', text: c.notes }) : null,
    ]),
    el('button', {
      class: 'sched-icon-btn danger',
      type: 'button',
      'aria-label': 'Delete cardio log',
      text: '×',
      onclick: async () => {
        const res = await apiJson('DELETE', `/api/cardio/logs/${c.id}`);
        if (!res.ok) { showToast(res.error || 'Could not delete cardio log'); return; }
        showToast('Cardio log deleted');
        if (state.dayData && state.dayData.cardio_logs) {
          state.dayData.cardio_logs = state.dayData.cardio_logs.filter((x) => x.id !== c.id);
          hooks.renderToday();
        }
        if (state.historyMode === 'cardio') {
          state.cardioLogs = state.cardioLogs.filter((x) => x.id !== c.id);
          hooks.renderHistory();
        }
      },
    }),
  ]);
}

export function expandCardioPhases(phases) {
  const steps = [];
  let cursor = 0;
  for (const p of (phases || [])) {
    if (p.kind === 'intervals') {
      const rounds = Math.max(1, parseInt(p.rounds, 10) || 1);
      const wSec = Math.max(1, parseInt(p.work_sec, 10) || 15);
      const rSec = Math.max(0, parseInt(p.rest_sec, 10) || 0);
      for (let r = 1; r <= rounds; r++) {
        steps.push({
          kind: 'work', phaseLabel: p.label || 'Intervals', badge: 'SPRINT',
          round: r, totalRounds: rounds, durationSec: wSec,
          startSec: cursor, endSec: cursor + wSec, color: CARDIO_COLORS.work,
        });
        cursor += wSec;
        if (rSec > 0) {
          steps.push({
            kind: 'recovery', phaseLabel: p.label || 'Intervals', badge: 'RECOVER',
            round: r, totalRounds: rounds, durationSec: rSec,
            startSec: cursor, endSec: cursor + rSec, color: CARDIO_COLORS.recovery,
          });
          cursor += rSec;
        }
      }
    } else {
      const dur = Math.max(1, parseInt(p.duration_sec, 10) || 60);
      const k = CARDIO_COLORS[p.kind] ? p.kind : 'steady';
      const badgeMap = { warmup: 'WARM-UP', rest: 'REST', steady: 'LISS', cooldown: 'COOLDOWN' };
      steps.push({
        kind: k, phaseLabel: p.label || badgeMap[k] || 'Steady', badge: badgeMap[k] || 'STEADY',
        round: 0, totalRounds: 0, durationSec: dur,
        startSec: cursor, endSec: cursor + dur, color: CARDIO_COLORS[k],
      });
      cursor += dur;
    }
  }
  return { steps, totalSec: cursor };
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const sweep = Math.min(359.95, Math.max(0.1, endDeg - startDeg));
  const endA = startDeg + sweep;
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endA);
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function buildCardioDialSvg(steps, totalSec, elapsedSec, curStep, stageRemSec) {
  const cx = 140;
  const cy = 140;
  const outerR = 118;
  const innerR = 96;
  const svg = svgEl('svg', { viewBox: '0 0 280 280', class: 'cardio-dial-svg' });

  svg.appendChild(svgEl('circle', { cx, cy, r: outerR, fill: 'none', stroke: '#22222a', 'stroke-width': 14 }));
  svg.appendChild(svgEl('circle', { cx, cy, r: innerR, fill: 'none', stroke: '#18181f', 'stroke-width': 8 }));

  if (totalSec > 0 && steps.length > 0) {
    const gapBase = steps.length > 1 ? 1.4 : 0;
    for (const st of steps) {
      const sDeg = (st.startSec / totalSec) * 360;
      const eDeg = (st.endSec / totalSec) * 360;
      const sweep = eDeg - sDeg;
      const gap = Math.min(gapBase, sweep * 0.25);
      const a0 = sDeg + gap / 2;
      const a1 = eDeg - gap / 2;
      if (a1 <= a0) continue;

      svg.appendChild(svgEl('path', {
        d: describeArc(cx, cy, outerR, a0, a1),
        fill: 'none', stroke: st.color, 'stroke-width': 14, 'stroke-opacity': 0.24,
      }));
      if (elapsedSec >= st.endSec) {
        svg.appendChild(svgEl('path', {
          d: describeArc(cx, cy, outerR, a0, a1),
          fill: 'none', stroke: st.color, 'stroke-width': 14, 'stroke-opacity': 0.95,
        }));
      } else if (elapsedSec > st.startSec) {
        const frac = (elapsedSec - st.startSec) / st.durationSec;
        const midA = a0 + (a1 - a0) * frac;
        if (midA > a0 + 0.1) {
          svg.appendChild(svgEl('path', {
            d: describeArc(cx, cy, outerR, a0, midA),
            fill: 'none', stroke: st.color, 'stroke-width': 14, 'stroke-opacity': 1,
          }));
        }
      }
    }

    const innerCirc = 2 * Math.PI * innerR;
    const stageFrac = curStep && curStep.durationSec > 0
      ? Math.max(0, Math.min(1, stageRemSec / curStep.durationSec))
      : 0;
    svg.appendChild(svgEl('circle', {
      cx, cy, r: innerR, fill: 'none',
      stroke: curStep ? curStep.color : '#dc2626',
      'stroke-width': 8, 'stroke-linecap': 'round',
      'stroke-dasharray': innerCirc.toFixed(2),
      'stroke-dashoffset': (innerCirc * (1 - stageFrac)).toFixed(2),
      transform: `rotate(-90 ${cx} ${cy})`,
    }));

    const curDeg = Math.min(360, (elapsedSec / totalSec) * 360);
    const pt = polarToCartesian(cx, cy, outerR, curDeg);
    svg.appendChild(svgEl('circle', { cx: pt.x.toFixed(2), cy: pt.y.toFixed(2), r: 9, fill: curStep ? curStep.color : '#dc2626', opacity: 0.4 }));
    svg.appendChild(svgEl('circle', { cx: pt.x.toFixed(2), cy: pt.y.toFixed(2), r: 5.5, fill: '#f4f4f6' }));
  }

  return svg;
}

function playCardioBeep(kind) {
  if (!state.cardioSound) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!state.cardioAudioCtx) state.cardioAudioCtx = new AC();
    const ctx = state.cardioAudioCtx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const tone = (freq, startOffset, dur, gainVal) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainVal, ctx.currentTime + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startOffset);
      osc.stop(ctx.currentTime + startOffset + dur + 0.02);
    };
    if (kind === 'countdown') tone(880, 0, 0.08, 0.08);
    else if (kind === 'work') { tone(660, 0, 0.12, 0.14); tone(990, 0.14, 0.18, 0.16); }
    else if (kind === 'recovery') { tone(523, 0, 0.14, 0.12); tone(392, 0.16, 0.2, 0.12); }
    else if (kind === 'finish') { tone(523, 0, 0.18, 0.14); tone(659, 0.18, 0.18, 0.14); tone(784, 0.36, 0.35, 0.16); }
  } catch { /* ignore audio errors */ }
  if (navigator.vibrate) {
    if (kind === 'work') navigator.vibrate([120, 60, 120]);
    else if (kind === 'recovery') navigator.vibrate([180]);
    else if (kind === 'finish') navigator.vibrate([200, 80, 200, 80, 300]);
  }
}

async function releaseCardioWakeLock() {
  const r = state.cardioRunner;
  if (r && r.wakeLock) {
    try { await r.wakeLock.release(); } catch { /* ignore */ }
    r.wakeLock = null;
  }
}

async function acquireCardioWakeLock() {
  const r = state.cardioRunner;
  if (!r || !('wakeLock' in navigator)) return;
  try { r.wakeLock = await navigator.wakeLock.request('screen'); } catch { /* ignore */ }
}

export function stopCardioRunner() {
  if (state.cardioRunner && state.cardioRunner.intervalId) {
    clearInterval(state.cardioRunner.intervalId);
  }
  releaseCardioWakeLock();
  state.cardioRunner = null;
}

async function saveCardioSessionLog(payload) {
  const run = state.dayData ? state.dayData.run : null;
  const body = {
    mutation_id: uuid(),
    run_id: run ? run.id : 0,
    rel_day: state.dayData ? state.dayData.logical_rel_day : 0,
    cycle_number: run ? run.cycle_number : 0,
    protocol_id: payload.protocol_id || 0,
    protocol_name: payload.protocol_name || 'Cardio',
    kind: payload.kind || 'liss',
    modality: payload.modality || '',
    duration_sec: Math.max(1, Math.round(payload.duration_sec || 0)),
    phases_json: JSON.stringify(payload.phases || []),
    notes: payload.notes || '',
  };
  const res = await apiJson('POST', '/api/cardio/logs', body);
  if (res.offline) {
    enqueueMutation('POST', '/api/cardio/logs', body);
    showToast('Saved offline — will sync when online');
    return;
  }
  if (!res.ok) {
    showToast(res.error || 'Could not save cardio log');
    return;
  }
  showToast(`Logged ${body.protocol_name} (${fmtDurationHuman(body.duration_sec)})`);
  if (state.dayData) {
    if (!state.dayData.cardio_logs) state.dayData.cardio_logs = [];
    state.dayData.cardio_logs.push({
      ...body, id: res.data.id || 0, completed_at: Math.floor(Date.now() / 1000),
    });
    hooks.renderToday();
  }
  if (state.historyMode === 'cardio') {
    await loadCardioLogs();
    hooks.renderHistory();
  }
}

export async function openCardioModal() {
  await loadCardioProtocols();
  const modal = document.getElementById('cardio-modal');
  const title = document.getElementById('cardio-title');
  const body = document.getElementById('cardio-body');
  const soundBtn = document.getElementById('cardio-sound-btn');
  soundBtn.replaceChildren(iconSvg(state.cardioSound ? 'sound-on' : 'sound-off'));
  soundBtn.classList.toggle('active', state.cardioSound);

  const parseProtoPhases = (p) => {
    try {
      const arr = JSON.parse(p.phases_json || '[]');
      return Array.isArray(arr) ? arr.map((x) => ({ ...x })) : [];
    } catch {
      return [{ kind: 'steady', label: 'Steady State', duration_sec: 1800, hint: '' }];
    }
  };

  let selectedProto = state.cardioProtocols[0] || {
    id: 0, slug: 'liss', name: 'LISS (Steady State)', kind: 'liss', description: '', is_builtin: true,
    phases_json: JSON.stringify([{ kind: 'steady', label: 'Steady State', duration_sec: 1800, hint: '' }]),
  };
  let customMode = false;
  let customName = '';
  let customKind = 'hiit';
  let modality = 'Incline Walk';
  let notes = '';
  let manualMode = false;
  let phases = parseProtoPhases(selectedProto);

  const renderSetup = () => {
    stopCardioRunner();
    title.textContent = 'Cardio';
    const { totalSec } = expandCardioPhases(phases);

    const protoRow = el('div', { class: 'picker-cats' }, [
      ...state.cardioProtocols.map((p) =>
        el('button', {
          class: `btn-chip ${!customMode && selectedProto.id === p.id ? 'active' : ''}`,
          type: 'button', text: p.name,
          onclick: () => {
            customMode = false; manualMode = false; selectedProto = p;
            phases = parseProtoPhases(p); renderSetup();
          },
        })
      ),
      el('button', {
        class: `btn-chip ${customMode ? 'active' : ''}`,
        type: 'button', text: '+ Custom',
        onclick: () => {
          customMode = true; manualMode = false; customName = ''; customKind = 'hiit';
          phases = [
            { kind: 'warmup', label: 'Warm-Up', duration_sec: 300, hint: '' },
            { kind: 'intervals', label: 'Intervals', rounds: 5, work_sec: 30, rest_sec: 30, hint: '' },
            { kind: 'cooldown', label: 'Cooldown', duration_sec: 180, hint: '' },
          ];
          renderSetup();
        },
      }),
    ]);

    const modInput = el('input', {
      class: 'search-input', type: 'text',
      placeholder: 'Machine / modality (e.g. Bike, Incline Walk)...',
      value: modality, style: 'margin-bottom:0',
      oninput: (e) => { modality = e.target.value; },
    });
    const modChips = el('div', { class: 'picker-cats', style: 'margin-bottom:6px' }, CARDIO_MODALITIES.map((m) =>
      el('button', {
        class: `btn-chip ${modality === m ? 'active' : ''}`,
        type: 'button', text: m,
        onclick: () => { modality = m; modInput.value = m; renderSetup(); },
      })
    ));

    const phaseEditors = phases.map((ph, idx) => {
      const isInt = ph.kind === 'intervals';
      const color = CARDIO_COLORS[isInt ? 'work' : (CARDIO_COLORS[ph.kind] ? ph.kind : 'steady')];
      const delBtn = (customMode || phases.length > 1) ? el('button', {
        class: 'sched-icon-btn danger', type: 'button', text: '×',
        onclick: () => { phases.splice(idx, 1); renderSetup(); },
      }) : null;

      if (isInt) {
        return el('div', { class: 'cardio-phase-editor', style: `border-left: 3px solid ${color}` }, [
          el('div', { class: 'cardio-phase-top' }, [el('strong', { text: ph.label || 'Intervals' }), delBtn]),
          ph.hint ? el('div', { class: 'hist-meta', text: ph.hint }) : null,
          el('div', { class: 'cardio-phase-inputs cols-3' }, [
            makeCardioStepper('Rounds', ph.rounds || 5, { min: 1, max: 99, step: 1, onChange: (v) => { ph.rounds = v; renderSetup(); } }),
            makeCardioStepper('Work (s)', ph.work_sec || 15, { min: 5, max: 600, step: 5, onChange: (v) => { ph.work_sec = v; renderSetup(); } }),
            makeCardioStepper('Rec (s)', ph.rest_sec || 45, { min: 0, max: 600, step: 5, onChange: (v) => { ph.rest_sec = v; renderSetup(); } }),
          ]),
        ]);
      }

      const minVal = Math.floor((ph.duration_sec || 60) / 60);
      const secVal = (ph.duration_sec || 60) % 60;
      return el('div', { class: 'cardio-phase-editor', style: `border-left: 3px solid ${color}` }, [
        el('div', { class: 'cardio-phase-top' }, [el('strong', { text: ph.label || ph.kind }), delBtn]),
        ph.hint ? el('div', { class: 'hist-meta', text: ph.hint }) : null,
        el('div', { class: 'cardio-phase-inputs cols-2' }, [
          makeCardioStepper('Min', minVal, {
            min: 0, max: 180, step: 1,
            onChange: (nm) => { ph.duration_sec = Math.max(1, nm * 60 + ((ph.duration_sec || 0) % 60)); renderSetup(); },
          }),
          makeCardioStepper('Sec', secVal, {
            min: 0, max: 59, step: 5,
            onChange: (ns) => { ph.duration_sec = Math.max(1, Math.floor((ph.duration_sec || 0) / 60) * 60 + Math.min(59, ns)); renderSetup(); },
          }),
        ]),
      ]);
    });

    const customMeta = customMode ? [
      el('input', {
        class: 'search-input', type: 'text', placeholder: 'Protocol name (e.g. Bike Tabata)',
        value: customName, style: 'margin-bottom:6px',
        oninput: (e) => { customName = e.target.value; },
      }),
      el('div', { class: 'picker-cats', style: 'margin-bottom:8px' }, [
        el('button', { class: `btn-chip ${customKind === 'liss' ? 'active' : ''}`, type: 'button', text: 'LISS', onclick: () => { customKind = 'liss'; renderSetup(); } }),
        el('button', { class: `btn-chip ${customKind === 'hiit' ? 'active' : ''}`, type: 'button', text: 'HIIT', onclick: () => { customKind = 'hiit'; renderSetup(); } }),
        el('button', { class: 'btn-chip', type: 'button', text: '+ Steady', onclick: () => { phases.push({ kind: 'steady', label: 'Steady', duration_sec: 600, hint: '' }); renderSetup(); } }),
        el('button', { class: 'btn-chip', type: 'button', text: '+ Intervals', onclick: () => { phases.push({ kind: 'intervals', label: 'Intervals', rounds: 5, work_sec: 30, rest_sec: 30, hint: '' }); renderSetup(); } }),
        el('button', { class: 'btn-chip', type: 'button', text: '+ Rest', onclick: () => { phases.push({ kind: 'rest', label: 'Rest', duration_sec: 180, hint: '' }); renderSetup(); } }),
      ]),
    ] : [];

    const notesInput = el('textarea', {
      class: 'context-textarea',
      placeholder: 'Optional note (e.g. kept incline at 8%, legs felt fresh)...',
      style: 'min-height:56px',
      oninput: (e) => { notes = e.target.value; },
    });
    notesInput.value = notes;

    const actions = [
      el('button', {
        class: 'btn-primary', type: 'button',
        text: `Start Guided Timer (${fmtClock(totalSec)})`,
        onclick: () => startRunner(),
      }),
      el('button', {
        class: 'btn btn-secondary-full', type: 'button',
        text: manualMode ? 'Hide Manual Log' : 'Log Manually Instead',
        onclick: () => { manualMode = !manualMode; renderSetup(); },
      }),
    ];

    if (customMode) {
      actions.push(el('button', {
        class: 'btn btn-secondary-full', type: 'button', text: 'Save as Custom Protocol',
        onclick: async () => {
          if (!customName.trim()) { showToast('Enter a protocol name'); return; }
          const res = await apiJson('POST', '/api/cardio/protocols', {
            name: customName.trim(), kind: customKind, description: '',
            phases_json: JSON.stringify(phases),
          });
          if (!res.ok) { showToast(res.error || 'Could not save protocol'); return; }
          state.cardioProtocols.push(res.data);
          selectedProto = res.data;
          customMode = false;
          showToast(`Saved ${res.data.name}`);
          renderSetup();
        },
      }));
    } else if (!selectedProto.is_builtin) {
      actions.push(el('button', {
        class: 'btn-chip', type: 'button',
        style: 'align-self:flex-start;color:var(--accent-hot);border-color:rgba(239,35,42,0.5)',
        text: 'Delete Custom Protocol',
        onclick: async () => {
          const res = await apiJson('DELETE', `/api/cardio/protocols/${selectedProto.id}`);
          if (!res.ok) { showToast(res.error || 'Could not delete'); return; }
          state.cardioProtocols = state.cardioProtocols.filter((p) => p.id !== selectedProto.id);
          selectedProto = state.cardioProtocols[0];
          phases = parseProtoPhases(selectedProto);
          showToast('Protocol deleted');
          renderSetup();
        },
      }));
    }

    const manualBox = manualMode ? el('div', { class: 'cardio-manual-box' }, [
      el('div', { class: 'picker-section-title', style: 'margin:0 0 6px', text: 'Manual Entry' }),
      el('button', {
        class: 'btn-primary', type: 'button', text: `Log ${fmtDurationHuman(totalSec)} Now`,
        onclick: async () => {
          await saveCardioSessionLog({
            protocol_id: customMode ? 0 : selectedProto.id,
            protocol_name: customMode ? (customName.trim() || 'Custom Cardio') : selectedProto.name,
            kind: customMode ? customKind : selectedProto.kind,
            modality, duration_sec: totalSec, phases, notes,
          });
          modal.classList.add('hidden');
        },
      }),
    ]) : null;

    body.replaceChildren(...[
      protoRow,
      !customMode && selectedProto.description ? el('p', { class: 'hist-meta', style: 'margin:0 0 10px', text: selectedProto.description }) : null,
      ...customMeta,
      el('div', { class: 'picker-section-title', style: 'margin:4px 0 6px', text: 'Modality' }),
      modChips,
      modInput,
      el('div', { class: 'picker-section-title', style: 'margin:12px 0 6px', text: `Stages · Total ${fmtClock(totalSec)}` }),
      ...phaseEditors,
      el('div', { class: 'picker-section-title', style: 'margin:10px 0 4px', text: 'Notes (optional)' }),
      notesInput,
      manualBox,
      el('div', { class: 'modal-actions' }, actions),
    ].filter(Boolean));
    body.scrollTop = 0;
  };

  // Builds the live timer DOM ONCE and updates only SVG + text/classes on each 200ms tick.
  const startRunner = () => {
    const { steps, totalSec } = expandCardioPhases(phases);
    if (!steps.length || totalSec <= 0) { showToast('Add at least one stage'); return; }
    const protoName = customMode ? (customName.trim() || 'Custom Cardio') : selectedProto.name;
    const protoKind = customMode ? customKind : selectedProto.kind;
    const protoId = customMode ? 0 : selectedProto.id;

    const runner = {
      protoId, protoName, protoKind, steps, totalSec,
      elapsedSec: 0, running: true, finished: false,
      lastTickMs: performance.now(), lastStepIdx: -1, lastBeepRem: -1,
      intervalId: null, wakeLock: null,
    };
    state.cardioRunner = runner;
    title.textContent = protoName;
    acquireCardioWakeLock();

    const findStep = (elSec) => {
      for (let i = 0; i < runner.steps.length; i++) {
        if (elSec < runner.steps[i].endSec) return i;
      }
      return runner.steps.length - 1;
    };

    const dialSlot = el('div', { class: 'cardio-dial-slot' });
    const badgeEl = el('div', { class: 'cardio-stage-pill' });
    const stageLabelEl = el('div', { class: 'cardio-stage-label' });
    const stageTimeEl = el('div', { class: 'cardio-stage-time' });
    const totalTimeEl = el('div', { class: 'cardio-total-time' });
    const nextHintEl = el('div', { class: 'cardio-next-hint' });
    const dialWrap = el('div', { class: 'cardio-dial-wrap' }, [
      dialSlot,
      el('div', { class: 'cardio-dial-center' }, [badgeEl, stageLabelEl, stageTimeEl, totalTimeEl, nextHintEl]),
    ]);

    const playBtn = el('button', {
      class: 'btn cardio-play-btn', type: 'button', text: 'Pause',
      onclick: () => {
        if (runner.finished) {
          runner.elapsedSec = 0; runner.finished = false; runner.running = true;
          runner.lastStepIdx = -1; runner.lastTickMs = performance.now();
          acquireCardioWakeLock();
        } else {
          runner.running = !runner.running;
          runner.lastTickMs = performance.now();
          if (runner.running) acquireCardioWakeLock();
          else releaseCardioWakeLock();
        }
        updateLive();
      },
    });

    const controls = el('div', { class: 'cardio-controls' }, [
      el('button', {
        class: 'btn-chip', type: 'button', text: '‹ Prev',
        onclick: () => {
          const clamped = Math.min(runner.totalSec, Math.max(0, runner.elapsedSec));
          const idx = findStep(clamped);
          const targetIdx = clamped - runner.steps[idx].startSec > 3 ? idx : Math.max(0, idx - 1);
          runner.elapsedSec = runner.steps[targetIdx].startSec;
          runner.finished = false; runner.lastStepIdx = targetIdx;
          runner.lastTickMs = performance.now(); updateLive();
        },
      }),
      el('button', {
        class: 'btn-chip', type: 'button', text: '−15s',
        onclick: () => {
          runner.elapsedSec = Math.max(0, runner.elapsedSec - 15);
          runner.finished = false; runner.lastTickMs = performance.now(); updateLive();
        },
      }),
      playBtn,
      el('button', {
        class: 'btn-chip', type: 'button', text: '+15s',
        onclick: () => {
          runner.elapsedSec = Math.min(runner.totalSec, runner.elapsedSec + 15);
          runner.lastTickMs = performance.now(); updateLive();
        },
      }),
      el('button', {
        class: 'btn-chip', type: 'button', text: 'Skip ›',
        onclick: () => {
          const idx = findStep(Math.min(runner.totalSec, Math.max(0, runner.elapsedSec)));
          if (idx + 1 < runner.steps.length) {
            runner.elapsedSec = runner.steps[idx + 1].startSec;
            runner.lastStepIdx = idx + 1;
          } else {
            runner.elapsedSec = runner.totalSec;
            runner.finished = true; runner.running = false;
          }
          runner.lastTickMs = performance.now(); updateLive();
        },
      }),
    ]);

    const finishBtn = el('button', {
      class: 'btn-primary', type: 'button',
      onclick: async () => {
        const clamped = Math.min(runner.totalSec, Math.max(0, runner.elapsedSec));
        const loggedDur = runner.finished ? runner.totalSec : Math.max(1, Math.round(clamped));
        stopCardioRunner();
        await saveCardioSessionLog({
          protocol_id: runner.protoId, protocol_name: runner.protoName,
          kind: runner.protoKind, modality, duration_sec: loggedDur, phases, notes,
        });
        modal.classList.add('hidden');
      },
    });

    const footerActions = el('div', { class: 'modal-actions' }, [
      finishBtn,
      el('button', { class: 'btn btn-secondary-full', type: 'button', text: 'Back to Setup', onclick: () => renderSetup() }),
    ]);

    const stepRowEls = runner.steps.map((st) =>
      el('div', { class: 'cardio-step-row' }, [
        el('span', { class: 'cardio-step-dot', style: `background:${st.color}` }),
        el('span', { class: 'cardio-step-name', text: st.totalRounds > 0 ? `${st.phaseLabel} · ${st.badge} ${st.round}/${st.totalRounds}` : st.phaseLabel }),
        el('span', { class: 'cardio-step-dur', text: fmtClock(st.durationSec) }),
      ])
    );
    const stepList = el('div', { class: 'cardio-phase-list' }, stepRowEls);

    body.replaceChildren(dialWrap, controls, footerActions, stepList);
    body.scrollTop = 0;

    const updateLive = () => {
      if (!state.cardioRunner || state.cardioRunner !== runner) return;
      const clamped = Math.min(runner.totalSec, Math.max(0, runner.elapsedSec));
      const idx = findStep(clamped);
      const curStep = runner.steps[idx];
      const nextStep = idx + 1 < runner.steps.length ? runner.steps[idx + 1] : null;
      const stageRem = runner.finished ? 0 : Math.max(0, curStep.endSec - clamped);

      if (runner.running && !runner.finished) {
        if (idx !== runner.lastStepIdx) {
          runner.lastStepIdx = idx;
          runner.lastBeepRem = -1;
          playCardioBeep(idx > 0 ? (curStep.kind === 'work' ? 'work' : 'recovery') : 'countdown');
        }
        const remCeil = Math.ceil(stageRem);
        if (remCeil >= 1 && remCeil <= 3 && remCeil !== runner.lastBeepRem && curStep.durationSec > 5) {
          runner.lastBeepRem = remCeil;
          playCardioBeep('countdown');
        }
      }

      const activeColor = runner.finished ? '#dc2626' : curStep.color;
      dialSlot.replaceChildren(buildCardioDialSvg(runner.steps, runner.totalSec, clamped, curStep, stageRem));
      badgeEl.textContent = runner.finished
        ? 'COMPLETE'
        : (curStep.totalRounds > 0 ? `${curStep.badge} · ${curStep.round}/${curStep.totalRounds}` : curStep.badge);
      badgeEl.style.color = activeColor;
      badgeEl.style.borderColor = `${activeColor}55`;
      stageLabelEl.textContent = runner.finished ? 'Session Finished' : curStep.phaseLabel;
      stageTimeEl.textContent = fmtClock(stageRem);
      totalTimeEl.textContent = `${fmtClock(clamped)} / ${fmtClock(runner.totalSec)}`;
      if (!runner.finished && nextStep) {
        nextHintEl.textContent = `Next: ${nextStep.badge === 'SPRINT' || nextStep.badge === 'RECOVER' ? `${nextStep.badge} ${nextStep.round}/${nextStep.totalRounds}` : nextStep.phaseLabel} (${fmtClock(nextStep.durationSec)})`;
        nextHintEl.style.display = '';
      } else {
        nextHintEl.style.display = 'none';
      }

      playBtn.textContent = runner.finished ? 'Restart' : (runner.running ? 'Pause' : 'Resume');
      playBtn.classList.toggle('paused', !runner.running && !runner.finished);

      finishBtn.textContent = runner.finished
        ? `Save & Log (${fmtDurationHuman(runner.totalSec)})`
        : `Finish & Log (${fmtDurationHuman(Math.max(1, Math.round(clamped)))})`;

      for (let i = 0; i < stepRowEls.length; i++) {
        stepRowEls[i].classList.toggle('current', !runner.finished && i === idx);
        stepRowEls[i].classList.toggle('done', runner.finished || clamped >= runner.steps[i].endSec);
      }
    };

    updateLive();
    runner.intervalId = setInterval(() => {
      if (!runner.running || runner.finished) return;
      const now = performance.now();
      runner.elapsedSec += (now - runner.lastTickMs) / 1000;
      runner.lastTickMs = now;
      if (runner.elapsedSec >= runner.totalSec) {
        runner.elapsedSec = runner.totalSec;
        runner.running = false;
        runner.finished = true;
        releaseCardioWakeLock();
        playCardioBeep('finish');
      }
      updateLive();
    }, 200);
  };

  renderSetup();
  modal.classList.remove('hidden');
}
