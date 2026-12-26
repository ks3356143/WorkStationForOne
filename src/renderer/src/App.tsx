import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useReducedMotion
} from 'motion/react'
import { BootOverlay } from './components/BootOverlay'
import { CommandPalette } from './components/CommandPalette'
import { FocusOverlay } from './components/FocusOverlay'
import { QuickNoteModal } from './components/QuickNoteModal'
import { ReminderSheet } from './components/ReminderSheet'
import { ShortcutSheet } from './components/ShortcutSheet'
import { ExtractTasksModal } from './components/agent/ExtractTasksModal'
import { PendingInboxModal } from './components/agent/PendingInboxModal'
import type { ExtractedTaskItem } from './lib/extract-tasks'
import type { TaskDraft } from '@shared/ipc'
import { StatePlaceholder } from './components/StatePlaceholder'
import { StatusBar } from './components/StatusBar'
import { ToastStack } from './components/ToastStack'
import { TodayDashboard } from './components/TodayDashboard'
import { TopBar } from './components/TopBar'
import { ViewErrorBoundary } from './components/ViewErrorBoundary'
import { WorkspaceNav } from './components/WorkspaceNav'
import { useWorkstation } from './store/useWorkstation'
import { pushToast, removeToast, type ToastEntry } from './lib/toast-stack'
import { hydrateReminderMutes, hydrateTasks, refreshTasks } from './lib/persistence'
import { hydrateAgent } from './lib/agent-persistence'
import { hydrateNotes } from './lib/notes-persistence'
import { hydrateHabits } from './lib/habits-persistence'
import { hydrateLearning } from './lib/learning-persistence'
import { isTypingTarget } from './lib/shortcuts'
import { installPointerEffects } from './lib/pointer-effects'
import { installFallbackCacheInvalidation } from './lib/fallback-cache'
import { EASE_OUT, motionDisabled } from './lib/motion'
import { applyAccent, readStoredAccent } from './lib/accent'
import { browserStorage } from './lib/theme'
import { AmbientEffects } from './components/effects/AmbientEffects'
import { useAgentRun } from './lib/useAgentRun'

/** 视图中文名，错误边界用它说清「哪一块坏了」 */
const VIEW_SCOPE: Record<string, string> = {
  today: '今日',
  tasks: '任务',
  agent: 'Agent',
  notes: '笔记',
  learning: '学习'
}

const AgentWorkspace = lazy(() =>
  import('./components/agent/AgentWorkspace').then((module) => ({
    default: module.AgentWorkspace
  }))
)
const TasksView = lazy(() =>
  import('./components/tasks/TasksView').then((module) => ({ default: module.TasksView }))
)
const NotesView = lazy(() =>
  import('./components/NotesView').then((module) => ({ default: module.NotesView }))
)
const LearningWorkspace = lazy(() =>
  import('./components/learning/LearningWorkspace').then((module) => ({
    default: module.LearningWorkspace
  }))
)
const SettingsSheet = lazy(() =>
  import('./components/SettingsSheet').then((module) => ({ default: module.SettingsSheet }))
)
const FleetSheet = lazy(() =>
  import('./components/FleetSheet').then((module) => ({ default: module.FleetSheet }))
)

function AgentWorkspaceFallback() {
  return (
    <section className="w1-workspace w1-agent" aria-label="Agent 工作区">
      <StatePlaceholder kind="loading" title="正在打开 Agent 工作区…" rows={4} />
    </section>
  )
}

function ViewLoading({ title }: { title: string }) {
  return (
    <div className="w1-viewloading">
      <StatePlaceholder kind="loading" title={title} rows={4} />
    </div>
  )
}

export default function App() {
  const motionOn = useWorkstation((state) => state.motionOn)
  const activeView = useWorkstation((state) => state.activeView)
  const focus = useWorkstation((state) => state.focus)
  const focusOverlayOpen = useWorkstation((state) => state.focusOverlayOpen)
  const minimizeFocus = useWorkstation((state) => state.minimizeFocus)
  const setFocusRemaining = useWorkstation((state) => state.setFocusRemaining)
  const quickNoteOpen = useWorkstation((state) => state.quickNoteOpen)
  const openQuickNote = useWorkstation((state) => state.openQuickNote)
  const closeQuickNote = useWorkstation((state) => state.closeQuickNote)
  const closeFocus = useWorkstation((state) => state.closeFocus)
  const composeTask = useWorkstation((state) => state.composeTask)
  const openTask = useWorkstation((state) => state.openTask)

  const [booting, setBooting] = useState(true)
  const [commandOpen, setCommandOpen] = useState(false)
  const [paletteSeq, setPaletteSeq] = useState(0)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [fleetOpen, setFleetOpen] = useState(false)
  const [remindersOpen, setRemindersOpen] = useState(false)
  const [extractItems, setExtractItems] = useState<ExtractedTaskItem[] | null>(null)
  const [pendingInboxOpen, setPendingInboxOpen] = useState(false)
  const focusAgentAttention = useWorkstation((state) => state.focusAgentAttention)
  const addTask = useWorkstation((state) => state.addTask)
  const shortcutsTriggerRef = useRef<HTMLElement | null>(null)
  const fleetTriggerRef = useRef<HTMLElement | null>(null)
  const remindersTriggerRef = useRef<HTMLElement | null>(null)
  const [notices, setNotices] = useState<ToastEntry[]>([])
  const noticeSeq = useRef(0)
  const paletteTriggerRef = useRef<HTMLElement | null>(null)
  const reducedMotion = useReducedMotion()
  const viewMotionDisabled = !motionOn || reducedMotion === true || motionDisabled()

  useAgentRun()

  useEffect(() => installPointerEffects(), [])
  useEffect(() => installFallbackCacheInvalidation(), [])
  useEffect(() => {
    applyAccent(readStoredAccent(browserStorage()))
  }, [])

  const notify = useCallback(
    (text: string, action?: { label: string; run: () => void }, duration = 2400) => {
      noticeSeq.current += 1
      const entry: ToastEntry = { id: noticeSeq.current, text, action, duration }
      setNotices((current) => pushToast(current, entry))
    },
    []
  )

  const dismissToast = useCallback((id: number) => {
    setNotices((current) => removeToast(current, id))
  }, [])

  const runToastAction = useCallback(
    (id: number) => {
      const entry = notices.find((item) => item.id === id)
      entry?.action?.run()
      setNotices((current) => removeToast(current, id))
    },
    [notices]
  )

  const persistenceError = useWorkstation((state) => state.persistenceError)
  const clearPersistenceError = useWorkstation((state) => state.clearPersistenceError)

  useEffect(() => {
    if (!persistenceError) return
    notify(persistenceError, undefined, 4000)
    clearPersistenceError()
  }, [persistenceError, clearPersistenceError, notify])

  useEffect(() => {
    const timer = window.setTimeout(() => setBooting(false), reducedMotion ? 420 : 1250)
    return () => window.clearTimeout(timer)
  }, [reducedMotion])

  useEffect(() => {
    void hydrateTasks()
    void hydrateReminderMutes()
    void hydrateAgent()
    void hydrateNotes()
    void hydrateLearning()
    void hydrateHabits()
  }, [])

  useEffect(() => {
    const unsubscribe = window.ws?.tasks?.onChanged?.(() => {
      void refreshTasks()
    })
    return () => unsubscribe?.()
  }, [])

  useEffect(() => {
    const unsubscribe = window.ws?.mcp?.onChanged?.((domains) => {
      if (domains.includes('task')) void refreshTasks()
      if (domains.includes('note')) void hydrateNotes()
      if (domains.includes('learning')) void hydrateLearning()
      if (domains.includes('habit')) void hydrateHabits()
    })
    return () => unsubscribe?.()
  }, [])

  const modalGuardActive = Boolean(extractItems) || pendingInboxOpen

  const openPalette = useCallback(() => {
    if (focusOverlayOpen || quickNoteOpen || commandOpen || modalGuardActive) return
    paletteTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setPaletteSeq((seq) => seq + 1)
    setCommandOpen(true)
  }, [commandOpen, focusOverlayOpen, modalGuardActive, quickNoteOpen])

  const openPendingInbox = useCallback(() => {
    setExtractItems(null)
    setPendingInboxOpen(true)
  }, [])

  const openCardFromInbox = useCallback(
    (sessionId: string) => {
      setPendingInboxOpen(false)
      const requestId =
        useWorkstation.getState().toolPermissions[sessionId]?.requestId ??
        useWorkstation.getState().mcpPermissions[sessionId]?.requestId ??
        `inbox-${sessionId}`
      focusAgentAttention(sessionId, requestId)
    },
    [focusAgentAttention]
  )

  const createExtractedTasks = useCallback(
    (drafts: TaskDraft[]) => {
      for (const draft of drafts) addTask(draft)
      notify(`已创建 ${drafts.length} 项任务`)
    },
    [addTask, notify]
  )

  const closePalette = useCallback(() => {
    setCommandOpen(false)
    const trigger = paletteTriggerRef.current
    paletteTriggerRef.current = null
    trigger?.focus()
  }, [])

  const openFleet = useCallback(() => {
    fleetTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setFleetOpen(true)
  }, [])

  const closeFleet = useCallback(() => {
    setFleetOpen(false)
    const trigger = fleetTriggerRef.current
    fleetTriggerRef.current = null
    trigger?.focus()
  }, [])

  const openReminders = useCallback(() => {
    remindersTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    setRemindersOpen(true)
  }, [])

  const closeReminders = useCallback(() => {
    setRemindersOpen(false)
    const trigger = remindersTriggerRef.current
    remindersTriggerRef.current = null
    trigger?.focus()
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (booting) {
        setBooting(false)
        return
      }
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (focusOverlayOpen || quickNoteOpen || modalGuardActive) return
        if (commandOpen) closePalette()
        else openPalette()
        return
      }
      if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        if (!focusOverlayOpen && !commandOpen && !quickNoteOpen && !modalGuardActive) {
          if (event.shiftKey) composeTask()
          else openQuickNote()
        }
        return
      }
      if (event.key === '?' && !mod && !event.altKey) {
        // 输入框里的问号是正文，不能抢走
        if (isTypingTarget(event.target)) return
        if (commandOpen || quickNoteOpen || focusOverlayOpen || modalGuardActive) return
        if (shortcutsOpen) return
        event.preventDefault()
        shortcutsTriggerRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null
        setShortcutsOpen(true)
        return
      }
      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229) return
        if (extractItems) setExtractItems(null)
        else if (pendingInboxOpen) setPendingInboxOpen(false)
        else if (fleetOpen) closeFleet()
        else if (remindersOpen) closeReminders()
        else if (settingsOpen) setSettingsOpen(false)
        else if (shortcutsOpen) setShortcutsOpen(false)
        else if (commandOpen) closePalette()
        else if (quickNoteOpen) closeQuickNote()
        else if (focusOverlayOpen) closeFocus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    booting,
    closeFleet,
    closeFocus,
    closePalette,
    closeQuickNote,
    closeReminders,
    commandOpen,
    composeTask,
    fleetOpen,
    focusOverlayOpen,
    openPalette,
    openQuickNote,
    quickNoteOpen,
    remindersOpen,
    shortcutsOpen,
    settingsOpen,
    extractItems,
    modalGuardActive,
    pendingInboxOpen
  ])

  return (
    <MotionConfig reducedMotion={motionOn ? 'user' : 'always'}>
      <LazyMotion features={domAnimation} strict>
        <div
          className={`w1${motionOn ? '' : ' motion-off'}${booting ? '' : ' is-booted'}${
            commandOpen ? ' palette-open' : ''
          }`}
        >
          <div className={`w1-scan${booting ? '' : ' run'}`} aria-hidden="true" />
          <div className="w1-ambient" aria-hidden="true" />
          <AmbientEffects />
          <TopBar onCommand={openPalette} />
          <div className="w1-body">
            <WorkspaceNav
              notify={notify}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenFleet={openFleet}
              onOpenPendingInbox={openPendingInbox}
            />
            <main className="w1-stage">
              <m.div
                key={activeView}
                className="w1-view"
                initial={{ opacity: viewMotionDisabled ? 1 : 0, y: viewMotionDisabled ? 0 : 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: viewMotionDisabled ? 0 : 0.14, ease: EASE_OUT }}
              >
                <ViewErrorBoundary
                  scope={VIEW_SCOPE[activeView] ?? activeView}
                  resetKey={activeView}
                  notify={notify}
                >
                  {activeView === 'today' ? <TodayDashboard /> : null}
                  {activeView === 'tasks' ? (
                    <Suspense fallback={<ViewLoading title="正在打开任务…" />}>
                      <TasksView notify={notify} />
                    </Suspense>
                  ) : null}
                  {activeView === 'agent' ? (
                    <Suspense fallback={<AgentWorkspaceFallback />}>
                      <AgentWorkspace notify={notify} onExtractTasks={setExtractItems} />
                    </Suspense>
                  ) : null}
                  {activeView === 'notes' ? (
                    <Suspense fallback={<ViewLoading title="正在打开笔记…" />}>
                      <NotesView />
                    </Suspense>
                  ) : null}
                  {activeView === 'learning' ? (
                    <Suspense fallback={<ViewLoading title="正在打开学习…" />}>
                      <LearningWorkspace />
                    </Suspense>
                  ) : null}
                </ViewErrorBoundary>
              </m.div>
            </main>
          </div>
          <StatusBar
            notify={notify}
            onShortcuts={() => setShortcutsOpen(true)}
            onFleet={openFleet}
            onReminders={openReminders}
            onOpenPendingInbox={openPendingInbox}
          />

          <AnimatePresence>
            {booting ? <BootOverlay onSkip={() => setBooting(false)} /> : null}
          </AnimatePresence>

          <AnimatePresence>
            {focus ? (
              <FocusOverlay
                key={focus.id}
                focus={focus}
                visible={focusOverlayOpen}
                onMinimize={minimizeFocus}
                onRemainingChange={setFocusRemaining}
                onClose={closeFocus}
              />
            ) : null}
          </AnimatePresence>

          <AnimatePresence>{quickNoteOpen ? <QuickNoteModal /> : null}</AnimatePresence>

          <AnimatePresence>
            {settingsOpen ? (
              <Suspense fallback={null}>
                <SettingsSheet onClose={() => setSettingsOpen(false)} notify={notify} />
              </Suspense>
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {fleetOpen ? (
              <Suspense fallback={null}>
                <FleetSheet onClose={closeFleet} notify={notify} />
              </Suspense>
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {remindersOpen ? (
              <ReminderSheet
                notify={notify}
                onClose={closeReminders}
                onOpenTask={(taskId) => {
                  closeReminders()
                  openTask(taskId)
                }}
              />
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {extractItems ? (
              <ExtractTasksModal
                items={extractItems}
                onCreate={createExtractedTasks}
                onClose={() => setExtractItems(null)}
              />
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {pendingInboxOpen ? (
              <PendingInboxModal
                notify={notify}
                onClose={() => setPendingInboxOpen(false)}
                onOpenCard={openCardFromInbox}
              />
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {shortcutsOpen ? (
              <ShortcutSheet
                onClose={() => {
                  setShortcutsOpen(false)
                  shortcutsTriggerRef.current?.focus()
                }}
              />
            ) : null}
          </AnimatePresence>

          <AnimatePresence>
            {commandOpen ? (
              <CommandPalette
                key={`palette-${paletteSeq}`}
                notify={notify}
                onClose={closePalette}
                onShortcuts={() => {
                  // 先收起面板（焦点回到触发元素），速查表再记下它作为归还目标
                  closePalette()
                  setShortcutsOpen(true)
                }}
                onSettings={() => {
                  closePalette()
                  setSettingsOpen(true)
                }}
                onFleet={() => {
                  closePalette()
                  openFleet()
                }}
                onReminders={() => {
                  closePalette()
                  openReminders()
                }}
              />
            ) : null}
          </AnimatePresence>

          <ToastStack
            items={notices}
            motionOff={!motionOn}
            onDismiss={dismissToast}
            onAction={runToastAction}
          />
        </div>
      </LazyMotion>
    </MotionConfig>
  )
}
