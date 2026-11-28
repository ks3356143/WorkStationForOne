export type DeadlinePhase = 'normal' | 'warning' | 'expired'

export interface DeadlineState {
  remainingMs: number
  progress: number
  phase: DeadlinePhase
}

export function deadlineState(
  now: number,
  expiresAt: number,
  totalMs = 60000,
  warningMs = 10000
): DeadlineState {
  const duration = Number.isFinite(totalMs) ? Math.max(1, totalMs) : 60000
  const warning = Number.isFinite(warningMs) ? Math.max(0, warningMs) : 10000
  const remainingMs = Number.isFinite(expiresAt) ? Math.max(0, expiresAt - now) : 0
  return {
    remainingMs,
    progress: Math.min(1, remainingMs / duration),
    phase: remainingMs <= 0 ? 'expired' : remainingMs <= warning ? 'warning' : 'normal'
  }
}

export function formatDeadlineRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return '已超时'
  const seconds = Math.ceil(remainingMs / 1000)
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}
