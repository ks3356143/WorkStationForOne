import { useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { dateKey } from '../../../shared/date-key'
import { TASK_DRAG_TYPE, timeFromRatio } from '../lib/dnd'
import { withViewTransition } from '../lib/view-transition'
import { formatDateLine, formatHM, getTimeMarkerPercent, toMinutes } from '../lib/date'
import { summarizeFleet } from '../lib/fleet'
import { blockMinutes, findNextBlock, findNextTask } from '../lib/schedule'
import { useCountUp } from '../lib/count-up'
import { tasksForTodayCard } from '../lib/todo'
import { useNow } from '../lib/useNow'
import { useWorkstation } from '../store/useWorkstation'
import { DailyReviewSheet } from './DailyReviewSheet'
import { BreathingGuide } from './BreathingGuide'
import { FocusCard } from './FocusCard'
import { HabitCard } from './HabitCard'
import { HeatmapCard } from './HeatmapCard'
import { MoodCard } from './MoodCard'
import { NoteCard } from './NoteCard'
import { CheckIcon, PlayIcon, PlusIcon, TodayIcon } from './Glyphs'
import { ReviewCard } from './ReviewCard'
import { TaskCard } from './TaskCard'
import { TimeProgress } from './TimeProgress'
import { WeeklyReviewSheet } from './WeeklyReviewSheet'

const TIMELINE = [
  { time: '09:00', label: '站会', left: 7.1, width: 6.5 },
  { time: '10:30', label: '深度工作', left: 17.9, width: 11.5 },
  { time: '14:30', label: '线代', left: 46.4, width: 8.6 },
  { time: '19:00', label: '跑步', left: 78.6, width: 9.2 },
  { time: '21:00', label: '周报', left: 91.4, width: 8.4 }
] as const

export function TodayDashboard() {
  const tasks = useWorkstation((state) => state.tasks)
  const sessions = useWorkstation((state) => state.sessions)
  const openQuickNote = useWorkstation((state) => state.openQuickNote)
  const openDailyNote = useWorkstation((state) => state.openDailyNote)
  const startFocus = useWorkstation((state) => state.startFocus)
  const updateTask = useWorkstation((state) => state.updateTask)
  const [dropActive, setDropActive] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [weekOpen, setWeekOpen] = useState(false)
  const [breathOpen, setBreathOpen] = useState(false)
  const reviewButtonRef = useRef<HTMLButtonElement>(null)
  const weekButtonRef = useRef<HTMLButtonElement>(null)
  const now = useNow(30_000)

  const fleet = summarizeFleet(sessions)
  const today = dateKey(now)
  const todayTasks = tasksForTodayCard(tasks, today)
  const todo = todayTasks.filter((task) => !task.done).length
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const next = findNextTask(todayTasks, nowMinutes, today)
  const nextBlockTime = findNextBlock(TIMELINE, nowMinutes)?.time
  const marker = getTimeMarkerPercent(now)
  const runningCount = useCountUp(fleet.running)
  const waitingCount = useCountUp(fleet.waiting)
  const todoCount = useCountUp(todo)

  return (
    <div className="w1-main">
      <div className="w1-thead">
        <div>
          <div className="w1-date">
            <i>//</i> {formatDateLine(now)}
          </div>
          <h1 className="w1-h1">
            今天<span>.</span>
          </h1>
          <div className="w1-sub">
            <span className="w1-subtag">状态</span>
            <b>{runningCount}</b> 个在跑 · <b>{waitingCount}</b> 个待确认 · <b>{todoCount}</b>{' '}
            项待办
            {next ? (
              <span className="w1-sub-next">
                {' '}
                · 下一段 <b>{next.time}</b> {next.title.split(' · ')[0]}
              </span>
            ) : (
              <span className="w1-sub-next"> · 今日已无后续日程</span>
            )}
          </div>
        </div>
        <TimeProgress now={now} />
        <div className="w1-acts">
          <button
            ref={reviewButtonRef}
            className="w1-btn w1-inset-press"
            type="button"
            onClick={() => setReviewOpen(true)}
          >
            <CheckIcon width={11} height={11} />
            今日收尾
          </button>
          <button
            ref={weekButtonRef}
            className="w1-btn w1-inset-press"
            type="button"
            aria-label="打开本周回顾"
            onClick={() => setWeekOpen(true)}
          >
            <TodayIcon width={11} height={11} />
            本周
          </button>
          <button
            className="w1-btn w1-inset-press"
            type="button"
            aria-label="打开今日日记"
            onClick={openDailyNote}
          >
            <TodayIcon width={11} height={11} />
            今日日记
          </button>
          <button className="w1-btn w1-inset-press" type="button" onClick={openQuickNote}>
            <PlusIcon width={12} height={12} />
            快速笔记 <kbd>^N</kbd>
          </button>
          <button
            className="w1-btn pri"
            type="button"
            onClick={() => startFocus('深度工作 · 重构 auth 模块', 25)}
          >
            <PlayIcon width={11} height={11} />
            开始专注
          </button>
          <button
            className="w1-btn w1-inset-press"
            type="button"
            aria-label="打开呼吸引导"
            onClick={() => setBreathOpen(true)}
          >
            <TodayIcon width={11} height={11} />
            呼吸
          </button>
        </div>
      </div>

      <div
        className={`w1-tl${dropActive ? ' drop' : ''}`}
        role="group"
        aria-label={`今日时间轴：当前 ${formatHM(now)}，下一段 ${next?.time ?? '待定'} ${next?.title ?? ''}`}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          setDropActive(true)
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
          setDropActive(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDropActive(false)
          const taskId = event.dataTransfer.getData(TASK_DRAG_TYPE)
          if (!taskId) return
          const rect = event.currentTarget.getBoundingClientRect()
          const ratio = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0
          withViewTransition(() =>
            updateTask(taskId, { time: timeFromRatio(ratio), plannedFor: today })
          )
        }}
      >
        {TIMELINE.map((block, index) => {
          const minutes = blockMinutes(block, TIMELINE[index + 1])
          const start = toMinutes(block.time)
          const past = start !== null && start + minutes <= nowMinutes
          return (
            <button
              key={block.time}
              type="button"
              className={`w1-tlblk${block.time === nextBlockTime ? ' next' : ''}${past ? ' past' : ''}`}
              style={{ left: `${block.left}%`, width: `${block.width}%` }}
              title={`${block.time} · ${block.label} · ${minutes} 分钟，点击开始专注`}
              aria-label={`${block.time} ${block.label}，${minutes} 分钟，开始专注`}
              onClick={() => startFocus(`${block.label} · ${block.time}`, minutes)}
            >
              {block.label}
            </button>
          )
        })}
        {[7.1, 21.4, 35.7, 50, 64.3, 78.6, 92.9].map((left, index) => (
          <span key={left} className="w1-tlhour" style={{ left: `${left}%` }}>
            {String(9 + index * 2).padStart(2, '0')}
          </span>
        ))}
        <span
          className={`w1-tlnow${marker < 0.18 ? ' flip' : ''}`}
          style={{ left: `${(marker * 100).toFixed(2)}%` }}
        >
          <span>{formatHM(now)} 现在</span>
        </span>
      </div>

      <div className="w1-bento">
        <TaskCard nextTaskId={next?.id} />
        <NoteCard />
        <HabitCard />
        <MoodCard />
        <FocusCard />
        <ReviewCard />
        <HeatmapCard />
      </div>

      <AnimatePresence onExitComplete={() => reviewButtonRef.current?.focus()}>
        {reviewOpen ? <DailyReviewSheet onClose={() => setReviewOpen(false)} /> : null}
      </AnimatePresence>
      <AnimatePresence onExitComplete={() => weekButtonRef.current?.focus()}>
        {weekOpen ? <WeeklyReviewSheet onClose={() => setWeekOpen(false)} /> : null}
      </AnimatePresence>
      <AnimatePresence>
        {breathOpen ? <BreathingGuide onClose={() => setBreathOpen(false)} /> : null}
      </AnimatePresence>
    </div>
  )
}
