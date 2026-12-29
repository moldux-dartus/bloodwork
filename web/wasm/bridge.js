import { start } from './ui/host.js'

const decoder = new TextDecoder('utf-8', { ignoreBOM: true })
const encoder = new TextEncoder()

let draining = false
let drainAgain = false

function pollOneCommand(ui) {
  let cap = 4096
  while (true) {
    if (ui.dead) return null
    const curCap = cap
    const ptr = ui.alloc(curCap)
    try {
      const n = ui.exports.bloodwork_poll_cmd(ui.handle, ptr, curCap) >>> 0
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
    ui.exports.bloodwork_deliver_http(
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

async function runHttpGet(ui, cmd, triggerRender) {
  try {
    const res = await fetch(cmd.target)
    const text = await res.text()
    const bytes = encoder.encode(text)
    deliverHttp(ui, cmd.req_id, true, res.status, bytes)
  } catch {
    deliverHttp(ui, cmd.req_id, false, 0, new Uint8Array(0))
  }
  if (!ui.dead) triggerRender()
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
      if (cmd.kind === 'http_get' && typeof cmd.target === 'string') {
        void runHttpGet(ui, cmd, triggerRender)
      } else if (cmd.kind === 'open_url' && typeof cmd.target === 'string') {
        window.open(cmd.target, '_blank', 'noopener')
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
  wasmUrl: '/wasm/bloodwork.wasm',
  onReady: drainCommands,
  onFrame: drainCommands,
}).catch(showError)
