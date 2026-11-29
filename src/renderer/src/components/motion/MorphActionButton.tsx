import type { ReactNode } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'

export interface MorphActionState {
  label: string
  icon?: ReactNode
  disabled?: boolean
  tone?: 'default' | 'danger'
}

export interface MorphActionButtonProps {
  state: string
  states: Record<string, MorphActionState>
  onAction: (state: string) => void
  layoutId: string
  className?: string
  disabled?: boolean
  onBlur?: () => void
  title?: string
}

export function MorphActionButton({
  state,
  states,
  onAction,
  layoutId,
  className,
  disabled = false,
  onBlur,
  title
}: MorphActionButtonProps) {
  const reducedMotion = useReducedMotion()
  const disabledMotion = reducedMotion === true || motionDisabled()
  const current = states[state] ?? { label: state }

  return (
    <m.button
      type="button"
      className={className}
      layout={!disabledMotion}
      layoutId={disabledMotion ? undefined : layoutId}
      transition={
        disabledMotion
          ? { duration: 0 }
          : { layout: { type: 'spring', stiffness: 420, damping: 34 } }
      }
      disabled={disabled || current.disabled}
      data-tone={current.tone ?? 'default'}
      data-morph-root="true"
      data-morph-state={state}
      aria-label={current.label}
      title={title}
      onBlur={onBlur}
      onClick={() => {
        if (!disabled && !current.disabled) onAction(state)
      }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={state}
          className="w1-morphaction-content"
          initial={disabledMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={disabledMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: DURATION.fast, ease: EASE_OUT }}
        >
          {current.icon}
          <span>{current.label}</span>
        </m.span>
      </AnimatePresence>
    </m.button>
  )
}
