// Shared DOM builders, toast notifications, tabs, stepper widget, and RPE modal.
import { RPE_TABLE, state, tagMeta } from './state.js';

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return node;
}

export function svgEl(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export function iconSvg(name, className = 'ui-icon') {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    class: className,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  const add = (tag, attrs) => svg.appendChild(svgEl(tag, attrs));
  if (name === 'sound-on') {
    add('path', { d: 'M11 5L6 9H3v6h3l5 4V5z' });
    add('path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' });
  } else if (name === 'sound-off') {
    add('path', { d: 'M11 5L6 9H3v6h3l5 4V5z' });
    add('path', { d: 'M16 9l5 6M21 9l-5 6' });
  } else if (name === 'timer') {
    add('circle', { cx: 12, cy: 13.5, r: 7.5 });
    add('path', { d: 'M9.5 3h5M12 3v3M12 13.5l3-2.5' });
  } else if (name === 'download') {
    add('path', { d: 'M12 4v11M8 11l4 4 4-4M4.5 19.5h15' });
  } else if (name === 'play') {
    add('polygon', { points: '8,6 19,12 8,18', fill: 'currentColor', stroke: 'none' });
  } else if (name === 'external') {
    add('path', { d: 'M14 4h6v6M20 4l-9 9M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5' });
  }
  return svg;
}

export function uuid() {
  if (crypto && crypto.randomUUID) return crypto.randomUUID();
  return `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 2400);
}

export function renderTagMini(key) {
  const meta = tagMeta(key);
  return el('span', { class: `tag-mini ${meta.kind === 'good' ? 'good' : ''}`, text: meta.label });
}

export function makeCardioStepper(label, value, { min = 0, max = 9999, step = 1, onChange }) {
  const input = el('input', {
    class: 'reps-input',
    type: 'text',
    inputmode: 'numeric',
    value: String(value),
    'aria-label': label,
    onchange: (e) => {
      const parsed = parseInt(e.target.value, 10);
      const next = Math.max(min, Math.min(max, Number.isFinite(parsed) ? parsed : min));
      onChange(next);
    },
  });
  const bump = (delta) => {
    const cur = parseInt(input.value, 10);
    const base = Number.isFinite(cur) ? cur : value;
    const next = Math.max(min, Math.min(max, base + delta));
    input.value = String(next);
    onChange(next);
  };
  return el('div', { class: 'cardio-stepper-field' }, [
    el('span', { class: 'cardio-field-lbl', text: label }),
    el('div', { class: 'reps-stepper cardio-stepper' }, [
      el('button', {
        class: 'reps-step-btn',
        type: 'button',
        'aria-label': `Decrease ${label}`,
        text: '−',
        onclick: () => bump(-step),
      }),
      input,
      el('button', {
        class: 'reps-step-btn',
        type: 'button',
        'aria-label': `Increase ${label}`,
        text: '+',
        onclick: () => bump(step),
      }),
    ]),
  ]);
}

export function updateTabs() {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${state.tab}`).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === state.tab);
  });
}

export function openRpeModal() {
  const body = document.getElementById('rpe-body');
  const links = (state.dayData && state.dayData.reference_links) || [];
  const rows = RPE_TABLE.map((row) => {
    const match = links.find((l) => l.label.toLowerCase().includes(row.desc.toLowerCase().slice(0, 14)));
    return el('div', { class: 'rpe-row' }, [
      el('div', { style: 'display:flex;gap:8px;align-items:baseline' }, [
        el('span', { class: 'rpe-val', text: row.val }),
        el('span', { text: row.desc }),
      ]),
      match ? el('a', { class: 'pill-link', href: match.url, target: '_blank', rel: 'noopener', 'aria-label': 'Reference video' }, [iconSvg('play')]) : null,
    ]);
  });
  if (links.length) {
    rows.push(el('p', { style: 'font-size:12px;color:var(--muted);margin-top:12px', text: 'RPE 6–10 effort guide & reference links.' }));
  }
  body.replaceChildren(...rows);
  document.getElementById('rpe-modal').classList.remove('hidden');
}
