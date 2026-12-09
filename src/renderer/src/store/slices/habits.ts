import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import { dateKey } from '@shared/date-key'
import { toggleCheckin } from '../../lib/habits'
import type { Habit } from '../../types'
import { habitPersistence, reportPersistenceError, persistQuietly, nextHabitId } from '../internals'
export interface HabitsActions {
  toggleHabitToday: (habitId: string) => void
  toggleHabitDay: (habitId: string, day: string) => void
  addHabit: (name: string) => void
  renameHabit: (habitId: string, name: string) => void
  removeHabit: (habitId: string) => void
}
export const createHabitsSlice: StateCreator<WorkstationState, [], [], HabitsActions> = (
  set,
  get
) => ({
  toggleHabitToday: (habitId) => {
    get().toggleHabitDay(habitId, dateKey())
  },

  toggleHabitDay: (habitId, day) => {
    const today = dateKey()
    if (day > today) return
    const current = get().habits.find((habit) => habit.id === habitId)
    if (!current) return
    const next = toggleCheckin(current, day, today)
    const checked = !current.checkins.includes(day)
    set((state) => ({
      habits: state.habits.map((habit) => (habit.id === habitId ? next : habit))
    }))
    persistQuietly(() => habitPersistence?.setCheckin(habitId, day, checked) ?? Promise.resolve())
  },

  addHabit: (name) => {
    const trimmed = name.trim()
    if (!trimmed) return
    const local: Habit = { id: nextHabitId(), name: trimmed, checkins: [] }
    set((state) => ({ habits: [...state.habits, local] }))
    const create = habitPersistence?.create
    if (!create) return
    void create(trimmed)
      .then((saved) => {
        set((state) => ({
          habits: state.habits.map((habit) =>
            habit.id === local.id ? { ...saved, checkins: habit.checkins } : habit
          )
        }))
      })
      .catch((error) => {
        set((state) => ({ habits: state.habits.filter((habit) => habit.id !== local.id) }))
        reportPersistenceError(error)
      })
  },

  renameHabit: (habitId, name) => {
    const trimmed = name.trim()
    const current = get().habits.find((habit) => habit.id === habitId)
    if (!current || !trimmed || trimmed === current.name) return
    set((state) => ({
      habits: state.habits.map((habit) =>
        habit.id === habitId ? { ...habit, name: trimmed } : habit
      )
    }))
    const rename = habitPersistence?.rename
    if (!rename) return
    const restore = () =>
      set((state) => ({
        habits: state.habits.map((habit) =>
          habit.id === habitId ? { ...habit, name: current.name } : habit
        )
      }))
    void rename(habitId, trimmed)
      .then((ok) => {
        if (!ok) restore()
      })
      .catch((error) => {
        restore()
        reportPersistenceError(error)
      })
  },

  removeHabit: (habitId) => {
    const index = get().habits.findIndex((habit) => habit.id === habitId)
    if (index < 0) return
    const removed = get().habits[index]
    set((state) => ({ habits: state.habits.filter((habit) => habit.id !== habitId) }))
    const remove = habitPersistence?.remove
    if (!remove) return
    const restore = () =>
      set((state) => {
        const habits = [...state.habits]
        habits.splice(Math.min(index, habits.length), 0, removed)
        return { habits }
      })
    void remove(habitId)
      .then((ok) => {
        if (!ok) restore()
      })
      .catch((error) => {
        restore()
        reportPersistenceError(error)
      })
  }
})
