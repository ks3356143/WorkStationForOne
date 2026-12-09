import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import type {
  AgentForkResult,
  AgentImageRef,
  AgentImportResult,
  AgentMessageRecord,
  AgentSessionPatch,
  AgentSessionRecord,
  AgentToolRecord,
  McpPermissionRequest
} from '@shared/ipc'
import {
  appendStreamText,
  type AgentPermissionRequest,
  type AgentQuestionRequest
} from '@shared/agent-stream'
import { agentSessionDate, agentSessionMeta, sessionFromRecord } from '../../lib/agent'
import { toChatMessage } from '../../lib/chat-message'
import { clearMcpApprovalDeadline } from '../../lib/mcp-approval-deadline'
import { browserStorage } from '../../lib/theme'
import { ERROR_DETAIL_SEPARATOR, friendlyMessage, redactErrorDetail } from '../../lib/errors'
import type { AgentId, ChatMessage, ResolutionRecord, Session, ToolCall } from '../../types'
import {
  ACTIVE_AGENT_KEY,
  persistence,
  agentPersistence,
  persistQuietly,
  nextMessageId,
  messageTimeLabel
} from '../internals'
export interface AgentActions {
  setActiveSession: (sessionId: string) => void
  openAgentSession: (sessionId: string) => void
  openAgentMessage: (sessionId: string, messageId: string | null) => void
  focusAgentAttention: (sessionId: string, requestId: string) => void
  clearAgentAttention: () => void
  clearAgentJump: () => void
  setAgentThread: (sessionId: string, messages: ChatMessage[]) => void
  createAgentSession: (agent?: AgentId, persona?: string) => void
  createTaskAgentSession: (taskId: string, prompt: string) => Promise<void>
  /** 主进程新建的会话（团队）补进内存，避免要刷新才能看到 */
  addAgentSessions: (records: AgentSessionRecord[]) => void
  setAgentResume: (sessionId: string, resumeId: string) => void
  renameAgentSession: (sessionId: string, title: string) => void
  toggleAgentSessionPin: (sessionId: string) => void
  toggleAgentSessionArchive: (sessionId: string) => void
  toggleAgentPlanMode: (sessionId: string) => void
  removeAgentSession: (sessionId: string) => void
  setAgentWorkspace: (sessionId: string, workspace: string) => void
  importAgentSession: (result: AgentImportResult) => void
  addForkedSession: (result: AgentForkResult) => void
  setToolPermission: (sessionId: string, request: AgentPermissionRequest) => void
  clearToolPermission: (sessionId: string) => void
  setMcpPermission: (request: McpPermissionRequest) => void
  clearMcpPermission: (sessionId: string) => void
  setAgentQuestion: (sessionId: string, request: AgentQuestionRequest) => void
  clearAgentQuestion: (sessionId: string) => void
  sendMessage: (text: string, contextFiles?: string[], images?: AgentImageRef[]) => void
  retryMessage: (text: string, contextFiles?: string[], images?: AgentImageRef[]) => void
  takePendingPrompt: (sessionId?: string) => {
    sessionId: string
    prompt: string
    contextFiles?: string[]
    images?: AgentImageRef[]
  } | null
  beginAgentReply: (sessionId: string, runId: string | null) => void
  bindAgentRun: (sessionId: string, runId: string) => void
  setAgentTurnId: (sessionId: string, turnId: string) => void
  /** init 事件带回的真实模型名，写进当前助手消息并随消息落库 */
  setAgentRunModel: (sessionId: string, model: string) => void
  appendAgentText: (sessionId: string, chunk: string) => void
  upsertAgentTool: (sessionId: string, tool: ToolCall, status: string) => void
  setAgentToolStatus: (sessionId: string, toolId: string, status: string) => void
  finishAgentReply: (sessionId: string, error?: string) => void
  receiveReply: (text: string, tools?: ToolCall[]) => void
  resolvePermission: (decision: 'allow' | 'deny') => void
}
function withAgentMeta(session: Session, messageCount: number, now = Date.now()): Session {
  return {
    ...session,
    meta: agentSessionMeta(now, messageCount, now),
    threadDate: agentSessionDate(now, now)
  }
}

function agentTools(tools?: ToolCall[]): AgentToolRecord[] | undefined {
  if (!tools?.length) return undefined
  return tools.map((tool) => ({
    ...(tool.id ? { id: tool.id } : {}),
    name: tool.name,
    meta: tool.meta,
    status: tool.status,
    ...(tool.diffs?.length ? { diffs: tool.diffs } : {})
  }))
}

function persistAgentSession(sessionId: string, patch: AgentSessionPatch): void {
  const persistence = agentPersistence
  if (!persistence) return
  persistQuietly(() => persistence.updateSession(sessionId, patch))
}

function persistAgentMessage(sessionId: string, message: ChatMessage): void {
  const persistence = agentPersistence
  if (!persistence) return
  const record: AgentMessageRecord = {
    id: message.id,
    sessionId,
    role: message.role,
    text: message.text,
    timeLabel: message.time,
    createdAt: Date.now()
  }
  if (message.error) record.error = true
  if (message.turnId) record.turnId = message.turnId
  if (message.runId) record.runId = message.runId
  if (message.model) record.model = message.model
  if (message.contextFiles?.length) record.contextFiles = message.contextFiles
  if (message.images?.length) record.images = message.images
  const tools = agentTools(message.tools)
  if (tools) record.tools = tools
  persistQuietly(() => persistence.saveMessage(record))
}

export const createAgentSlice: StateCreator<WorkstationState, [], [], AgentActions> = (
  set,
  get
) => ({
  setActiveSession: (sessionId) => {
    const exists = get().sessions.some((session) => session.id === sessionId)
    if (!exists) return
    set({ activeSessionId: sessionId })
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, sessionId)
  },

  openAgentSession: (sessionId) => {
    const exists = get().sessions.some((session) => session.id === sessionId)
    if (!exists) return
    set({ activeSessionId: sessionId, activeView: 'agent' })
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, sessionId)
  },

  openAgentMessage: (sessionId, messageId) => {
    const exists = get().sessions.some((session) => session.id === sessionId)
    if (!exists) return
    set({ activeSessionId: sessionId, activeView: 'agent', agentJumpMessageId: messageId })
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, sessionId)
  },

  focusAgentAttention: (sessionId, requestId) => {
    const exists = get().sessions.some((session) => session.id === sessionId)
    if (!exists) return
    set({
      activeSessionId: sessionId,
      activeView: 'agent',
      agentJumpMessageId: null,
      agentAttentionRequestId: requestId
    })
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, sessionId)
  },

  clearAgentAttention: () => set({ agentAttentionRequestId: null }),

  clearAgentJump: () => set({ agentJumpMessageId: null }),

  setAgentThread: (sessionId, messages) => {
    set((state) => ({
      threads: { ...state.threads, [sessionId]: messages },
      threadsLoaded: { ...state.threadsLoaded, [sessionId]: true }
    }))
  },

  createAgentSession: (agent = 'claude', persona?: string) => {
    const now = Date.now()
    const id = `s-${crypto.randomUUID()}`
    const session: Session = {
      id,
      agent,
      title: '新会话',
      meta: agentSessionMeta(now, 0, now),
      status: 'idle',
      threadDate: '今天',
      ...(persona ? { persona } : {})
    }
    set((state) => ({
      sessions: [session, ...state.sessions],
      threads: { ...state.threads, [id]: [] },
      threadsLoaded: { ...state.threadsLoaded, [id]: true },
      activeSessionId: id,
      activeView: 'agent',
      permission: null,
      resolution: null
    }))
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, id)
    const persistence = agentPersistence
    if (!persistence) return
    persistQuietly(async () => {
      await persistence.createSession({
        id,
        agent,
        title: '新会话',
        ...(persona ? { persona } : {})
      })
    })
  },

  createTaskAgentSession: async (taskId, prompt) => {
    const state = get()
    const task = state.tasks.find((item) => item.id === taskId)
    if (!task) throw new Error('任务不存在')
    const current =
      state.sessions.find((item) => item.id === state.activeSessionId && !item.archived) ??
      state.sessions.find((item) => !item.archived)
    const agent = current?.agent ?? 'claude'
    const id = `s-${crypto.randomUUID()}`
    const title = `${task.title} · Agent`.slice(0, 80)
    const persistence = agentPersistence
    const record = persistence
      ? await persistence.createSession({ id, agent, title, taskId })
      : {
          id,
          agent,
          title,
          taskId,
          status: 'idle' as const,
          ...(current?.workspace ? { workspace: current.workspace } : {}),
          createdAt: Date.now(),
          updatedAt: Date.now()
        }
    const now = Date.now()
    const session = sessionFromRecord(record, 0, now)
    set((next) => ({
      sessions: [session, ...next.sessions],
      threads: { ...next.threads, [id]: [] },
      threadsLoaded: { ...next.threadsLoaded, [id]: true },
      activeSessionId: id,
      activeView: 'agent',
      agentDraftText: prompt,
      agentDraftSessionId: id,
      agentDraftRequest: next.agentDraftRequest + 1,
      permission: null,
      resolution: null
    }))
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, id)
  },

  addAgentSessions: (records) => {
    if (records.length === 0) return
    const now = Date.now()
    set((state) => {
      const existing = new Set(state.sessions.map((session) => session.id))
      const added = records
        .filter((record) => !existing.has(record.id))
        .map((record) => sessionFromRecord(record, 0, now))
      if (added.length === 0) return {}
      return { sessions: [...added, ...state.sessions] }
    })
  },

  setAgentResume: (sessionId, resumeId) => {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId
          ? { ...session, resumeId, pendingFork: false, forkTurnId: undefined }
          : session
      )
    }))
    persistAgentSession(sessionId, { resumeId, pendingFork: false, forkTurnId: null })
  },

  renameAgentSession: (sessionId, title) => {
    const trimmed = title.trim().slice(0, 80)
    const session = get().sessions.find((item) => item.id === sessionId)
    if (!session || !trimmed || trimmed === session.title) return
    set((state) => ({
      sessions: state.sessions.map((item) =>
        item.id === sessionId ? { ...item, title: trimmed } : item
      )
    }))
    persistAgentSession(sessionId, { title: trimmed })
  },

  toggleAgentSessionPin: (sessionId) => {
    const session = get().sessions.find((item) => item.id === sessionId)
    if (!session) return
    const pinned = !session.pinned
    set((state) => ({
      sessions: state.sessions.map((item) => {
        if (item.id !== sessionId) return item
        const next = { ...item }
        if (pinned) next.pinned = true
        else delete next.pinned
        return next
      })
    }))
    persistAgentSession(sessionId, { pinned })
  },

  toggleAgentSessionArchive: (sessionId) => {
    const state = get()
    const session = state.sessions.find((item) => item.id === sessionId)
    if (!session) return
    const archived = !session.archived
    if (
      archived &&
      (state.streams[sessionId] ||
        state.pendingPrompts.some((prompt) => prompt.sessionId === sessionId))
    ) {
      return
    }
    let activeSessionId = state.activeSessionId
    if (archived && activeSessionId === sessionId) {
      const next = state.sessions.find((item) => item.id !== sessionId && !item.archived)
      activeSessionId = next?.id ?? ''
      const storage = browserStorage()
      if (activeSessionId) storage?.setItem(ACTIVE_AGENT_KEY, activeSessionId)
      else storage?.removeItem(ACTIVE_AGENT_KEY)
    }
    const toolPermissions = { ...state.toolPermissions }
    const toolPermissionQueues = { ...state.toolPermissionQueues }
    const mcpPermissions = { ...state.mcpPermissions }
    const agentQuestions = { ...state.agentQuestions }
    if (archived) {
      delete toolPermissions[sessionId]
      delete toolPermissionQueues[sessionId]
      const mcpRequestId = mcpPermissions[sessionId]?.requestId
      if (mcpRequestId) clearMcpApprovalDeadline(mcpRequestId)
      delete mcpPermissions[sessionId]
      delete agentQuestions[sessionId]
    }
    set({
      sessions: state.sessions.map((item) => {
        if (item.id !== sessionId) return item
        const next = { ...item }
        if (archived) next.archived = true
        else delete next.archived
        return next
      }),
      activeSessionId,
      toolPermissions,
      toolPermissionQueues,
      mcpPermissions,
      agentQuestions,
      permission: archived && state.permission?.sessionId === sessionId ? null : state.permission,
      resolution: archived && state.resolution?.sessionId === sessionId ? null : state.resolution,
      pendingReplyTo: archived && state.pendingReplyTo === sessionId ? null : state.pendingReplyTo,
      agentJumpMessageId:
        archived && state.activeSessionId === sessionId ? null : state.agentJumpMessageId,
      agentAttentionRequestId:
        archived && state.activeSessionId === sessionId ? null : state.agentAttentionRequestId
    })
    persistAgentSession(sessionId, { archived })
  },

  toggleAgentPlanMode: (sessionId) => {
    const session = get().sessions.find((item) => item.id === sessionId)
    if (!session) return
    const planMode = !session.planMode
    set((state) => ({
      sessions: state.sessions.map((item) => {
        if (item.id !== sessionId) return item
        const next = { ...item }
        if (planMode) next.planMode = true
        else delete next.planMode
        return next
      })
    }))
    persistAgentSession(sessionId, { planMode })
  },

  removeAgentSession: (sessionId) => {
    const state = get()
    const index = state.sessions.findIndex((session) => session.id === sessionId)
    if (index < 0) return
    const sessions = state.sessions.filter((session) => session.id !== sessionId)
    const threads = { ...state.threads }
    delete threads[sessionId]
    const threadsLoaded = { ...state.threadsLoaded }
    delete threadsLoaded[sessionId]
    const streams = { ...state.streams }
    delete streams[sessionId]
    const toolPermissions = { ...state.toolPermissions }
    delete toolPermissions[sessionId]
    const toolPermissionQueues = { ...state.toolPermissionQueues }
    delete toolPermissionQueues[sessionId]
    const mcpPermissions = { ...state.mcpPermissions }
    const mcpRequestId = mcpPermissions[sessionId]?.requestId
    if (mcpRequestId) clearMcpApprovalDeadline(mcpRequestId)
    delete mcpPermissions[sessionId]
    const agentQuestions = { ...state.agentQuestions }
    delete agentQuestions[sessionId]
    const pendingPrompts = state.pendingPrompts.filter((prompt) => prompt.sessionId !== sessionId)
    const removedActive = state.activeSessionId === sessionId
    const nextActive = removedActive
      ? (sessions[Math.min(index, sessions.length - 1)]?.id ?? '')
      : state.activeSessionId
    if (removedActive) {
      const storage = browserStorage()
      if (nextActive) storage?.setItem(ACTIVE_AGENT_KEY, nextActive)
      else storage?.removeItem(ACTIVE_AGENT_KEY)
    }
    set({
      sessions,
      threads,
      threadsLoaded,
      streams,
      toolPermissions,
      toolPermissionQueues,
      mcpPermissions,
      agentQuestions,
      pendingPrompts,
      activeSessionId: nextActive,
      permission: state.permission?.sessionId === sessionId ? null : state.permission,
      resolution: state.resolution?.sessionId === sessionId ? null : state.resolution,
      pendingReplyTo: state.pendingReplyTo === sessionId ? null : state.pendingReplyTo,
      typing: Object.keys(streams).length > 0 || pendingPrompts.length > 0,
      agentJumpMessageId: removedActive ? null : state.agentJumpMessageId,
      agentAttentionRequestId: removedActive ? null : state.agentAttentionRequestId
    })
  },

  setAgentWorkspace: (sessionId, workspace) => {
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId ? { ...session, workspace } : session
      )
    }))
    persistAgentSession(sessionId, { workspace })
  },

  importAgentSession: ({ session: record, messages }) => {
    const now = Date.now()
    const session: Session = {
      id: record.id,
      agent: record.agent,
      title: record.title,
      status: record.status,
      meta: agentSessionMeta(record.updatedAt, messages.length, now),
      threadDate: agentSessionDate(record.updatedAt, now),
      ...(record.workspace ? { workspace: record.workspace } : {}),
      ...(record.resumeId ? { resumeId: record.resumeId } : {}),
      ...(record.pendingFork ? { pendingFork: true } : {}),
      ...(record.forkTurnId ? { forkTurnId: record.forkTurnId } : {}),
      ...(record.taskId ? { taskId: record.taskId } : {})
    }
    set((state) => ({
      sessions: [session, ...state.sessions.filter((item) => item.id !== record.id)],
      threads: { ...state.threads, [record.id]: messages.map(toChatMessage) },
      threadsLoaded: { ...state.threadsLoaded, [record.id]: true },
      activeSessionId: record.id,
      activeView: 'agent',
      permission: null,
      resolution: null
    }))
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, record.id)
  },

  addForkedSession: ({ session: record, messages }) => {
    const now = Date.now()
    const session: Session = {
      id: record.id,
      agent: record.agent,
      title: record.title,
      status: record.status,
      meta: agentSessionMeta(record.updatedAt, messages.length, now),
      threadDate: agentSessionDate(record.updatedAt, now),
      ...(record.workspace ? { workspace: record.workspace } : {}),
      ...(record.resumeId ? { resumeId: record.resumeId } : {}),
      ...(record.pendingFork ? { pendingFork: true } : {}),
      ...(record.forkTurnId ? { forkTurnId: record.forkTurnId } : {}),
      ...(record.taskId ? { taskId: record.taskId } : {})
    }
    set((state) => ({
      sessions: [session, ...state.sessions.filter((item) => item.id !== record.id)],
      threads: { ...state.threads, [record.id]: messages.map(toChatMessage) },
      threadsLoaded: { ...state.threadsLoaded, [record.id]: true },
      activeSessionId: record.id,
      activeView: 'agent',
      permission: null,
      resolution: null
    }))
    browserStorage()?.setItem(ACTIVE_AGENT_KEY, record.id)
  },

  setToolPermission: (sessionId, request) =>
    set((state) => {
      const entry = { ...request, sessionId }
      if (state.toolPermissions[sessionId]) {
        return {
          toolPermissionQueues: {
            ...state.toolPermissionQueues,
            [sessionId]: [...(state.toolPermissionQueues[sessionId] ?? []), entry]
          },
          sessions: state.sessions.map((session) =>
            session.id === sessionId ? { ...session, status: 'wait' as const } : session
          )
        }
      }
      return {
        toolPermissions: { ...state.toolPermissions, [sessionId]: entry },
        sessions: state.sessions.map((session) =>
          session.id === sessionId ? { ...session, status: 'wait' as const } : session
        )
      }
    }),

  clearToolPermission: (sessionId) =>
    set((state) => {
      const toolPermissions = { ...state.toolPermissions }
      delete toolPermissions[sessionId]
      const queue = [...(state.toolPermissionQueues[sessionId] ?? [])]
      const next = queue.shift()
      const toolPermissionQueues = { ...state.toolPermissionQueues }
      if (next) toolPermissions[sessionId] = next
      if (queue.length) toolPermissionQueues[sessionId] = queue
      else delete toolPermissionQueues[sessionId]
      const waiting = Boolean(
        next || state.mcpPermissions[sessionId] || state.agentQuestions[sessionId]
      )
      return {
        toolPermissions,
        toolPermissionQueues,
        sessions: state.sessions.map((session) =>
          session.id === sessionId && session.status === 'wait' && !waiting
            ? { ...session, status: 'run' as const }
            : session
        )
      }
    }),

  setMcpPermission: (request) =>
    set((state) => ({
      mcpPermissions: { ...state.mcpPermissions, [request.sessionId]: request },
      sessions: state.sessions.map((session) =>
        session.id === request.sessionId ? { ...session, status: 'wait' as const } : session
      )
    })),

  clearMcpPermission: (sessionId) =>
    set((state) => {
      const requestId = state.mcpPermissions[sessionId]?.requestId
      if (requestId) clearMcpApprovalDeadline(requestId)
      const mcpPermissions = { ...state.mcpPermissions }
      delete mcpPermissions[sessionId]
      const waiting = Boolean(state.toolPermissions[sessionId] || state.agentQuestions[sessionId])
      return {
        mcpPermissions,
        sessions: state.sessions.map((session) =>
          session.id === sessionId && session.status === 'wait' && !waiting
            ? { ...session, status: 'run' as const }
            : session
        )
      }
    }),

  setAgentQuestion: (sessionId, request) =>
    set((state) => ({
      agentQuestions: { ...state.agentQuestions, [sessionId]: request },
      sessions: state.sessions.map((session) =>
        session.id === sessionId ? { ...session, status: 'wait' as const } : session
      )
    })),

  clearAgentQuestion: (sessionId) =>
    set((state) => {
      const agentQuestions = { ...state.agentQuestions }
      delete agentQuestions[sessionId]
      const waiting = Boolean(state.toolPermissions[sessionId] || state.mcpPermissions[sessionId])
      return {
        agentQuestions,
        sessions: state.sessions.map((session) =>
          session.id === sessionId && session.status === 'wait' && !waiting
            ? { ...session, status: 'run' as const }
            : session
        )
      }
    }),

  sendMessage: (text, contextFiles, images) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const files = contextFiles
      ? Array.from(new Set(contextFiles.map((path) => path.trim()).filter(Boolean)))
      : []
    const attachments = files.length > 0 ? files : undefined
    const state = get()
    const session = state.sessions.find((item) => item.id === state.activeSessionId)
    if (!session) return
    const sessionId = session.id
    const now = Date.now()
    const message: ChatMessage = {
      id: nextMessageId('u'),
      role: 'user',
      text: trimmed,
      time: messageTimeLabel(),
      ...(attachments ? { contextFiles: attachments } : {}),
      ...(images?.length ? { images } : {})
    }
    const count = (state.threads[sessionId]?.length ?? 0) + 1
    const title = session.title === '新会话' ? trimmed.slice(0, 40) : session.title
    const touch = (item: Session) =>
      item.id === sessionId ? withAgentMeta({ ...item, title, status: 'run' }, count, now) : item

    set((current) => ({
      sessions: current.sessions.map(touch),
      threads: {
        ...current.threads,
        [sessionId]: [...(current.threads[sessionId] ?? []), message]
      },
      pendingPrompts: [
        ...current.pendingPrompts,
        {
          sessionId,
          prompt: trimmed,
          ...(attachments ? { contextFiles: attachments } : {}),
          ...(images?.length ? { images } : {})
        }
      ],
      typing: true,
      pendingReplyTo: sessionId
    }))
    persistAgentMessage(sessionId, message)
    persistAgentSession(sessionId, { status: 'run', ...(title !== session.title ? { title } : {}) })
  },

  retryMessage: (text, contextFiles, images) => {
    const trimmed = text.trim()
    if (!trimmed) return
    const files = contextFiles
      ? Array.from(new Set(contextFiles.map((path) => path.trim()).filter(Boolean)))
      : []
    const attachments = files.length > 0 ? files : undefined
    const state = get()
    const session = state.sessions.find((item) => item.id === state.activeSessionId)
    if (!session) return
    if (state.streams[session.id]) return
    if (state.pendingPrompts.some((prompt) => prompt.sessionId === session.id)) return
    set((current) => ({
      sessions: current.sessions.map((item) =>
        item.id === session.id ? { ...item, status: 'run' as const } : item
      ),
      pendingPrompts: [
        ...current.pendingPrompts,
        {
          sessionId: session.id,
          prompt: trimmed,
          ...(attachments ? { contextFiles: attachments } : {}),
          ...(images?.length ? { images } : {})
        }
      ],
      typing: true,
      pendingReplyTo: session.id
    }))
    persistAgentSession(session.id, { status: 'run' })
  },

  takePendingPrompt: (sessionId) => {
    const state = get()
    // 默认取队首；指定会话时只取属于它的那一条，避免队首被占用时堵住别的会话
    const index = sessionId
      ? state.pendingPrompts.findIndex((item) => item.sessionId === sessionId)
      : 0
    const next = state.pendingPrompts[index]
    if (!next) return null
    set({ pendingPrompts: state.pendingPrompts.filter((_, itemIndex) => itemIndex !== index) })
    return {
      sessionId: next.sessionId,
      prompt: next.prompt,
      ...(next.contextFiles ? { contextFiles: next.contextFiles } : {}),
      ...(next.images ? { images: next.images } : {})
    }
  },

  beginAgentReply: (sessionId, runId) => {
    // 同一会话始终只有一条流；重复启动时保留已有消息，避免把上一条回复写丢
    if (get().streams[sessionId]) return
    const now = Date.now()
    const message: ChatMessage = {
      id: nextMessageId('a'),
      role: 'assistant',
      text: '',
      time: messageTimeLabel()
    }
    const count = (get().threads[sessionId]?.length ?? 0) + 1
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId
          ? withAgentMeta({ ...session, status: 'run' }, count, now)
          : session
      ),
      threads: { ...state.threads, [sessionId]: [...(state.threads[sessionId] ?? []), message] },
      streams: {
        ...state.streams,
        [sessionId]: { runId, messageId: message.id }
      },
      typing: true,
      pendingReplyTo: sessionId
    }))
    persistAgentSession(sessionId, { status: 'run' })
  },

  bindAgentRun: (sessionId, runId) =>
    set((state) => {
      const stream = state.streams[sessionId]
      if (!stream) return {}
      return { streams: { ...state.streams, [sessionId]: { ...stream, runId } } }
    }),

  setAgentTurnId: (sessionId, turnId) =>
    set((state) => {
      const stream = state.streams[sessionId]
      if (!stream || !turnId) return {}
      return { streams: { ...state.streams, [sessionId]: { ...stream, turnId } } }
    }),

  setAgentRunModel: (sessionId, model) => {
    const stream = get().streams[sessionId]
    const label = model.trim().slice(0, 80)
    if (!stream || !label) return
    set((state) => ({
      threads: {
        ...state.threads,
        [sessionId]: (state.threads[sessionId] ?? []).map((entry) =>
          entry.id === stream.messageId ? { ...entry, model: label } : entry
        )
      }
    }))
  },

  appendAgentText: (sessionId, chunk) => {
    const stream = get().streams[sessionId]
    if (!stream || !chunk) return
    set((state) => ({
      threads: {
        ...state.threads,
        [sessionId]: (state.threads[sessionId] ?? []).map((entry) =>
          entry.id === stream.messageId
            ? { ...entry, text: appendStreamText(entry.text, chunk) }
            : entry
        )
      }
    }))
  },

  upsertAgentTool: (sessionId, tool, status) => {
    const stream = get().streams[sessionId]
    if (!stream) return
    set((state) => ({
      threads: {
        ...state.threads,
        [sessionId]: (state.threads[sessionId] ?? []).map((entry) => {
          if (entry.id !== stream.messageId) return entry
          const tools = entry.tools ? [...entry.tools] : []
          const index = tool.id ? tools.findIndex((item) => item.id === tool.id) : -1
          if (index >= 0) tools[index] = { ...tools[index], ...tool, status }
          else tools.push({ ...tool, status })
          return { ...entry, tools }
        })
      }
    }))
  },

  setAgentToolStatus: (sessionId, toolId, status) => {
    const stream = get().streams[sessionId]
    if (!stream) return
    set((state) => ({
      threads: {
        ...state.threads,
        [sessionId]: (state.threads[sessionId] ?? []).map((entry) => {
          if (entry.id !== stream.messageId || !entry.tools) return entry
          return {
            ...entry,
            tools: entry.tools.map((tool) => (tool.id === toolId ? { ...tool, status } : tool))
          }
        })
      }
    }))
  },

  finishAgentReply: (sessionId, error) => {
    const stream = get().streams[sessionId]
    if (!stream) return
    const { messageId, turnId, runId } = stream
    const now = Date.now()
    const toolPermissions = { ...get().toolPermissions }
    delete toolPermissions[sessionId]
    const toolPermissionQueues = { ...get().toolPermissionQueues }
    delete toolPermissionQueues[sessionId]
    const mcpPermissions = { ...get().mcpPermissions }
    const mcpRequestId = mcpPermissions[sessionId]?.requestId
    if (mcpRequestId) clearMcpApprovalDeadline(mcpRequestId)
    delete mcpPermissions[sessionId]
    const agentQuestions = { ...get().agentQuestions }
    delete agentQuestions[sessionId]
    set((state) => {
      const streams = { ...state.streams }
      delete streams[sessionId]
      const remaining = Object.keys(streams)
      const nextPending = state.pendingPrompts[0]?.sessionId ?? null
      const nextActive = remaining.includes(state.activeSessionId)
        ? state.activeSessionId
        : (remaining[0] ?? null)
      return {
        sessions: state.sessions.map((session) =>
          session.id === sessionId
            ? withAgentMeta(
                { ...session, status: 'idle' },
                (state.threads[sessionId] ?? []).length,
                now
              )
            : session
        ),
        threads: {
          ...state.threads,
          [sessionId]: (state.threads[sessionId] ?? []).map((entry) => {
            if (entry.id !== messageId) return entry
            // 原始报错对用户没有指导意义，先翻译成「发生了什么 + 怎么办」。
            // 已有正文不能被吞掉：半截回复 + 失败原因才说得清发生了什么。
            if (error) {
              const agent = get().sessions.find((item) => item.id === sessionId)?.agent
              const friendly = friendlyMessage(error, undefined, agent)
              const raw = redactErrorDetail(error)
              // 原文留在分隔符后面，界面默认收起；未知错误标题已包含原文，避免重复。
              const text =
                raw && !friendly.includes(raw)
                  ? `${friendly}${ERROR_DETAIL_SEPARATOR}${raw}`
                  : friendly
              return {
                ...entry,
                text: entry.text ? `${entry.text}\n\n${text}` : text,
                ...(turnId ? { turnId } : {}),
                ...(runId ? { runId } : {}),
                error: true
              }
            }
            // 已经标过错误的条目不要被随后的 result 事件抹平
            if (entry.error) return entry
            // 空回复也要留个痕迹，否则界面像「什么都没发生」
            return entry.text
              ? { ...entry, ...(turnId ? { turnId } : {}), ...(runId ? { runId } : {}) }
              : {
                  ...entry,
                  text: '（本轮没有输出）',
                  ...(turnId ? { turnId } : {}),
                  ...(runId ? { runId } : {})
                }
          })
        },
        streams,
        toolPermissions,
        toolPermissionQueues,
        mcpPermissions,
        agentQuestions,
        typing: remaining.length > 0 || state.pendingPrompts.length > 0,
        pendingReplyTo: nextActive ?? nextPending
      }
    })
    const finalMessage = get().threads[sessionId]?.find((message) => message.id === messageId)
    if (finalMessage) persistAgentMessage(sessionId, finalMessage)
    persistAgentSession(sessionId, { status: 'idle' })
  },

  receiveReply: (text, tools) => {
    const state = get()
    const sessionId = state.pendingReplyTo ?? state.activeSessionId
    if (!sessionId) return
    const now = Date.now()
    const message: ChatMessage = {
      id: nextMessageId('a'),
      role: 'assistant',
      text,
      time: messageTimeLabel(),
      tools
    }
    const count = (state.threads[sessionId]?.length ?? 0) + 1
    set((current) => {
      // 这条回复兑现的是该会话最早的一条待发送提示词
      const index = current.pendingPrompts.findIndex((item) => item.sessionId === sessionId)
      const pendingPrompts =
        index >= 0
          ? current.pendingPrompts.filter((_, itemIndex) => itemIndex !== index)
          : current.pendingPrompts
      const remaining = Object.keys(current.streams)
      return {
        sessions: current.sessions.map((session) =>
          session.id === sessionId
            ? withAgentMeta({ ...session, status: 'idle' }, count, now)
            : session
        ),
        threads: {
          ...current.threads,
          [sessionId]: [...(current.threads[sessionId] ?? []), message]
        },
        pendingPrompts,
        typing: remaining.length > 0 || pendingPrompts.length > 0,
        pendingReplyTo: remaining[0] ?? pendingPrompts[0]?.sessionId ?? null
      }
    })
    persistAgentMessage(sessionId, message)
    persistAgentSession(sessionId, { status: 'idle' })
  },

  resolvePermission: (decision) => {
    const permission = get().permission
    if (!permission) return
    const resolution: ResolutionRecord = {
      sessionId: permission.sessionId,
      decision: decision === 'allow' ? 'allowed' : 'denied'
    }
    // 审批处理完，发起会话就不再是「待确认」，否则舰队与导航会一直显示有人等。
    const clearWaiting = (sessions: Session[]) =>
      sessions.map((session) =>
        session.id === permission.sessionId ? { ...session, status: 'run' as const } : session
      )
    if (decision === 'deny') {
      set((state) => ({
        permission: null,
        resolution,
        sessions: clearWaiting(state.sessions)
      }))
      return
    }
    set((state) => {
      const changes = new Map(permission.changes.map((change) => [change.taskId, change]))
      return {
        sessions: clearWaiting(state.sessions),
        tasks: state.tasks.map((task) => {
          const change = changes.get(task.id)
          if (!change) return task
          const updated = { ...task, time: change.toTime, tag: change.toTag, tone: undefined }
          if (change.toDueDate === null) delete updated.dueDate
          else if (change.toDueDate !== undefined) updated.dueDate = change.toDueDate
          return updated
        }),
        permission: null,
        resolution
      }
    })
    persistQuietly(
      () =>
        persistence?.applySchedule(
          permission.changes.map((change) => ({
            taskId: change.taskId,
            toTime: change.toTime,
            toTag: change.toTag,
            ...(change.toDueDate !== undefined ? { toDueDate: change.toDueDate } : {})
          }))
        ) ?? Promise.resolve()
    )
  }
})
