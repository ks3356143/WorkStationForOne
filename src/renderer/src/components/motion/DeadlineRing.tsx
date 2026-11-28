import { useEffect, useState } from 'react'
import { m, useReducedMotion } from 'motion/react'
import { deadlineState, formatDeadlineRemaining } from '../../lib/deadline-ring'
import { motionDisabled } from '../../lib/motion'

export interface DeadlineRingProps {
  expiresAt: number
  totalMs?: number
  warningMs?: number
  size?: number
  strokeWidth?: number
}

export function DeadlineRing({
  expiresAt,
  totalMs = 60000,
  warningMs = 10000,
  size = 18,
  strokeWidth = 2
}: DeadlineRingProps) {
  const reducedMotion = useReducedMotion()
  const disabled = reducedMotion === true || motionDisabled()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const current = Date.now()
    setNow(current)
    if (disabled) {
      if (current >= expiresAt) return
      const timer = window.setTimeout(() => setNow(expiresAt), expiresAt - current)
      return () => window.clearTimeout(timer)
    }
    const timer = window.setInterval(() => {
      const next = Date.now()
      setNow(next)
      if (next >= expiresAt) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [disabled, expiresAt])

  const state = deadlineState(now, expiresAt, totalMs, warningMs)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const label =
    state.phase === 'expired' ? '已超时' : `剩余 ${formatDeadlineRemaining(state.remainingMs)}`

  return (
    <span
      className={`w1-deadlinering ${state.phase}`}
      role="img"
      aria-label={label}
      data-phase={state.phase}
      data-expires-at={expiresAt}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="w1-deadlinetrack"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <m.circle
          className="w1-deadlineprogress"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: circumference * (1 - state.progress) }}
          transition={disabled ? { duration: 0 } : { duration: 0.25, ease: 'linear' }}
        />
      </svg>
      <span className="w1-deadlinetext">{formatDeadlineRemaining(state.remainingMs)}</span>
    </span>
  )
}
