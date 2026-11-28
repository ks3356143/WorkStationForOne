import { AnimatePresence, m } from 'motion/react'
import { formatCountdown } from '../../lib/focus-time'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'
import {
  statusIslandContentKey,
  type StatusIslandKind,
  type StatusIslandState
} from '../../lib/status-island'
import { RollingNumber } from '../RollingNumber'

interface StatusIslandProps {
  state: StatusIslandState
  onActivate: (state: StatusIslandState) => void
  motionOff?: boolean
}

function StatusIcon({ kind }: { kind: StatusIslandKind }) {
  return (
    <svg
      className="w1-statusislandicon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      {kind === 'approval' ? (
        <>
          <path d="M8 1.7 13 3.5v4.1c0 3-2.1 5.3-5 6.7-2.9-1.4-5-3.7-5-6.7V3.5L8 1.7Z" />
          <path d="M8 5v3.6M8 11.1v.2" />
        </>
      ) : null}
      {kind === 'agent' ? (
        <>
          <rect x="1.7" y="2.7" width="12.6" height="10.6" />
          <path d="m5 6 2.4 2L5 10M9.2 10H11" />
        </>
      ) : null}
      {kind === 'focus' ? (
        <>
          <circle cx="8" cy="8" r="5.6" />
          <circle cx="8" cy="8" r="2.2" />
          <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15" />
        </>
      ) : null}
      {kind === 'idle' ? <path d="M8 2.3 13.7 8 8 13.7 2.3 8 8 2.3Z" /> : null}
    </svg>
  )
}

function activationLabel(state: StatusIslandState): string {
  if (state.kind === 'approval') return `${state.label} ${state.count} 项，点击打开待审批会话`
  if (state.kind === 'agent') return `${state.label}，点击打开运行会话`
  if (state.kind === 'focus') return `${state.label}：${state.focusLabel}，点击打开专注`
  return `${state.label}，暂无待处理状态`
}

export function StatusIsland({ state, onActivate, motionOff = false }: StatusIslandProps) {
  const disabledMotion = motionOff || motionDisabled()
  const idle = state.kind === 'idle'
  const contentKey = statusIslandContentKey(state)
  const duration = disabledMotion ? 0 : DURATION.ui

  return (
    <m.button
      className="w1-statusisland"
      type="button"
      data-kind={state.kind}
      disabled={idle}
      aria-label={activationLabel(state)}
      aria-live="polite"
      aria-atomic="true"
      title={activationLabel(state)}
      layout={!disabledMotion}
      layoutDependency={contentKey}
      onClick={() => {
        if (!idle) onActivate(state)
      }}
      transition={{
        duration,
        ease: EASE_OUT,
        layout: { duration, ease: EASE_OUT }
      }}
    >
      <AnimatePresence mode="popLayout" initial={!disabledMotion}>
        <m.span
          className="w1-statusislandcontent"
          key={contentKey}
          layout={!disabledMotion}
          layoutDependency={contentKey}
          initial={disabledMotion ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={disabledMotion ? { opacity: 1 } : { opacity: 0, y: -5 }}
          transition={{ duration, ease: EASE_OUT }}
        >
          <StatusIcon kind={state.kind} />
          <span className="w1-statusislandlabel">{state.label}</span>
          <RollingNumber
            className="w1-statusislandcount"
            value={state.count}
            format={state.kind === 'focus' ? formatCountdown : undefined}
            duration={disabledMotion ? 0 : undefined}
          />
        </m.span>
      </AnimatePresence>
    </m.button>
  )
}
