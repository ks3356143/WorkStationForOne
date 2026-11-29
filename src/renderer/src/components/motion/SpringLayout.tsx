import type { HTMLMotionProps } from 'motion/react'
import { m, useReducedMotion } from 'motion/react'
import { motionDisabled } from '../../lib/motion'
import { springLayoutTransition, type SpringConfig } from '../../lib/spring-layout'

export interface SpringLayoutProps extends Omit<HTMLMotionProps<'div'>, 'layout' | 'transition'> {
  layoutId?: string
  spring?: SpringConfig
  transition?: HTMLMotionProps<'div'>['transition']
}

export function SpringLayout({
  layoutId,
  spring,
  transition,
  children,
  ...props
}: SpringLayoutProps) {
  const reducedMotion = useReducedMotion()
  const disabled = reducedMotion === true || motionDisabled()
  return (
    <m.div
      {...props}
      layout={!disabled}
      layoutId={disabled ? undefined : layoutId}
      transition={{
        ...transition,
        layout: springLayoutTransition(disabled, spring)
      }}
    >
      {children}
    </m.div>
  )
}
