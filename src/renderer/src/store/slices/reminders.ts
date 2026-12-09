import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import { reminderPersistence, persistQuietly } from '../internals'
export interface RemindersActions {
  setReminderMutes: (day: string, taskIds: string[]) => void
  muteReminder: (taskId: string, day: string) => void
  unmuteReminder: (taskId: string, day: string) => void
  clearReminderMutes: (day: string) => void
}
export const createRemindersSlice: StateCreator<WorkstationState, [], [], RemindersActions> = (
  set
) => ({
  setReminderMutes: (day, taskIds) => {
    set({ reminderMutes: { day, taskIds: [...new Set(taskIds)] } })
  },

  muteReminder: (taskId, day) => {
    set((state) => {
      const current = state.reminderMutes.day === day ? state.reminderMutes.taskIds : []
      if (current.includes(taskId)) return { reminderMutes: { day, taskIds: current } }
      return { reminderMutes: { day, taskIds: [...current, taskId] } }
    })
    persistQuietly(() => reminderPersistence?.mute(taskId, day) ?? Promise.resolve())
  },

  unmuteReminder: (taskId, day) => {
    set((state) => {
      if (state.reminderMutes.day !== day) return {}
      return {
        reminderMutes: {
          day,
          taskIds: state.reminderMutes.taskIds.filter((id) => id !== taskId)
        }
      }
    })
    persistQuietly(() => reminderPersistence?.unmute(taskId, day) ?? Promise.resolve())
  },

  clearReminderMutes: (day) => {
    set({ reminderMutes: { day, taskIds: [] } })
    persistQuietly(() => reminderPersistence?.unmuteDay(day) ?? Promise.resolve())
  }
})
