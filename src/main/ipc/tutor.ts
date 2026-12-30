import { ipcMain } from 'electron'
import {
  IPC_CHANNELS,
  type ProviderTarget,
  type StudyTutorContext,
  type StudyTutorSendInput
} from '@shared/ipc'
import { assertRecord, assertText } from '../validate'
import type { StudyTutorService } from '../study-tutor'

const IPC = IPC_CHANNELS

function assertTarget(value: unknown): ProviderTarget {
  if (value === 'claude' || value === 'codex') return value
  throw new TypeError('Provider 目标无效')
}

function assertThreadId(value: unknown): string {
  return assertText(value, '学习助手会话 id', 120).trim()
}

function assertContext(value: unknown): StudyTutorContext {
  const record = assertRecord(value, '学习助手上下文')
  if (record.mode === 'card') {
    const cardTitle = assertText(record.cardTitle, '卡片标题', 500).trim()
    if (!cardTitle) throw new TypeError('卡片标题不能为空')
    return { mode: 'card', cardTitle }
  }
  if (record.mode === 'subject') {
    const subject = assertText(record.subject, '科目', 40).trim()
    if (!subject) throw new TypeError('科目不能为空')
    return { mode: 'subject', subject }
  }
  if (record.mode === 'free') return { mode: 'free' }
  throw new TypeError('学习助手上下文模式无效')
}

function assertSendInput(value: unknown): StudyTutorSendInput {
  const record = assertRecord(value, '学习助手提问参数')
  const question = assertText(record.question, '提问内容', 2_000).trim()
  if (!question) throw new TypeError('提问内容不能为空')
  const target = record.target === undefined ? undefined : assertTarget(record.target)
  return {
    question,
    ...(target ? { target } : {}),
    context: assertContext(record.context),
    ...(record.threadId === undefined ? {} : { threadId: assertThreadId(record.threadId) })
  }
}

export function registerTutorHandlers(service: StudyTutorService): void {
  ipcMain.handle(IPC.tutorStatus, (_event, target: unknown) =>
    service.getStatus(target === undefined ? undefined : assertTarget(target))
  )
  ipcMain.handle(IPC.tutorThreads, () => service.listThreads())
  ipcMain.handle(IPC.tutorMessages, (_event, threadId: unknown) =>
    service.listMessages(assertThreadId(threadId))
  )
  ipcMain.handle(IPC.tutorSend, (_event, input: unknown) => service.send(assertSendInput(input)))
  ipcMain.handle(IPC.tutorRemoveThread, (_event, id: unknown) =>
    service.removeThread(assertThreadId(id))
  )
}
