import { spawn, execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { listPageTargets, readDevToolsActivePort } from './lib/devtools.mjs'
import { withoutElectronRunAsNode } from './lib/electron.mjs'

const execFileAsync = promisify(execFile)
const CDP_CALL_TIMEOUT_MS = 10000
const CLEANUP_TIMEOUT_MS = 5000
const defaultExe = fileURLToPath(
  new URL('../dist/WorkStationForOne/WorkStationForOne.exe', import.meta.url)
)

export async function withTimeout(operation, timeoutMs, label) {
  let timer = null
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout: ${label} (${timeoutMs}ms)`)), timeoutMs)
  })
  try {
    return await Promise.race([Promise.resolve().then(operation), timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function waitFor(fn, timeoutMs, label) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const remaining = timeoutMs - (Date.now() - started)
      const value = await withTimeout(fn, Math.max(1, Math.min(1000, remaining)), label)
      if (value) return value
    } catch {
      // 启动期间端点尚未就绪。
    }
    await sleep(100)
  }
  throw new Error(`portable smoke timeout: ${label}`)
}

async function killTree(pid) {
  if (process.platform !== 'win32') {
    try {
      process.kill(pid, 'SIGKILL')
      return true
    } catch {
      return false
    }
  }
  try {
    await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      timeout: CLEANUP_TIMEOUT_MS,
      windowsHide: true
    })
    return true
  } catch {
    return false
  }
}

function connect(url, errors) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url)
    const pending = new Map()
    let sequence = 0
    const api = {
      call(method, params = {}) {
        const id = ++sequence
        return withTimeout(
          () =>
            new Promise((res, rej) => {
              pending.set(id, { res, rej })
              socket.send(JSON.stringify({ id, method, params }))
            }),
          CDP_CALL_TIMEOUT_MS,
          `CDP ${method}`
        )
      },
      close() {
        socket.close()
      }
    }
    socket.onopen = () => resolve(api)
    socket.onerror = () => reject(new Error('portable renderer websocket error'))
    socket.onclose = () => {
      for (const request of pending.values())
        request.rej(new Error('portable renderer disconnected'))
      pending.clear()
    }
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data)
      if (message.id) {
        const request = pending.get(message.id)
        if (!request) return
        pending.delete(message.id)
        if (message.error) request.rej(new Error(message.error.message))
        else request.res(message.result ?? {})
        return
      }
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params?.exceptionDetails
        errors.push(details?.exception?.description || details?.text || 'unknown exception')
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        errors.push(
          (message.params.args || []).map((arg) => arg.value ?? arg.description ?? '').join(' ')
        )
      }
      if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        errors.push(message.params.entry.text)
      }
    }
  })
}

export async function smokePortablePackage({
  exe = defaultExe,
  cwd = process.cwd(),
  env = process.env,
  timeoutMs = 45000
} = {}) {
  if (!existsSync(exe)) throw new Error(`portable executable not found: ${exe}`)
  const root = mkdtempSync(join(tmpdir(), 'ws-portable-'))
  const dataDir = join(root, 'data')
  const userDir = join(root, 'user')
  const errors = []
  let port = null
  let child = null
  let page = null
  let result = null
  let failure = null
  try {
    mkdirSync(dataDir, { recursive: true })
    mkdirSync(userDir, { recursive: true })
    child = spawn(
      exe,
      [
        `--user-data-dir=${userDir}`,
        '--remote-debugging-port=0',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding'
      ],
      {
        cwd,
        env: {
          ...withoutElectronRunAsNode(env),
          WS_DATA_DIR: dataDir,
          WS_DISABLE_CAPTURE_SHORTCUT: '1'
        },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      }
    )
    let output = ''
    let spawnError = null
    child.stdout.on('data', (chunk) => {
      output += chunk.toString()
    })
    child.stderr.on('data', (chunk) => {
      output += chunk.toString()
    })
    child.on('error', (error) => {
      spawnError = error
    })
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (spawnError) throw spawnError
      if (child.exitCode !== null) {
        throw new Error(`portable app exited: ${child.exitCode}\n${output}`)
      }
      try {
        const activePort = await withTimeout(
          () =>
            readDevToolsActivePort(userDir, {
              timeoutMs: 500,
              intervalMs: 50
            }),
          1000,
          'DevToolsActivePort read'
        )
        const pages = await withTimeout(
          () => listPageTargets(activePort),
          2000,
          'DevTools page targets'
        )
        if (pages[0]) {
          port = activePort
          break
        }
      } catch {
        // 启动期间端点尚未就绪。
      }
      await sleep(100)
    }
    if (port === null) throw new Error('portable smoke timeout: DevToolsActivePort')
    const targets = await waitFor(
      async () => {
        const pages = await listPageTargets(port)
        return pages[0]
      },
      timeoutMs,
      'page target'
    )
    page = await withTimeout(
      () => connect(targets.webSocketDebuggerUrl, errors),
      CDP_CALL_TIMEOUT_MS,
      'renderer websocket connect'
    )
    await Promise.all([
      page.call('Runtime.enable'),
      page.call('Log.enable'),
      page.call('Page.enable')
    ])
    await page.call('Page.reload', { ignoreCache: true })
    const state = await waitFor(
      async () => {
        const response = await page.call('Runtime.evaluate', {
          expression: `(() => {
          const root = document.querySelector('.w1.is-booted')
          if (!root || document.readyState !== 'complete') return null
          return {
            title: document.title,
            booted: true,
            readyState: document.readyState,
            require: typeof window.require,
            process: typeof window.process
          }
        })()`,
          returnByValue: true
        })
        return response.result?.value
      },
      timeoutMs,
      'shell booted'
    )
    if (!state.title) errors.push('portable renderer title is empty')
    if (state.require !== 'undefined' || state.process !== 'undefined') {
      errors.push('portable renderer exposes Node globals')
    }
    result = { ...state, errors }
  } catch (error) {
    failure = error
  } finally {
    const hasExited = () => child && (child.exitCode !== null || child.signalCode !== null)
    let exitResult = hasExited() ? { code: child.exitCode, signal: child.signalCode } : null
    if (child && !exitResult) {
      const exited = new Promise((resolve) => {
        child.once('exit', (code, signal) => resolve({ code, signal }))
      })
      try {
        await withTimeout(
          () => page?.call('Runtime.evaluate', { expression: 'window.close()' }),
          CLEANUP_TIMEOUT_MS,
          'renderer close'
        )
      } catch {
        // 窗口已关闭或 CDP 无响应时直接结束残留进程。
      }
      exitResult = await Promise.race([exited, sleep(CLEANUP_TIMEOUT_MS).then(() => null)])
      if (!exitResult && !hasExited()) {
        await killTree(child.pid)
        exitResult = await Promise.race([exited, sleep(CLEANUP_TIMEOUT_MS).then(() => null)])
      }
      if (!exitResult && hasExited()) {
        exitResult = { code: child.exitCode, signal: child.signalCode }
      }
      if (!exitResult) failure ??= new Error('portable app process tree did not terminate')
      if (exitResult && (exitResult.code !== 0 || exitResult.signal)) {
        failure ??= new Error(`portable app exited abnormally: ${JSON.stringify(exitResult)}`)
      }
    } else if (child && (child.exitCode !== 0 || child.signalCode)) {
      failure ??= new Error(`portable app exited abnormally: ${child.exitCode}/${child.signalCode}`)
    }
    try {
      page?.close()
    } catch {}
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
  if (failure) throw failure
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  smokePortablePackage()
    .then((result) => {
      console.log(`PORTABLE_SMOKE ${JSON.stringify(result)}`)
      if (result.errors.length) {
        console.error(result.errors.join('\n'))
        process.exitCode = 1
      }
    })
    .catch((error) => {
      console.error(error)
      process.exitCode = 1
    })
}
