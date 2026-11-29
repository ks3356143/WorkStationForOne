import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

export async function readDevToolsActivePort(
  profileDir,
  { timeoutMs = 30000, intervalMs = 50 } = {}
) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const text = await readFile(join(profileDir, 'DevToolsActivePort'), 'utf8')
      const port = Number(text.split(/\r?\n/, 1)[0])
      if (Number.isInteger(port) && port > 0 && port < 65536) return port
    } catch {
      // Electron 尚未写完端点文件，继续等待。
    }
    await sleep(Math.min(intervalMs, Math.max(1, timeoutMs - (Date.now() - started))))
  }
  throw new Error(`timeout: DevToolsActivePort (${timeoutMs}ms)`)
}

export async function listPageTargets(port, fetchImpl = fetch, { timeoutMs = 5000 } = {}) {
  if (!Number.isInteger(port) || port <= 0 || port >= 65536) {
    throw new TypeError('DevTools port invalid')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  let response
  try {
    response = await fetchImpl(`http://127.0.0.1:${port}/json/list`, {
      signal: controller.signal
    })
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) throw new Error(`DevTools /json/list -> ${response.status}`)
  const targets = await response.json()
  if (!Array.isArray(targets)) throw new Error('DevTools /json/list did not return an array')
  return targets.filter((target) => {
    if (target?.type !== 'page' || typeof target.webSocketDebuggerUrl !== 'string') return false
    try {
      const protocol = new URL(target.webSocketDebuggerUrl).protocol
      return protocol === 'ws:' || protocol === 'wss:'
    } catch {
      return false
    }
  })
}
