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
      } else if (cmd.kind === 'scan_barcode') {
        openBarcodeScanner(ui, triggerRender)
      } else if (cmd.kind === 'scan_label') {
        openLabelCapture(ui, triggerRender)
      } else if (cmd.kind === 'upload_backup') {
        openBackupUpload(ui, cmd, triggerRender)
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

function deliverScan(ui, obj, triggerRender) {
  if (ui.dead || typeof ui.exports.heem_deliver_scan !== 'function') return
  const bytes = encoder.encode(JSON.stringify(obj))
  const allocLen = Math.max(bytes.length, 1)
  const ptr = ui.alloc(allocLen)
  try {
    if (bytes.length > 0) {
      new Uint8Array(ui.exports.memory.buffer, ptr, bytes.length).set(bytes)
    }
    ui.exports.heem_deliver_scan(ui.handle, ptr, bytes.length)
  } finally {
    if (!ui.dead) ui.free(ptr, allocLen)
  }
  if (!ui.dead) {
    triggerRender()
    drainCommands(ui, triggerRender)
  }
}

function openBackupUpload(ui, cmd, triggerRender) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  let handled = false
  const finish = (ok, status, text) => {
    if (handled) return
    handled = true
    const bytes = text ? encoder.encode(text) : new Uint8Array(0)
    deliverHttp(ui, cmd.req_id, ok, status, bytes)
    if (!ui.dead) {
      triggerRender()
      drainCommands(ui, triggerRender)
    }
  }
  input.addEventListener('cancel', () => finish(true, 204, ''))
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) {
      finish(true, 204, '')
      return
    }
    try {
      const raw = await file.text()
      const res = await fetch(resolveTarget(cmd.target), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: raw,
      })
      const body = await res.text()
      finish(true, res.status, body)
    } catch {
      finish(false, 0, '')
    }
  }
  input.click()
}

function openLabelCapture(ui, triggerRender) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.setAttribute('capture', 'environment')
  input.onchange = () => {
    const file = input.files?.[0]
    if (!file) {
      deliverScan(ui, { kind: 'cancel' }, triggerRender)
      return
    }
    const reader = new FileReader()
    reader.onerror = () => deliverScan(ui, { kind: 'error', message: 'Could not read image file' }, triggerRender)
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => deliverScan(ui, { kind: 'error', message: 'Invalid image format' }, triggerRender)
      img.onload = () => {
        const maxSide = 1024
        let w = img.naturalWidth || img.width
        let h = img.naturalHeight || img.height
        if (w > maxSide || h > maxSide) {
          const s = maxSide / Math.max(w, h)
          w = Math.max(1, Math.round(w * s))
          h = Math.max(1, Math.round(h * s))
        }
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
        const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl
        deliverScan(ui, { kind: 'label', image_base64: b64, mime_type: 'image/jpeg', ocr_text: '' }, triggerRender)
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  }
  input.click()
}

function openBarcodeScanner(ui, triggerRender) {
  const existing = document.getElementById('heem-scan-overlay')
  if (existing) existing.remove()

  let stream = null
  let timer = null
  const cleanup = () => {
    if (timer) clearInterval(timer)
    timer = null
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      stream = null
    }
    overlay.remove()
  }

  const overlay = document.createElement('div')
  overlay.id = 'heem-scan-overlay'
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(11,13,16,0.92);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,sans-serif;color:#eef1f4;'

  const card = document.createElement('div')
  card.style.cssText = 'width:100%;max-width:380px;background:#16191f;border:1px solid #2b303a;border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px;'

  const hdr = document.createElement('div')
  hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;'
  const title = document.createElement('div')
  title.textContent = 'Scan Barcode'
  title.style.cssText = 'font-weight:600;font-size:15px;'
  const closeBtn = document.createElement('button')
  closeBtn.textContent = 'Close'
  closeBtn.style.cssText = 'background:#242933;color:#eef1f4;border:1px solid #353b47;border-radius:8px;padding:6px 12px;cursor:pointer;'
  closeBtn.onclick = () => { cleanup(); deliverScan(ui, { kind: 'cancel' }, triggerRender) }
  hdr.append(title, closeBtn)

  const videoWrap = document.createElement('div')
  videoWrap.style.cssText = 'position:relative;width:100%;aspect-ratio:4/3;background:#0b0d10;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:12px;color:#8e96a3;text-align:center;padding:8px;'
  const video = document.createElement('video')
  video.setAttribute('playsinline', '')
  video.muted = true
  video.style.cssText = 'width:100%;height:100%;object-fit:cover;display:none;'
  const statusEl = document.createElement('div')
  statusEl.textContent = 'Enter a UPC/EAN barcode below, or allow camera access if supported.'
  videoWrap.append(video, statusEl)

  const form = document.createElement('form')
  form.style.cssText = 'display:flex;gap:8px;'
  const inp = document.createElement('input')
  inp.type = 'text'
  inp.inputMode = 'numeric'
  inp.placeholder = 'e.g. 0049000006346'
  inp.style.cssText = 'flex:1;background:#0d1015;color:#eef1f4;border:1px solid #353b47;border-radius:8px;padding:8px 10px;font-size:14px;'
  const goBtn = document.createElement('button')
  goBtn.type = 'submit'
  goBtn.textContent = 'Lookup'
  goBtn.style.cssText = 'background:#e05252;color:#ffffff;border:none;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer;'
  form.append(inp, goBtn)
  form.onsubmit = (e) => {
    e.preventDefault()
    const code = inp.value.replace(/\D+/g, '')
    if (!code) return
    cleanup()
    deliverScan(ui, { kind: 'barcode', barcode: code }, triggerRender)
  }

  card.append(hdr, videoWrap, form)
  overlay.append(card)
  document.body.append(overlay)
  inp.focus()

  if ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then((s) => {
      if (!document.body.contains(overlay)) {
        s.getTracks().forEach((t) => t.stop())
        return
      }
      stream = s
      video.srcObject = s
      video.style.display = 'block'
      statusEl.style.display = 'none'
      video.play().catch(() => {})
      const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
      let busy = false
      timer = setInterval(async () => {
        if (busy || !video.videoWidth) return
        busy = true
        try {
          const hits = await detector.detect(video)
          if (hits && hits.length > 0 && hits[0].rawValue) {
            const val = String(hits[0].rawValue).replace(/\D+/g, '')
            if (val) {
              cleanup()
              deliverScan(ui, { kind: 'barcode', barcode: val }, triggerRender)
            }
          }
        } catch {
        } finally {
          busy = false
        }
      }, 220)
    }).catch(() => {
      statusEl.textContent = 'Camera unavailable — enter the barcode manually below.'
    })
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
