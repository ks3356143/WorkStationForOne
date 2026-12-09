import type {
  AgentCreateInput,
  AgentMessageRecord,
  AgentSessionPatch,
  AgentSessionRecord,
  LearningDraft,
  LearningItemRecord,
  LearningPatch,
  LearningRating,
  NotePatch,
  TaskDraft,
  TaskPatch
} from '@shared/ipc'
import { MutationCoordinator } from '../lib/optimistic-mutation'
import { getDomainRefresher, type RefreshableDomain } from './domain-refresh'
import type { Habit, Note, Task } from '../types'
import type { StoreApi } from 'zustand'
import type { WorkstationState } from './useWorkstation'

let store: StoreApi<WorkstationState> | null = null

export function bindStore(next: StoreApi<WorkstationState>): void {
  store = next
}

function requireStore(): StoreApi<WorkstationState> {
  if (!store) throw new Error('store 尚未绑定')
  return store
}

interface TaskPersistence {
  setDone: (id: string, done: boolean) => Promise<Task | null>
  applySchedule: (
    changes: {
      taskId: string
      toTime: string
      toTag: string
      toDueDate?: string | null
    }[]
  ) => Promise<void>
  create: (draft: TaskDraft) => Promise<Task>
  update: (id: string, patch: TaskPatch) => Promise<void>
  remove: (id: string) => Promise<void>
  restore: (id: string) => Promise<void>
  renameList: (from: string, to: string) => Promise<void>
}

interface NotePersistence {
  create: (text: string, tag?: string) => Promise<Note>
  search?: (query: string, limit: number, tag?: string) => Promise<Note[]>
  togglePin?: (id: string) => Promise<void>
  update?: (id: string, patch: NotePatch) => Promise<Note | undefined>
  remove?: (id: string) => Promise<boolean>
}

interface LearningPersistence {
  create: (draft: LearningDraft) => Promise<LearningItemRecord>
  update: (id: string, patch: LearningPatch) => Promise<void>
  remove?: (id: string) => Promise<boolean>
  review: (id: string, rating: LearningRating) => Promise<LearningItemRecord>
}

export interface AgentPersistence {
  createSession: (input: AgentCreateInput) => Promise<AgentSessionRecord>
  updateSession: (id: string, patch: AgentSessionPatch) => Promise<void>
  saveMessage: (message: AgentMessageRecord) => Promise<void>
}

export interface ReminderPersistence {
  mute: (taskId: string, day: string) => Promise<void>
  unmute: (taskId: string, day: string) => Promise<void>
  unmuteDay: (day: string) => Promise<void>
}

export let persistence: TaskPersistence | null = null
interface HabitPersistence {
  setCheckin: (id: string, day: string, done: boolean) => Promise<void>
  create?: (name: string) => Promise<Habit>
  rename?: (id: string, name: string) => Promise<boolean>
  remove?: (id: string) => Promise<boolean>
}
export let habitPersistence: HabitPersistence | null = null
export let notePersistence: NotePersistence | null = null
export let learningPersistence: LearningPersistence | null = null
export let agentPersistence: AgentPersistence | null = null
export let reminderPersistence: ReminderPersistence | null = null
export const mutations = new MutationCoordinator()

export function preservePendingCreates<T extends { id: string }>(
  incoming: T[],
  current: T[],
  pendingIds: Set<string>
): T[] {
  const storedIds = new Set(incoming.map((item) => item.id))
  const pending = current.filter((item) => pendingIds.has(item.id) && !storedIds.has(item.id))
  return [...pending, ...incoming]
}

export function upsertCreated<T extends { id: string }>(
  current: T[],
  localId: string,
  saved: T
): T[] {
  let found = false
  const next = current.flatMap((item) => {
    if (item.id === localId || item.id === saved.id) {
      found = true
      return [saved]
    }
    return [item]
  })
  return found ? next : [saved, ...next]
}

export function refreshDomain(domain: RefreshableDomain, isCurrent?: () => boolean): Promise<void> {
  return getDomainRefresher(domain)?.(isCurrent) ?? Promise.resolve()
}

export function setCreatePending(id: string, pending: boolean): void {
  if (pending) mutations.beginCreate(id)
  else mutations.finishCreate(id)
  requireStore().setState((state) => {
    const pendingCreateIds = new Set(state.pendingCreateIds)
    if (pending) pendingCreateIds.add(id)
    else pendingCreateIds.delete(id)
    return { pendingCreateIds }
  })
}

export function setReviewPending(id: string, pending: boolean): void {
  requireStore().setState((state) => {
    const pendingReviewIds = new Set(state.pendingReviewIds)
    if (pending) pendingReviewIds.add(id)
    else pendingReviewIds.delete(id)
    return { pendingReviewIds }
  })
}

export const ACTIVE_AGENT_KEY = 'workstation.agentActive'

export function bindHabitPersistence(next: HabitPersistence | null): void {
  habitPersistence = next
}

export function bindTaskPersistence(next: TaskPersistence | null): void {
  persistence = next
}

export function bindNotePersistence(next: NotePersistence | null): void {
  notePersistence = next
}

export function bindLearningPersistence(next: LearningPersistence | null): void {
  learningPersistence = next
}

export function bindAgentPersistence(next: AgentPersistence | null): void {
  agentPersistence = next
}

export function bindReminderPersistence(next: ReminderPersistence | null): void {
  reminderPersistence = next
}

export function reportPersistenceError(error: unknown): void {
  console.error('[persistence] 写入失败', error)
  requireStore().setState({ persistenceError: '写入本地数据库失败，这次改动可能没有保存' })
}

export function persistQuietly(run: () => Promise<void>): void {
  void run().catch(reportPersistenceError)
}

let messageSeq = 0
let taskSeq = 0
let learningSeq = 0
let habitSeq = 0

export function nextMessageId(prefix: string): string {
  messageSeq += 1
  return `${prefix}-${Date.now()}-${messageSeq}`
}

export function nextTaskId(): string {
  taskSeq += 1
  return `todo-${Date.now()}-${taskSeq}`
}

export function nextLearningId(): string {
  learningSeq += 1
  return `learn-${Date.now()}-${learningSeq}`
}

export function nextHabitId(): string {
  habitSeq += 1
  return `habit-${Date.now()}-${habitSeq}`
}

export function messageTimeLabel(): string {
  return new Date().toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
}
