import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  StudyTutorContext,
  StudyTutorMessageView,
  StudyTutorStatus,
  StudyTutorThreadView
} from '@shared/ipc'
import { contextChipLabel, suggestPrompts, threadTimeLabel } from '../../lib/study-tutor-ui'
import { useWorkstation } from '../../store/useWorkstation'
import { AgentMarkdown } from '../agent/AgentMarkdown'
import { extractQaPairs } from '@shared/learning-qa-extract'
import { replaceLearning } from '../../lib/learning-persistence'
import type { ProviderTarget } from '@shared/ipc'

interface StudyTutorPanelProps {
  context: StudyTutorContext
  subjects: string[]
  onContextChange: (context: StudyTutorContext) => void
  onOpenSettings?: () => void
  onClose: () => void
  /** drawer 模式用于复习态右侧浮出，不挤压卡片布局 */
  variant?: 'column' | 'drawer'
  defaultSubject?: string
}

export function StudyTutorPanel({
  context,
  subjects,
  onContextChange,
  onOpenSettings,
  onClose,
  variant = 'column',
  defaultSubject = ''
}: StudyTutorPanelProps) {
  const addNote = useWorkstation((state) => state.addNote)
  const api = typeof window === 'undefined' ? undefined : window.ws?.learning?.tutor

  const [status, setStatus] = useState<StudyTutorStatus | null>(null)
  const [target, setTarget] = useState<ProviderTarget | undefined>(undefined)
  const [threads, setThreads] = useState<StudyTutorThreadView[]>([])
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)
  const [messages, setMessages] = useState<StudyTutorMessageView[]>([])
  const [threadsOpen, setThreadsOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const sendSeq = useRef(0)
  const listRef = useRef<HTMLDivElement>(null)

  const refreshThreads = useCallback(() => {
    if (!api) return
    void api
      .threads()
      .then(setThreads)
      .catch(() => {})
  }, [api])

  useEffect(() => {
    if (!api) return
    let alive = true
    void api
      .status(target)
      .then((next) => {
        if (!alive) return
        setStatus(next)
        if (!target && next.target && next.target !== target) setTarget(next.target)
      })
      .catch(() => {
        if (alive) setStatus({ ready: false, message: '读取 Provider 状态失败' })
      })
    return () => {
      alive = false
    }
  }, [api, target])

  useEffect(() => {
    refreshThreads()
  }, [refreshThreads])

  useEffect(() => {
    if (!api || !activeThreadId) {
      setMessages([])
      return
    }
    let alive = true
    void api
      .messages(activeThreadId)
      .then((rows) => {
        if (alive) setMessages(rows)
      })
      .catch(() => {
        if (alive) setError('读取历史消息失败')
      })
    return () => {
      alive = false
    }
  }, [api, activeThreadId])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 消息列表长度与忙碌态只作为滚动到底部的触发信号
  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, busy])

  const sendQuestion = async (text: string) => {
    const question = text.trim()
    if (!question || busy || !api) return
    setError(null)
    setBusy(true)
    const seq = ++sendSeq.current
    const optimistic: StudyTutorMessageView = {
      id: `local-${seq}`,
      role: 'user',
      content: question,
      createdAt: Date.now()
    }
    setMessages((current) => [...current, optimistic])
    setDraft('')
    try {
      const result = await api.send({
        question,
        ...(activeThreadId ? { threadId: activeThreadId } : {}),
        context,
        ...(target ? { target } : {})
      })
      if (seq !== sendSeq.current) return
      if (!result.ok || !result.threadId) {
        setMessages((current) => current.filter((item) => item.id !== optimistic.id))
        setDraft(question)
        setError(result.message || '发送失败，请稍后重试')
        return
      }
      setActiveThreadId(result.threadId)
      const rows = await api.messages(result.threadId)
      if (seq !== sendSeq.current) return
      setMessages(rows)
      refreshThreads()
    } catch (reason) {
      if (seq !== sendSeq.current) return
      setMessages((current) => current.filter((item) => item.id !== optimistic.id))
      setDraft(question)
      setError(reason instanceof Error ? reason.message : '学习助手请求失败')
    } finally {
      if (seq === sendSeq.current) setBusy(false)
    }
  }

  const prompts = useMemo(() => suggestPrompts(context), [context])

  const saveQaPairs = async (text: string) => {
    const learningApi = window.ws?.learning
    if (!learningApi) return
    const pairs = extractQaPairs(text)
    if (pairs.length === 0) return
    const subject =
      context.mode === 'card' || context.mode === 'subject'
        ? context.mode === 'subject'
          ? context.subject
          : (subjects[0] ?? defaultSubject)
        : defaultSubject || subjects[0] || '学习助手'
    try {
      const result = await learningApi.createMany(
        pairs.map((pair) => ({
          subject: subject || '学习助手',
          title: pair.front,
          notes: pair.back
        }))
      )
      replaceLearning(await learningApi.list())
      setNotice(
        `已加入卡片库 ${result.created.length} 张${result.skipped > 0 ? `（跳过重复 ${result.skipped} 张）` : ''}`
      )
      window.setTimeout(() => setNotice(null), 3000)
    } catch {
      setError('加入卡片库失败，请稍后重试')
    }
  }

  const saveReply = (text: string) => {
    addNote(text, '学习')
    setNotice('已存为笔记（标签：学习）')
    window.setTimeout(() => setNotice(null), 2400)
  }

  const removeThread = async (id: string) => {
    if (!api) return
    await api.removeThread(id).catch(() => false)
    if (activeThreadId === id) {
      sendSeq.current += 1
      setActiveThreadId(null)
      setBusy(false)
    }
    refreshThreads()
  }

  return (
    <aside className={`w1-tutor${variant === 'drawer' ? ' drawer' : ''}`} aria-label="学习助手面板">
      <header className="w1-tutorhead">
        <div className="w1-tutortitle">
          <span className="w1-eyebrow">// 学习助手</span>
          {status?.options && status.options.length > 1 ? (
            <select
              aria-label="学习助手模型目标"
              className="w1-tutortarget"
              value={target ?? ''}
              onChange={(event) => setTarget(event.target.value as ProviderTarget)}
            >
              {status.options.map((opt) => (
                <option key={opt.target} value={opt.target}>
                  {opt.label} · {opt.model}
                </option>
              ))}
            </select>
          ) : (
            <b title={status?.message ?? ''}>
              {status?.ready ? `模型 · ${status.model}` : '未接入模型'}
            </b>
          )}
        </div>
        <div className="w1-tutorheadacts">
          <button
            type="button"
            className={`w1-tutormini${threadsOpen ? ' on' : ''}`}
            onClick={() => setThreadsOpen((open) => !open)}
            aria-expanded={threadsOpen}
          >
            历史
          </button>
          <button
            type="button"
            className="w1-tutormini"
            onClick={() => {
              sendSeq.current += 1
              setActiveThreadId(null)
              setMessages([])
              setError(null)
              setBusy(false)
              setThreadsOpen(false)
            }}
          >
            新对话
          </button>
          <button
            type="button"
            className="w1-tutormini"
            aria-label="关闭学习助手"
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </header>

      <div className="w1-tutorctx">
        <span className="w1-tutorctxchip" title={contextChipLabel(context)}>
          {contextChipLabel(context)}
        </span>
        <select
          aria-label="学习助手上下文范围"
          value={
            context.mode === 'card'
              ? '__card__'
              : context.mode === 'subject'
                ? context.subject
                : '__free__'
          }
          onChange={(event) => {
            const value = event.target.value
            if (value === '__free__') onContextChange({ mode: 'free' })
            else if (value !== '__card__') onContextChange({ mode: 'subject', subject: value })
          }}
        >
          <option value="__free__">自由提问（不带卡片）</option>
          {context.mode === 'card' ? <option value="__card__">当前选中的卡片</option> : null}
          {subjects.map((subject) => (
            <option key={subject} value={subject}>
              {subject}（该科目前 8 张卡）
            </option>
          ))}
        </select>
      </div>

      {status && !status.ready ? (
        <div className="w1-tutornoprovider" role="status">
          <p>{status.message}</p>
          {onOpenSettings ? (
            <button type="button" className="w1-pb pri" onClick={onOpenSettings}>
              去配置 Provider
            </button>
          ) : null}
        </div>
      ) : null}

      {threadsOpen ? (
        <div className="w1-tutorhist" role="list" aria-label="历史学习对话">
          {threads.length === 0 ? (
            <div className="w1-tutorhistempty">还没有学习对话</div>
          ) : (
            threads.map((thread) => (
              <div
                key={thread.id}
                role="listitem"
                className={`w1-tutorhistrow${thread.id === activeThreadId ? ' on' : ''}`}
              >
                <button
                  type="button"
                  className="w1-tutorhistmain"
                  onClick={() => {
                    setThreadsOpen(false)
                    setActiveThreadId(thread.id)
                  }}
                >
                  <b>{thread.title}</b>
                  <span>
                    {thread.subject || '自由'} · {thread.messageCount} 条 ·{' '}
                    {threadTimeLabel(thread.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="w1-tutormini"
                  aria-label={`删除学习对话：${thread.title}`}
                  onClick={() => void removeThread(thread.id)}
                >
                  删
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}

      <div className="w1-tutorstream" ref={listRef} aria-live="polite">
        {messages.length === 0 ? (
          <div className="w1-tutorempty">
            <p>学习自己的辅导空间，和工作 Agent 分开，不读写文件、不弹审批。</p>
            <div className="w1-tutorsuggest" role="group" aria-label="推荐提问">
              {prompts.map((text) => (
                <button
                  key={text}
                  type="button"
                  onClick={() => void sendQuestion(text)}
                  disabled={busy}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((item) => (
            <div key={item.id} className={`w1-tutormsg ${item.role}`}>
              <span className="w1-tutormsgrole">{item.role === 'user' ? '你' : '学习助手'}</span>
              {item.role === 'assistant' ? (
                <div className="w1-tutormsgbody">
                  <AgentMarkdown text={item.content} />
                  <div className="w1-tutormsgacts">
                    <button
                      type="button"
                      className="w1-tutorsave"
                      onClick={() => saveReply(item.content)}
                    >
                      存为笔记
                    </button>
                    {extractQaPairs(item.content).length > 0 ? (
                      <button
                        type="button"
                        className="w1-tutorsave w1-tutoraddcards"
                        onClick={() => void saveQaPairs(item.content)}
                      >
                        加入卡片库（{extractQaPairs(item.content).length}）
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="w1-tutormsgplain">{item.content}</p>
              )}
            </div>
          ))
        )}
        {busy ? <div className="w1-tutorbusy">学习助手思考中…</div> : null}
        {error ? (
          <div className="w1-tutorerror" role="alert">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="w1-tutornotice" role="status">
            {notice}
          </div>
        ) : null}
      </div>

      <form
        className="w1-tutorcomposer"
        onSubmit={(event) => {
          event.preventDefault()
          void sendQuestion(draft)
        }}
      >
        <textarea
          aria-label="学习助手提问"
          placeholder="问一个知识点、让助手出题考你…"
          rows={2}
          maxLength={2000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              void sendQuestion(draft)
            }
            if (event.key === 'Escape') {
              event.stopPropagation()
              onClose()
            }
          }}
        />
        <button
          type="submit"
          className="w1-pb pri w1-tutorsend"
          disabled={busy || !draft.trim() || status?.ready === false}
        >
          发送
        </button>
      </form>
    </aside>
  )
}
