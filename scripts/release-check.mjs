import { execFile, spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export const RELEASE_STAGES = [
  { name: 'typecheck', args: ['run', 'typecheck'] },
  { name: 'check', args: ['run', 'check'] },
  { name: 'test', args: ['run', 'test'] },
  { name: 'smoke', args: ['run', 'smoke'] },
  { name: 'verify', args: ['run', 'verify'] },
  { name: 'perf', args: ['run', 'perf'] },
  { name: 'package', args: ['run', 'package', '--', '--skip-portable-smoke'] },
  { name: 'package:smoke', args: ['run', 'package:smoke'] }
]

const DEFAULT_STAGE_TIMEOUT_MS = 15 * 60_000

export async function killProcessTree(pid, stageName = 'stage') {
  if (process.platform === 'win32') {
    await execFileAsync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      timeout: 10_000,
      windowsHide: true
    })
    return
  }
  try {
    process.kill(-pid, 'SIGKILL')
  } catch (error) {
    if (error?.code !== 'ESRCH')
      throw new Error(`${stageName}: failed to kill process tree`, { cause: error })
  }
}

export function runReleaseStage(
  stage,
  {
    timeoutMs = Number(process.env.WS_RELEASE_STAGE_TIMEOUT_MS) || DEFAULT_STAGE_TIMEOUT_MS,
    platform = process.platform,
    spawnImpl = spawn,
    killTree = killProcessTree
  } = {}
) {
  return new Promise((resolve) => {
    let settled = false
    const child = spawnImpl('npm', stage.args, {
      stdio: 'inherit',
      shell: platform === 'win32',
      detached: platform !== 'win32'
    })
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(result)
    }
    const timer = setTimeout(async () => {
      try {
        await killTree(child.pid, stage.name)
      } catch (error) {
        finish({
          status: 1,
          error: new Error(`${stage.name}: failed to kill timed out tree: ${error.message}`)
        })
        return
      }
      finish({
        status: 1,
        error: new Error(`${stage.name} timed out after ${timeoutMs}ms`)
      })
    }, timeoutMs)
    child.once('error', (error) => finish({ status: 1, error }))
    child.once('exit', (code, signal) => {
      finish({ status: code ?? 1, signal })
    })
  })
}

const defaultRunner = (_command, args, options) => runReleaseStage({ name: args[1], args }, options)

export async function runReleaseStages(runner = defaultRunner, options = {}) {
  for (const stage of RELEASE_STAGES) {
    console.log(`\n[release:check] ${stage.name}`)
    let result
    try {
      result = await runner('npm', stage.args, options)
    } catch (error) {
      console.error(`[release:check] ${stage.name} failed: ${error.message}`)
      return 1
    }
    if (result.error) {
      console.error(`[release:check] ${stage.name} failed: ${result.error.message}`)
      return result.status ?? 1
    }
    if (result.status !== 0) return result.status ?? 1
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runReleaseStages()
}
