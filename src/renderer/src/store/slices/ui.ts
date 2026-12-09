import type { StateCreator } from 'zustand'
import { selectActiveSession } from '../selectors'
import type { WorkstationState } from '../useWorkstation'
import {
  browserStorage,
  otherSkin,
  otherTheme,
  persistSkin,
  persistTheme,
  revealTheme,
  type ThemeRevealOrigin
} from '../../lib/theme'
import type { NoteJump, TaskFilter, TaskScope, View } from '../../types'
export interface UiActions {
  setView: (view: View) => void
  setFilter: (filter: TaskFilter) => void
  setTaskScope: (scope: TaskScope) => void
  openTask: (taskId: string) => void
  clearTaskJump: () => void
  openNote: (note: NoteJump) => void
  clearNoteJump: () => void
  openLearningItem: (id: string) => void
  clearLearningJump: () => void
  composeTask: () => void
  composeAgent: (text: string) => void
  consumeAgentDraft: () => void
  toggleMotion: () => void
  toggleTheme: (origin?: ThemeRevealOrigin) => void
  toggleSkin: () => void
  openQuickNote: () => void
  closeQuickNote: () => void
  openNotesView: () => void
  clearPersistenceError: () => void
}
export const createUiSlice: StateCreator<WorkstationState, [], [], UiActions> = (set, get) => ({
  setView: (activeView) => set({ activeView }),

  setFilter: (taskFilter) => set({ taskFilter }),

  setTaskScope: (taskScope) => set({ taskScope }),

  openTask: (taskId) => {
    if (!get().tasks.some((task) => task.id === taskId)) return
    set({
      activeView: 'tasks',
      taskFilter: 'all',
      taskScope: 'all',
      taskJumpId: taskId
    })
  },

  clearTaskJump: () => set({ taskJumpId: null }),

  openNote: (note) => set({ activeView: 'notes', noteJump: note }),

  clearNoteJump: () => set({ noteJump: null }),

  openLearningItem: (id) => {
    if (!get().learningItems.some((item) => item.id === id)) return
    set({
      activeView: 'learning',
      learningReviewOpen: false,
      learningScope: { kind: 'all' },
      learningJumpId: id
    })
  },

  clearLearningJump: () => set({ learningJumpId: null }),

  composeTask: () =>
    set((state) => ({ activeView: 'tasks', taskComposerRequest: state.taskComposerRequest + 1 })),

  /** 任务 / 笔记交给 Agent：没有可用会话时新建 Claude 会话；提示词只预填，不自动发送。 */
  composeAgent: (text) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const current = selectActiveSession(get())
    if (!current || current.archived) get().createAgentSession('claude')
    const target = selectActiveSession(get())
    set((state) => ({
      activeView: 'agent',
      agentDraftText: trimmed,
      agentDraftSessionId: target?.id ?? null,
      agentDraftRequest: state.agentDraftRequest + 1
    }))
  },

  /** 用户编辑或发送后才清空草稿；只选工作区导致 Composer 重挂载时要能重新填上。 */
  consumeAgentDraft: () => {
    if (!get().agentDraftText && !get().agentDraftSessionId) return
    set({ agentDraftText: '', agentDraftSessionId: null })
  },

  toggleMotion: () => set((state) => ({ motionOn: !state.motionOn })),

  toggleTheme: (origin?: ThemeRevealOrigin) => {
    const next = otherTheme(get().theme)
    set({ theme: next })
    revealTheme(() => persistTheme(next, browserStorage()), origin)
  },

  toggleSkin: () => {
    const skin = otherSkin(get().skin)
    persistSkin(skin, browserStorage())
    set({ skin })
  },

  openQuickNote: () => set({ quickNoteOpen: true }),

  closeQuickNote: () => set({ quickNoteOpen: false }),

  openNotesView: () => set({ activeView: 'notes' }),

  clearPersistenceError: () => set({ persistenceError: null })
})
