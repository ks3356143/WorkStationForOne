import {
  TUTOR_LIMITS,
  buildTutorHttpRequest,
  buildTutorMessages,
  buildTutorSystemPrompt,
  extractTutorError,
  parseTutorResponseText,
  type TutorContextCard
} from '@shared/study-tutor'
import type {
  StudyTutorMessageView,
  StudyTutorSendInput,
  StudyTutorSendResult,
  StudyTutorStatus,
  StudyTutorThreadView
} from '@shared/ipc'
import type { LearningRepository } from './db/learning'
import type { StudyTutorRepository } from './db/study-tutor'
import type { AuditLog } from './db/audit'
import type { ProviderRuntime } from './providers'

export interface StudyTutorProviderSource {
  runtime(target: 'claude' | 'codex'): ProviderRuntime | undefined
}

const MAX_QUESTION = 2_000

/** 把 Cloze 或备注里的纯文本处理得更适合塞进提示词（去多余空白，长度由 shared 裁剪）。 */
function cardBackOf(item: { notes?: string; clozeSource?: string }): string {
  return (item.clozeSource || item.notes || '（无背面备注）').trim()
}

export class StudyTutorService {
  constructor(
    private readonly repository: StudyTutorRepository,
    private readonly learning: LearningRepository,
    private readonly audit: AuditLog,
    private readonly providers: StudyTutorProviderSource,
    private readonly fetchImpl: typeof fetch = globalThis.fetch
  ) {}

  /** 优先读用户当前配置的 Provider；无激活自定义 Provider 时给出明确指引。 */
  private resolveRuntime(target?: 'claude' | 'codex') {
    if (target) {
      const rt = this.providers.runtime(target)
      if (rt?.baseUrl && rt.model && rt.token) return rt
      return undefined
    }
    for (const candidate of ['claude', 'codex'] as const) {
      const rt = this.providers.runtime(candidate)
      if (rt?.baseUrl && rt.model && rt.token) return rt
    }
    return undefined
  }

  private runtimeErrorMessage(target?: 'claude' | 'codex'): string {
    return target
      ? `所选目标（${target === 'claude' ? 'Claude' : 'Codex'}）还没有可用的激活自定义 Provider，请在「设置 → Agent Provider」配置或切换到另一个目标。`
      : '请先在「设置 → Agent Provider」添加并启用一个自定义 Provider（含 API Key 与模型），学习助手通过该接口直连作答。'
  }

  getStatus(target?: 'claude' | 'codex'): StudyTutorStatus {
    const options: NonNullable<StudyTutorStatus['options']> = []
    for (const candidate of ['claude', 'codex'] as const) {
      const rt = this.providers.runtime(candidate)
      if (rt?.baseUrl && rt.model && rt.token) {
        options.push({
          target: candidate,
          label: rt.target === 'claude' ? 'Claude' : 'Codex',
          model: rt.model
        })
      }
    }
    const rt = this.resolveRuntime(target)
    if (!rt) {
      return {
        ready: false,
        options,
        message: this.runtimeErrorMessage(target)
      }
    }
    return {
      ready: true,
      options,
      target: rt.target,
      model: rt.model,
      message: `使用 ${rt.model} 直连`
    }
  }

  listThreads(): StudyTutorThreadView[] {
    return this.repository.listThreads()
  }

  listMessages(threadId: string): StudyTutorMessageView[] {
    if (!this.repository.findThread(threadId)) return []
    return this.repository.listMessages(threadId)
  }

  removeThread(id: string): boolean {
    const thread = this.repository.findThread(id)
    const removed = this.repository.removeThread(id)
    if (removed) {
      this.audit.record({
        at: Date.now(),
        domain: 'learning',
        action: 'delete',
        targetId: id,
        title: thread?.title ?? '学习助手会话',
        source: 'ui',
        detail: 'study-tutor-thread'
      })
    }
    return removed
  }

  private collectContextCards(context: StudyTutorSendInput['context']): {
    subject: string | undefined
    cards: TutorContextCard[]
  } {
    if (context.mode === 'card') {
      const items = this.learning
        .list()
        .filter((item) => item.title === context.cardTitle)
        .slice(0, 1)
      return {
        subject: items[0]?.subject,
        cards: items.map((item) => ({
          subject: item.subject,
          front: item.title,
          back: cardBackOf(item)
        }))
      }
    }
    if (context.mode === 'subject') {
      const items = this.learning
        .list()
        .filter((item) => item.active && item.subject === context.subject)
        .slice(0, 8)
      return {
        subject: context.subject,
        cards: items.map((item) => ({
          subject: item.subject,
          front: item.title,
          back: cardBackOf(item)
        }))
      }
    }
    return { subject: undefined, cards: [] }
  }

  async send(input: StudyTutorSendInput): Promise<StudyTutorSendResult> {
    const question = input.question.trim()
    if (!question) throw new TypeError('提问内容不能为空')
    if (question.length > MAX_QUESTION) throw new TypeError(`提问内容不能超过 ${MAX_QUESTION} 字`)

    const threadId = input.threadId
    if (threadId && !this.repository.findThread(threadId)) {
      throw new TypeError('学习助手会话不存在')
    }

    const runtime = this.resolveRuntime(input.target)
    if (!runtime) return { ok: false, message: this.runtimeErrorMessage(input.target) }

    const { subject, cards } = this.collectContextCards(input.context)
    const system = buildTutorSystemPrompt({ subject, cards })

    const priorRows = threadId
      ? this.repository.listMessages(threadId, TUTOR_LIMITS.maxHistoryMessages)
      : []
    const history = buildTutorMessages([
      ...priorRows.map((row) => ({ role: row.role, content: row.content })),
      { role: 'user', content: question }
    ])

    const request = buildTutorHttpRequest({
      target: runtime.target,
      baseUrl: runtime.baseUrl,
      model: runtime.model,
      token: runtime.token,
      system,
      messages: history
    })

    let responseText = ''
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), TUTOR_LIMITS.timeoutMs)
      try {
        const response = await this.fetchImpl(request.url, {
          method: 'POST',
          headers: request.headers,
          body: JSON.stringify(request.body),
          signal: controller.signal,
          redirect: 'error'
        })
        const bodyText = await response.text()
        if (!response.ok) {
          return {
            ok: false,
            message: extractTutorError(response.status, bodyText, runtime.target, runtime.token)
          }
        }
        try {
          responseText = parseTutorResponseText(runtime.target, JSON.parse(bodyText)).trim()
        } catch {
          return {
            ok: false,
            message: '接口返回了无法解析的响应，请检查 Provider 协议或 Base URL 配置。'
          }
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError'
      return {
        ok: false,
        message: isAbort
          ? '请求超时（60 秒未响应），请检查网络或稍后再试。'
          : `无法连接 Provider（${runtime.baseUrl}），请确认 Base URL 可访问。`
      }
    }

    if (!responseText) {
      return { ok: false, message: '模型没有返回文本内容，可稍后重试或换一条提问。' }
    }

    // 模型成功回复后才一次性写入用户问题与回复，避免失败回合留下半截记录。
    const existingThread = threadId ? this.repository.findThread(threadId) : undefined
    const thread = existingThread ?? this.repository.createThread(question, subject ?? '')
    this.repository.addMessage(thread.id, 'user', question)
    this.repository.addMessage(thread.id, 'assistant', responseText)
    this.audit.record({
      at: Date.now(),
      domain: 'learning',
      action: 'write',
      targetId: thread.id,
      title: thread.title,
      source: 'ui',
      detail: `study-tutor:${cards.length} cards`
    })
    return { ok: true, threadId: thread.id, text: responseText }
  }
}
