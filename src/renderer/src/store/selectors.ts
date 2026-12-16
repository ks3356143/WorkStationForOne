import type { ChatMessage, Note, Task, TaskFilter } from '../types'
import type { WorkstationState } from './useWorkstation'

export function filterTasks(tasks: Task[], filter: TaskFilter): Task[] {
  if (filter === 'todo') return tasks.filter((task) => !task.done)
  if (filter === 'done') return tasks.filter((task) => task.done)
  return tasks
}

export function selectVisibleTasks(state: WorkstationState): Task[] {
  return filterTasks(state.tasks, state.taskFilter)
}

export function selectActiveSession(state: WorkstationState) {
  // 与 threads / streams / 审批表同样以 activeSessionId 为键：失效时返回 undefined，
  // 不能回退成 sessions[0]，否则界面渲染 A、键却落在空串上（线程永远读不到、发送被静默丢弃）
  return state.sessions.find((session) => session.id === state.activeSessionId)
}

function hasPendingApproval(state: WorkstationState, sessionId: string): boolean {
  return (
    state.permission?.sessionId === sessionId ||
    Boolean(
      state.toolPermissions[sessionId] ||
        state.mcpPermissions[sessionId] ||
        state.agentQuestions[sessionId]
    )
  )
}

export function selectApprovalCount(state: WorkstationState): number {
  return state.sessions.reduce(
    (count, session) =>
      count +
      (state.permission?.sessionId === session.id ? 1 : 0) +
      (state.toolPermissions[session.id] ? 1 : 0) +
      (state.toolPermissionQueues[session.id]?.length ?? 0) +
      (state.mcpPermissions[session.id] ? 1 : 0) +
      (state.agentQuestions[session.id] ? 1 : 0),
    0
  )
}

export function selectPendingSessionId(state: WorkstationState): string {
  return state.sessions.find((session) => hasPendingApproval(state, session.id))?.id ?? ''
}

/** 后台会话的审批不抢占当前聊天，但要在输入栏上方留一个入口。 */
export function selectPendingElsewhereId(state: WorkstationState): string {
  return (
    state.sessions.find(
      (session) => session.id !== state.activeSessionId && hasPendingApproval(state, session.id)
    )?.id ?? ''
  )
}

export function selectPendingElsewhereCount(state: WorkstationState): number {
  return state.sessions.filter(
    (session) => session.id !== state.activeSessionId && hasPendingApproval(state, session.id)
  ).length
}

export function selectFirstRunningSessionId(state: WorkstationState): string {
  return state.sessions.find((session) => session.status === 'run')?.id ?? ''
}

const EMPTY_THREAD: ChatMessage[] = []

export function selectActiveThread(state: WorkstationState): ChatMessage[] {
  // 必须返回稳定引用：空态下每次新建 [] 会让 useSyncExternalStore 进入无限重渲染。
  return state.threads[state.activeSessionId] ?? EMPTY_THREAD
}

export function selectPreviewNotes(notes: Note[]): { pinned?: Note; rest: Note[] } {
  const pinnedIndex = notes.findIndex((note) => note.pinned)
  const pinnedAt = Math.max(pinnedIndex, 0)
  const pinned = notes[pinnedAt]
  const rest: Note[] = []

  for (let index = 0; index < notes.length && rest.length < 2; index += 1) {
    if (index === pinnedAt) continue
    rest.push(notes[index])
  }

  return { pinned, rest }
}
