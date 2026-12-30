import type { ProviderTarget } from './agent'

export interface StudyTutorThreadView {
  id: string
  title: string
  subject: string
  updatedAt: number
  messageCount: number
}

export interface StudyTutorMessageView {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

export type StudyTutorContext =
  | { mode: 'card'; cardTitle: string }
  | { mode: 'subject'; subject: string }
  | { mode: 'free' }

export interface StudyTutorSendInput {
  question: string
  /** 指定用哪个目标的激活 Provider；省略时优先 Claude 其次 Codex */
  target?: ProviderTarget
  threadId?: string
  context: StudyTutorContext
}

export interface StudyTutorSendResult {
  ok: boolean
  threadId?: string
  text?: string
  message?: string
}

export interface StudyTutorStatus {
  ready: boolean
  options?: Array<{ target: ProviderTarget; label: string; model: string }>
  providerName?: string
  model?: string
  target?: ProviderTarget
  message: string
}

export interface StudyTutorApi {
  status: (target?: ProviderTarget) => Promise<StudyTutorStatus>
  threads: () => Promise<StudyTutorThreadView[]>
  messages: (threadId: string) => Promise<StudyTutorMessageView[]>
  send: (input: StudyTutorSendInput) => Promise<StudyTutorSendResult>
  removeThread: (id: string) => Promise<boolean>
}
