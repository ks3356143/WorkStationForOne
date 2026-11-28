import { forwardRef, useEffect, useId, useRef, type ReactNode } from 'react'
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'motion/react'
import { nextTabIndex } from '../../lib/animated-tabs'
import {
  DURATION,
  EASE_OUT,
  directionContentVariants,
  directionFromIndex,
  motionDisabled,
  type MotionDirection
} from '../../lib/motion'
import { RollingNumber } from '../RollingNumber'

export interface AnimatedTabItem {
  id: string
  label: string
  count?: number
  disabled?: boolean
}

export interface AnimatedTabsProps {
  items: AnimatedTabItem[]
  value: string
  onChange: (id: string) => void
  layoutId: string
  className?: string
  listClassName?: string
  tablistExtra?: ReactNode
  children?: ReactNode
}

interface AnimatedTabPanelProps {
  value: string
  direction: MotionDirection
  disabled: boolean
  children: ReactNode
}

const AnimatedTabPanel = forwardRef<HTMLDivElement, AnimatedTabPanelProps>(
  function AnimatedTabPanel({ value, direction, disabled, children }, ref) {
    const isPresent = useIsPresent()
    return (
      <m.div
        ref={ref}
        data-tab-content={value}
        data-active={isPresent ? 'true' : 'false'}
        aria-hidden={!isPresent}
        inert={!isPresent}
        style={{ pointerEvents: isPresent ? 'auto' : 'none' }}
        variants={directionContentVariants(direction, 18)}
        initial={disabled ? false : 'initial'}
        animate="animate"
        exit={disabled ? undefined : 'exit'}
        transition={{ duration: DURATION.ui, ease: EASE_OUT }}
      >
        {children}
      </m.div>
    )
  }
)

export function AnimatedTabs({
  items,
  value,
  onChange,
  layoutId,
  className,
  listClassName,
  tablistExtra,
  children
}: AnimatedTabsProps) {
  const baseId = useId()
  const reducedMotion = useReducedMotion()
  const disabledMotion = reducedMotion === true || motionDisabled()
  const currentIndex = Math.max(
    0,
    items.findIndex((item) => item.id === value)
  )
  const previousIndex = useRef(currentIndex)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const direction = directionFromIndex(previousIndex.current, currentIndex)

  useEffect(() => {
    previousIndex.current = currentIndex
  }, [currentIndex])

  const select = (index: number) => {
    const item = items[index]
    if (!item || item.disabled || item.id === value) return
    onChange(item.id)
  }

  return (
    <div className={className}>
      <div
        className={`w1-animatedtabslist${listClassName ? ` ${listClassName}` : ''}`}
        role="tablist"
        aria-orientation="horizontal"
      >
        {items.map((item, index) => {
          const selected = item.id === value
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[index] = node
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-controls={`${baseId}-panel`}
              aria-selected={selected}
              disabled={item.disabled}
              tabIndex={selected ? 0 : -1}
              className={`w1-animatedtab${selected ? ' on' : ''}`}
              onClick={() => select(index)}
              onKeyDown={(event) => {
                const next = nextTabIndex(
                  index,
                  items.length,
                  event.key,
                  items.map((entry) => entry.disabled === true)
                )
                if (next === index) return
                event.preventDefault()
                select(next)
                tabRefs.current[next]?.focus()
              }}
            >
              {selected ? (
                <m.span
                  className="w1-animatedtabindicator"
                  layoutId={disabledMotion ? undefined : layoutId}
                  transition={
                    disabledMotion
                      ? { duration: 0 }
                      : { layout: { type: 'spring', stiffness: 460, damping: 38 } }
                  }
                />
              ) : null}
              <span>{item.label}</span>
              {item.count === undefined ? null : (
                <b className="w1-animatedtabcount">
                  <RollingNumber value={item.count} />
                </b>
              )}
            </button>
          )
        })}
        {tablistExtra}
      </div>
      {children ? (
        <div
          className="w1-animatedtabpanel"
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${value}`}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <AnimatedTabPanel
              key={value}
              value={value}
              direction={direction}
              disabled={disabledMotion}
            >
              {children}
            </AnimatedTabPanel>
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  )
}
