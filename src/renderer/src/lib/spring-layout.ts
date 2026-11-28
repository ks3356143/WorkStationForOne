import type { Transition } from 'motion/react'

export interface SpringConfig {
  stiffness?: number
  damping?: number
}

export function springLayoutTransition(disabled: boolean, spring?: SpringConfig): Transition {
  if (disabled) return { duration: 0 }
  return {
    type: 'spring',
    stiffness: spring?.stiffness ?? 280,
    damping: spring?.damping ?? 30
  }
}
