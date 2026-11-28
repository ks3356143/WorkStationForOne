import { SpotlightLayer } from './effects/SpotlightLayer'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { dateKey } from '../../../shared/date-key'
import { getTodayIndex, getWeekdayCn } from '../lib/date'
import { currentStreak, habitsDoneToday, isCheckedOn, weekFlags, weekKeys } from '../lib/habits'
import { useNow } from '../lib/useNow'
import { useWorkstation } from '../store/useWorkstation'
import { useListAnimate } from '../lib/use-list-animate'
import type { Habit } from '../types'
import { CheckIcon } from './Glyphs'
import { HabitManageSheet } from './HabitManageSheet'
import { HabitStatsSheet } from './HabitStatsSheet'
import { RollingNumber } from './RollingNumber'

const DAY_LABELS = ['一', '二', '三', '四', '五', '六', '日']

export function HabitCard() {
  const habits = useWorkstation((state) => state.habits)
  const habitsAnim = useListAnimate<HTMLDivElement>()
  const toggleHabitDay = useWorkstation((state) => state.toggleHabitDay)
  const addHabit = useWorkstation((state) => state.addHabit)
  const renameHabit = useWorkstation((state) => state.renameHabit)
  const removeHabit = useWorkstation((state) => state.removeHabit)
  const [manageOpen, setManageOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const statsButtonRef = useRef<HTMLButtonElement>(null)
  const now = useNow(60_000)
  const today = getTodayIndex(now)
  const todayKey = dateKey(now)
  const week = weekKeys(todayKey)
  const doneCount = habitsDoneToday(habits, todayKey)
  const flagsOf = (habit: Habit) => weekFlags(habit, todayKey)
  const [pivotingHabit, setPivotingHabit] = useState<string | null>(null)
  const habitPivotTimer = useRef<number | null>(null)

  useEffect(
    () => () => {
      if (habitPivotTimer.current) window.clearTimeout(habitPivotTimer.current)
    },
    []
  )

  const toggleDay = (habit: Habit, day: string) => {
    if (!isCheckedOn(habit, day)) {
      setPivotingHabit(`${habit.id}:${day}`)
      if (habitPivotTimer.current) window.clearTimeout(habitPivotTimer.current)
      habitPivotTimer.current = window.setTimeout(() => setPivotingHabit(null), 440)
    }
    toggleHabitDay(habit.id, day)
  }

  return (
    <>
      <section className="w1-card" data-spotlight>
        <SpotlightLayer shift />
        <div className="w1-ct">
          <b>
            <em>//</em>习惯打卡
          </b>
          <div className="w1-ctmeta">
            <span>
              <RollingNumber value={doneCount} /> / <RollingNumber value={habits.length} /> ·{' '}
              {getWeekdayCn(now)}
            </span>
            <button
              ref={statsButtonRef}
              className="w1-hmanage w1-inset-press"
              type="button"
              aria-label="习惯统计"
              onClick={() => setStatsOpen(true)}
            >
              统计
            </button>
            <button
              className="w1-hmanage w1-inset-press"
              type="button"
              aria-label="管理习惯"
              onClick={() => setManageOpen(true)}
            >
              管理
            </button>
          </div>
        </div>

        <div className="w1-habits" ref={habitsAnim}>
          <div className="w1-hrow">
            <span />
            {DAY_LABELS.map((label, index) => (
              <span key={label} className={`w1-hday${index === today ? ' today' : ''}`}>
                {label}
              </span>
            ))}
          </div>
          {habits.map((habit) => (
            <div className="w1-hrow" key={habit.id}>
              <span className={`w1-hname${isCheckedOn(habit, todayKey) ? ' done' : ''}`}>
                <span className="w1-hnametext">{habit.name}</span>
                {currentStreak(habit, todayKey) > 0 ? (
                  <em
                    className={`w1-hstreak${currentStreak(habit, todayKey) >= 3 ? ' hot' : ''}`}
                    title={`连续 ${currentStreak(habit, todayKey)} 天`}
                  >
                    <RollingNumber value={currentStreak(habit, todayKey)} />
                  </em>
                ) : null}
              </span>
              {flagsOf(habit).map((done, index) => {
                const label = DAY_LABELS[index]
                const day = week[index]
                const future = index > today
                return (
                  <button
                    key={label}
                    type="button"
                    className={[
                      'w1-hdot',
                      done ? 'on' : index < today ? 'miss' : '',
                      index === today ? 'today' : '',
                      done && pivotingHabit === `${habit.id}:${day}` ? 'pivot' : ''
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    disabled={future}
                    aria-label={`${habit.name} · ${day}${done ? ' · 已完成' : ' · 未完成'}`}
                    aria-pressed={done}
                    title={future ? '未来日期' : done ? '取消打卡' : '打卡 / 补打卡'}
                    onClick={() => toggleDay(habit, day)}
                  >
                    {done ? <CheckIcon width={10} height={10} /> : null}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </section>

      <AnimatePresence>
        {manageOpen ? (
          <HabitManageSheet
            habits={habits}
            onClose={() => setManageOpen(false)}
            onAdd={addHabit}
            onRename={renameHabit}
            onRemove={removeHabit}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence onExitComplete={() => statsButtonRef.current?.focus()}>
        {statsOpen ? <HabitStatsSheet habits={habits} onClose={() => setStatsOpen(false)} /> : null}
      </AnimatePresence>
    </>
  )
}
