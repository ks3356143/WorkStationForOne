import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import type { LearningDraft, LearningPatch, LearningRating } from '@shared/ipc'
import { clozeFrontText } from '@shared/cloze'
import { dateKey } from '@shared/date-key'
import { dueQueue, isNewCard } from '../../lib/learning'
import { normalizeNewPerDay, persistNewPerDay } from '../../lib/learning-limit'
import { scheduleReview } from '@shared/srs'
import { browserStorage } from '../../lib/theme'
import type { LearningItem, LearningScope } from '../../types'
import {
  mutations,
  learningPersistence,
  upsertCreated,
  refreshDomain,
  setCreatePending,
  setReviewPending,
  reportPersistenceError,
  nextLearningId
} from '../internals'
export interface LearningActions {
  setLearningScope: (scope: LearningScope) => void
  setLearningNewPerDay: (value: number) => void
  refreshLearningNewIntroduced: () => void
  addLearningItem: (draft: LearningDraft) => void
  updateLearningItem: (itemId: string, patch: LearningPatch) => void
  removeLearningItem: (itemId: string) => void
  reviewLearningItem: (itemId: string, rating: LearningRating) => void
  startLearningReview: () => void
  exitLearningReview: () => void
}
export const createLearningSlice: StateCreator<WorkstationState, [], [], LearningActions> = (
  set,
  get
) => ({
  setLearningScope: (learningScope) => set({ learningScope }),

  setLearningNewPerDay: (value) => {
    const perDay = normalizeNewPerDay(value)
    persistNewPerDay(browserStorage(), perDay)
    set({ learningNewPerDay: perDay })
  },

  refreshLearningNewIntroduced: () => {
    const api = typeof window === 'undefined' ? undefined : window.ws?.learning
    if (!api?.newIntroduced) return
    void api
      .newIntroduced(dateKey())
      .then((value) => {
        if (!Number.isFinite(value)) return
        set({ learningNewIntroduced: Math.max(0, Math.trunc(value)) })
      })
      .catch(() => {})
  },

  addLearningItem: (draft) => {
    const title = draft.title.trim()
    const subject = draft.subject.trim()
    if (!title || !subject) return
    const local: LearningItem = {
      id: nextLearningId(),
      subject,
      title,
      source: draft.source ?? '',
      notes: draft.notes ?? '',
      repetitions: 0,
      intervalDays: 0,
      ease: 2.5,
      nextReviewOn: draft.nextReviewOn ?? dateKey(),
      active: true,
      ...(draft.kind === 'cloze'
        ? { kind: 'cloze' as const, clozeSource: draft.clozeSource ?? '' }
        : {}),
      ...(draft.noteId ? { noteId: draft.noteId } : {})
    }
    set((state) => ({
      learningItems: [local, ...state.learningItems],
      learningScope: { kind: 'all' }
    }))

    if (!learningPersistence) return
    setCreatePending(local.id, true)
    void learningPersistence
      .create({ ...draft, subject, title })
      .then((saved) => {
        set((state) => ({
          learningItems: upsertCreated(state.learningItems, local.id, saved)
        }))
      })
      .catch((error) => {
        set((state) => ({
          learningItems: state.learningItems.filter((item) => item.id !== local.id)
        }))
        reportPersistenceError(error)
      })
      .finally(() => setCreatePending(local.id, false))
  },

  updateLearningItem: (itemId, patch) => {
    if (mutations.isPending(itemId)) return
    const previous = get().learningItems.find((item) => item.id === itemId)
    if (!previous) return
    const next: LearningPatch = { ...patch }
    if (next.title !== undefined) {
      const title = next.title.trim()
      if (!title) return
      next.title = title
    }
    if (next.subject !== undefined) {
      const subject = next.subject.trim()
      if (!subject) return
      next.subject = subject
    }
    if (next.clozeSource !== undefined) {
      // 正面跟着原文走，和主进程校验保持同一规则
      next.title = clozeFrontText(next.clozeSource).slice(0, 200)
    }
    if (Object.keys(next).length === 0) return

    set((state) => ({
      learningItems: state.learningItems.map((item) =>
        item.id === itemId ? { ...item, ...next } : item
      )
    }))
    const learningStore = learningPersistence
    if (!learningStore) return
    void mutations
      .mutate(`learning:${itemId}`, () => learningStore.update(itemId, next), {
        rollback: () =>
          set((state) => ({
            learningItems: state.learningItems.map((item) => (item.id === itemId ? previous : item))
          })),
        refresh: () => refreshDomain('learning')
      })
      .catch(reportPersistenceError)
  },

  removeLearningItem: (itemId) => {
    if (mutations.isPending(itemId)) return
    const index = get().learningItems.findIndex((item) => item.id === itemId)
    if (index < 0) return
    const removed = get().learningItems[index]
    set((state) => ({
      learningItems: state.learningItems.filter((item) => item.id !== itemId)
    }))

    const restore = () =>
      set((state) => {
        const items = [...state.learningItems]
        items.splice(Math.min(index, items.length), 0, removed)
        return { learningItems: items }
      })

    const remove = learningPersistence?.remove
    if (!remove) return
    void mutations
      .mutate(
        `learning:${itemId}`,
        async () => {
          const ok = await remove(itemId)
          if (!ok) throw new Error('学习卡删除失败')
        },
        { rollback: restore, refresh: () => refreshDomain('learning') }
      )
      .catch(reportPersistenceError)
  },

  reviewLearningItem: (itemId, rating) => {
    if (
      mutations.isPending(itemId) ||
      mutations.versions.has(`learning:${itemId}`) ||
      get().pendingReviewIds.has(itemId)
    ) {
      return
    }
    const state = get()
    const item = state.learningItems.find((entry) => entry.id === itemId)
    if (!item) return
    const wasNew = isNewCard(item)

    const advance = (updated: LearningItem, countNew = false) => {
      set((current) => {
        const session = current.learningReviewSession ?? []
        const rest = session.filter((id) => id !== itemId)
        return {
          learningItems: current.learningItems.map((entry) =>
            entry.id === itemId ? updated : entry
          ),
          learningReviewSession: rating === 1 ? [...rest, itemId] : rest,
          learningNewIntroduced: countNew
            ? current.learningNewIntroduced + 1
            : current.learningNewIntroduced,
          learningReviewTally: {
            reviewed: current.learningReviewTally.reviewed + 1,
            again: current.learningReviewTally.again + (rating === 1 ? 1 : 0),
            startedAt: current.learningReviewTally.startedAt
          }
        }
      })
    }

    if (!learningPersistence) {
      advance(
        {
          ...item,
          ...scheduleReview(
            {
              repetitions: item.repetitions,
              intervalDays: item.intervalDays,
              stability: item.stability,
              difficulty: item.difficulty,
              lapses: item.lapses,
              lastReviewOn: item.lastReviewOn,
              lastReviewedAt: item.lastReviewedAt
            },
            rating,
            dateKey()
          ),
          lastReviewOn: dateKey()
        },
        wasNew
      )
      return
    }

    const learningStore = learningPersistence
    setReviewPending(itemId, true)
    void mutations
      .mutate(`learning:${itemId}`, () => learningStore.review(itemId, rating), {
        refresh: () => refreshDomain('learning')
      })
      .then((updated) => advance(updated, wasNew))
      .catch(reportPersistenceError)
      .finally(() => setReviewPending(itemId, false))
  },

  startLearningReview: () => {
    const state = get()
    const ids = dueQueue(state.learningItems, dateKey(), {
      perDay: state.learningNewPerDay,
      introducedToday: state.learningNewIntroduced
    }).map((item) => item.id)
    set({
      activeView: 'learning',
      learningReviewOpen: true,
      learningReviewSession: ids,
      learningReviewTally: { reviewed: 0, again: 0, startedAt: Date.now() }
    })
  },

  exitLearningReview: () => set({ learningReviewOpen: false, learningReviewSession: null })
})
