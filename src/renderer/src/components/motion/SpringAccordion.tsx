import { useId, type ReactNode } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'

export interface SpringAccordionProps {
  open: boolean
  id?: string
  children: ReactNode
  className?: string
  disabled?: boolean
  onOpenChange?: (open: boolean) => void
}

export function SpringAccordion({ open, id, children, className, disabled }: SpringAccordionProps) {
  const generatedId = useId()
  const regionId = id ?? `spring-accordion-${generatedId}`
  const reducedMotion = useReducedMotion()
  const disabledMotion = disabled === true || reducedMotion === true || motionDisabled()

  return (
    <m.div
      className={className}
      layout={!disabledMotion}
      transition={
        disabledMotion
          ? { duration: 0 }
          : { layout: { type: 'spring', stiffness: 360, damping: 34 } }
      }
    >
      <AnimatePresence initial={false}>
        {open ? (
          <m.div
            id={regionId}
            role="region"
            initial={disabledMotion ? false : { opacity: 0, scaleY: 0.96 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={disabledMotion ? undefined : { opacity: 0, scaleY: 0.98 }}
            transition={
              disabledMotion
                ? { duration: 0 }
                : {
                    opacity: { duration: DURATION.fast },
                    scaleY: { duration: DURATION.ui, ease: EASE_OUT }
                  }
            }
            style={{ transformOrigin: 'top' }}
          >
            {children}
          </m.div>
        ) : null}
      </AnimatePresence>
    </m.div>
  )
}
