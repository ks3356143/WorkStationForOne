import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import type { FocusSession } from '../../types'
export interface FocusActions {
  startFocus: (label: string, minutes: number) => void
  startPomodoro: (label: string, taskId?: string | null) => void
  openFocusOverlay: () => void
  minimizeFocus: () => void
  setFocusRemaining: (remaining: number) => void
  closeFocus: () => void
}
export const createFocusSlice: StateCreator<WorkstationState, [], [], FocusActions> = (
  set,
  get
) => ({
  startFocus: (label, minutes) =>
    set({
      focus: { id: crypto.randomUUID(), label, minutes } satisfies FocusSession,
      focusOverlayOpen: true,
      focusRemaining: Math.max(0, Math.round(minutes * 60))
    }),

  startPomodoro: (label, taskId) =>
    set({
      focus: {
        id: crypto.randomUUID(),
        label,
        minutes: 25,
        mode: 'pomodoro',
        taskId: taskId ?? null
      } satisfies FocusSession,
      focusOverlayOpen: true,
      focusRemaining: 25 * 60
    }),

  openFocusOverlay: () => set({ focusOverlayOpen: Boolean(get().focus) }),

  minimizeFocus: () => set({ focusOverlayOpen: false }),

  setFocusRemaining: (remaining) =>
    set({ focusRemaining: Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining)) : 0 }),

  closeFocus: () => set({ focus: null, focusOverlayOpen: false, focusRemaining: null })
})
