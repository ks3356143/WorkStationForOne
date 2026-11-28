import type { CSSProperties } from 'react'
import { rollingCharacters } from '../lib/rolling-number'
import { motionDisabled } from '../lib/motion'

const MAX_STAGGER_MS = 40

interface RollingNumberProps {
  value: number
  format?: (value: number) => string
  className?: string
  duration?: number
}

/** 轻量数字滚轮：只过渡 transform，数字位按从右往左的稳定 key 复用。 */
export function RollingNumber({
  value,
  format = String,
  className,
  duration = 0.45
}: RollingNumberProps) {
  const formatted = format(value)
  const characters = rollingCharacters(formatted)
  const digitCount = characters.filter((item) => item.digit !== null).length
  const disabled = motionDisabled()
  const milliseconds = Number.isFinite(duration) ? Math.max(0, duration * 1000) : 450
  let digitIndex = 0

  return (
    <span
      className={className ? `w1-rolling ${className}` : 'w1-rolling'}
      role="img"
      aria-label={formatted}
    >
      {characters.map((item) => {
        if (item.digit === null) {
          return (
            <span className="w1-rolling-static" aria-hidden="true" key={item.key}>
              {item.char}
            </span>
          )
        }
        const place = digitCount - digitIndex - 1
        digitIndex += 1
        const delay = disabled
          ? 0
          : digitCount <= 1
            ? 0
            : (place / (digitCount - 1)) * MAX_STAGGER_MS
        const style = {
          '--rolling-digit': item.digit,
          transitionProperty: 'transform',
          transitionDuration: disabled ? '0ms' : `${milliseconds}ms`,
          transitionDelay: `${delay}ms`
        } as CSSProperties
        return (
          <span className="w1-rolling-window" aria-hidden="true" key={item.key}>
            {item.char}
            <span className="w1-rolling-reel" style={style} />
          </span>
        )
      })}
    </span>
  )
}
