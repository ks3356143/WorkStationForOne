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
  providerName?: string
  model?: string
  target?: ProviderTarget
  message: string
}

export interface StudyTutorApi {
  status: () => Promise<StudyTutorStatus>
  threads: () => Promise<StudyTutorThreadView[]>
  messages: (threadId: string) => Promise<StudyTutorMessageView[]>
  send: (input: StudyTutorSendInput) => Promise<StudyTutorSendResult>
  removeThread: (id: string) => Promise<boolean>
}
