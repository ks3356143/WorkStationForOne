import { RollingNumber } from './RollingNumber'

interface RollingStatBarProps {
  label: string
  value: number
  max: number
  format?: (value: number) => string
  className?: string
}

/** 统计摘要条：数字滚轮与 scaleX 条带共用同一数值，只动画 transform。 */
export function RollingStatBar({
  label,
  value,
  max,
  format = String,
  className
}: RollingStatBarProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0

  return (
    <div className={className ? `w1-rollstat ${className}` : 'w1-rollstat'}>
      <div className="w1-rollstathead">
        <span>{label}</span>
        <b>
          <RollingNumber value={value} format={format} />
        </b>
      </div>
      <div className="w1-rollstattrack" aria-hidden="true">
        <i style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  )
}
