import { spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'

/**
 * Windows 上用 taskkill /T 杀掉整棵进程树，避免 git / CLI 的孙进程继续存活并占着句柄。
 * 进程已经退出时直接跳过：PID 可能被系统复用，再 taskkill 会误杀无关进程。
 */
export function killProcessTree(child: ChildProcess): void {
  if (!child.pid) {
    try {
      child.kill()
    } catch {
      // 已退出
    }
    return
  }
  if (child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32') {
    try {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
        timeout: 5000
      })
      return
    } catch {
      // 回退到普通 kill
    }
  }
  try {
    child.kill()
  } catch {
    // 进程可能已退出
  }
}
