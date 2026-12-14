import { create } from 'zustand'
import { createInitialData } from '../data/mock'
import { readStoredNewPerDay } from '../lib/learning-limit'
import { browserStorage, readStoredSkin, readStoredTheme } from '../lib/theme'
import type { LearningItem, Note, Task, WorkstationData } from '../types'
import { bindStore, preservePendingCreates } from './internals'
import { createUiSlice, type UiActions } from './slices/ui'
import { createTasksSlice, type TasksActions } from './slices/tasks'
import { createRemindersSlice, type RemindersActions } from './slices/reminders'
import { createHabitsSlice, type HabitsActions } from './slices/habits'
import { createAgentSlice, type AgentActions } from './slices/agent'
import { createNotesSlice, type NotesActions } from './slices/notes'
import { createLearningSlice, type LearningActions } from './slices/learning'
import { createFocusSlice, type FocusActions } from './slices/focus'

export {
  ACTIVE_AGENT_KEY,
  bindAgentPersistence,
  bindHabitPersistence,
  bindLearningPersistence,
  bindNotePersistence,
  bindReminderPersistence,
  bindTaskPersistence
} from './internals'
export type { AgentPersistence, ReminderPersistence } from './internals'

export type WorkstationState = WorkstationData &
  UiActions &
  TasksActions &
  RemindersActions &
  HabitsActions &
  AgentActions &
  NotesActions &
  LearningActions &
  FocusActions

export const useWorkstation = create<WorkstationState>()((...a) => ({
  ...createInitialData(),
  theme: readStoredTheme(browserStorage()),
  skin: readStoredSkin(browserStorage()),
  learningNewPerDay: readStoredNewPerDay(browserStorage()),
  learningNewIntroduced: 0,
  ...createUiSlice(...a),
  ...createTasksSlice(...a),
  ...createRemindersSlice(...a),
  ...createHabitsSlice(...a),
  ...createAgentSlice(...a),
  ...createNotesSlice(...a),
  ...createLearningSlice(...a),
  ...createFocusSlice(...a)
}))

bindStore(useWorkstation)

export function replaceTasks(tasks: Task[]): void {
  useWorkstation.setState((state) => ({
    tasks: preservePendingCreates(tasks, state.tasks, state.pendingCreateIds)
  }))
}

export function replaceNotes(notes: Note[], total = notes.length): void {
  useWorkstation.setState((state) => {
    const next = preservePendingCreates(notes, state.notes, state.pendingCreateIds)
    return { notes: next, noteTotal: total + next.length - notes.length }
  })
}

export function replaceLearningItems(items: LearningItem[]): void {
  useWorkstation.setState((state) => ({
    learningItems: preservePendingCreates(items, state.learningItems, state.pendingCreateIds),
    learningReady: true
  }))
}

export {
  filterTasks,
  selectActiveSession,
  selectActiveThread,
  selectApprovalCount,
  selectFirstRunningSessionId,
  selectPendingElsewhereCount,
  selectPendingElsewhereId,
  selectPendingSessionId,
  selectPreviewNotes,
  selectVisibleTasks
} from './selectors'
