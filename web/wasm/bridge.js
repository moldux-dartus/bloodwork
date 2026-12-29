import { start } from './ui/host.js'

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const encoder = new TextEncoder()

const KEY_SERVER_URL = 'heem_server_url'
const KEY_OUTBOX = 'heem_outbox'
const KEY_CACHED_TODAY = 'heem_cached_today'
const KEY_SHOW_INFO = 'heem_show_info'
const KEY_THEME_PACK = 'heem_theme_pack'
const KEY_CACHED_BODYWEIGHT = 'heem_cached_bodyweight'
const KEY_CACHED_FOOD_DAY = 'heem_cached_food_day'
const KEY_CACHED_FOOD_14D = 'heem_cached_food_14d'

function localTodayYmd() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function localNowHm() {
  const d = new Date()
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

let serverUrl = ''
let draining = false
let drainAgain = false

function readStorage(key) {
  try {
    return window.localStorage?.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage?.setItem(key, value)
  } catch {
  }
  if (key === KEY_SERVER_URL) {
    serverUrl = (value || '').trim()
  }
}

function resolveTarget(target) {
  if (target.startsWith('http://') || target.startsWith('https://')) {
    return target
  }
  if (!serverUrl) return target
  const base = serverUrl.endsWith('/') ? serverUrl.slice(0, -1) : serverUrl
  const path = target.startsWith('/') ? target : `/${target}`
  return `${base}${path}`
}

function initState(ui, triggerRender) {
  serverUrl = readStorage(KEY_SERVER_URL).trim()
  const payload = JSON.stringify({
    seed: `w${Date.now()}`,
    server_url: serverUrl,
    outbox_json: readStorage(KEY_OUTBOX),
    cached_today_json: readStorage(KEY_CACHED_TODAY),
    show_info: readStorage(KEY_SHOW_INFO),
    theme_pack: readStorage(KEY_THEME_PACK) || 'crimson',
    is_native: false,
    cached_bodyweight_json: readStorage(KEY_CACHED_BODYWEIGHT),
    today_date: localTodayYmd(),
    cached_food_day_json: readStorage(KEY_CACHED_FOOD_DAY),
    cached_food_14d_json: readStorage(KEY_CACHED_FOOD_14D),
    now_time: localNowHm(),
  })
  const bytes = encoder.encode(payload)
  const allocLen = Math.max(bytes.length, 1)
  const ptr = ui.alloc(allocLen)
  try {
    if (bytes.length > 0) {
      new Uint8Array(ui.exports.memory.buffer, ptr, bytes.length).set(bytes)
    }
    ui.exports.heem_init_state(ui.handle, ptr, bytes.length)
  } finally {
    if (!ui.dead) ui.free(ptr, allocLen)
  }
  drainCommands(ui, triggerRender)
}

function pollOneCommand(ui) {
  let cap = 4096
  while (true) {
    if (ui.dead) return null
    const curCap = cap
    const ptr = ui.alloc(curCap)
    try {
      const n = ui.exports.heem_poll_cmd(ui.handle, ptr, curCap) >>> 0
      if (n === 0) return null
      if (n <= curCap) {
        const bytes = new Uint8Array(ui.exports.memory.buffer, ptr, n).slice()
        return decoder.decode(bytes)
      }
      cap = n
    } finally {
      if (!ui.dead) ui.free(ptr, curCap)
    }
  }
}

function deliverHttp(ui, reqId, ok, status, bytes) {
  if (ui.dead) return
  const allocLen = Math.max(bytes.length, 1)
  const ptr = ui.alloc(allocLen)
  try {
    if (bytes.length > 0) {
      new Uint8Array(ui.exports.memory.buffer, ptr, bytes.length).set(bytes)
    }
    ui.exports.heem_deliver_http(
      ui.handle,
      BigInt(reqId),
      ok ? 1 : 0,
      status >>> 0,
      ptr,
      bytes.length,
    )
  } finally {
    if (!ui.dead) ui.free(ptr, allocLen)
  }
}

async function runHttpReq(ui, cmd, triggerRender) {
  const method = (cmd.method || 'GET').toUpperCase()
  const url = resolveTarget(cmd.target)
  const opts = { method }
  if (method !== 'GET' && method !== 'HEAD') {
    opts.headers = { 'Content-Type': 'application/json' }
    if (typeof cmd.body === 'string' && cmd.body.length > 0) {
      opts.body = cmd.body
    }
  }
  try {
    const res = await fetch(url, opts)
    const text = await res.text()
    const bytes = encoder.encode(text)
    deliverHttp(ui, cmd.req_id, true, res.status, bytes)
  } catch {
    deliverHttp(ui, cmd.req_id, false, 0, new Uint8Array(0))
  }
  if (!ui.dead) {
    triggerRender()
    drainCommands(ui, triggerRender)
  }
}

function drainCommands(ui, triggerRender) {
  if (!ui || ui.dead) return
  if (draining) {
    drainAgain = true
    return
  }
  draining = true
  try {
    while (!ui.dead) {
      const raw = pollOneCommand(ui)
      if (raw === null) break
      let cmd
      try {
        cmd = JSON.parse(raw)
      } catch {
        continue
      }
      if ((cmd.kind === 'http_req' || cmd.kind === 'http_get') && typeof cmd.target === 'string') {
        void runHttpReq(ui, cmd, triggerRender)
      } else if (cmd.kind === 'save_storage' && typeof cmd.target === 'string') {
        writeStorage(cmd.target, typeof cmd.body === 'string' ? cmd.body : '')
      } else if (cmd.kind === 'open_url' && typeof cmd.target === 'string') {
        window.open(resolveTarget(cmd.target), '_blank', 'noopener')
      }
    }
  } finally {
    draining = false
    if (drainAgain && !ui.dead) {
      drainAgain = false
      drainCommands(ui, triggerRender)
    }
  }
}

function showError(err) {
  const errEl = document.getElementById('error')
  if (errEl) {
    errEl.hidden = false
    errEl.textContent = err?.message ?? String(err)
  }
}

start({
  wasmUrl: '/wasm/heem.wasm',
  onReady: (ui, triggerRender) => {
    initState(ui, triggerRender)
    window.addEventListener('online', () => {
      if (!ui.dead && typeof ui.exports.heem_online === 'function') {
        ui.exports.heem_online(ui.handle)
        triggerRender()
        drainCommands(ui, triggerRender)
      }
    })
  },
  onFrame: drainCommands,
}).catch(showError)
