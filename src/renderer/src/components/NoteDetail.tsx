import { useEffect, useMemo, useRef, useState, type Ref } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { noteLinkName } from '../../../shared/note-links'
import type { NoteLinks, NotePatch, NoteRecord } from '../../../shared/ipc'
import { applyLink, linkTrigger } from '../lib/note-link-input'
import { noteToAgentPrompt, type NoteHandoffMode } from '../lib/agent-handoff'
import { DURATION, EASE_OUT, motionDisabled } from '../lib/motion'
import { nextTabbable } from '../lib/focus-trap'
import { hasReplacementNoteDetail } from '../lib/note-detail-focus'
import { AgentMarkdown, type NoteLinkContext } from './agent/AgentMarkdown'
import { AnimatedTabs } from './motion/AnimatedTabs'

export interface NoteDetailValue {
  id: string
  text: string
  tag?: string
  pinned?: boolean
  time: string
}

interface NoteDetailProps {
  note: NoteDetailValue
  onSave: (patch: NotePatch) => Promise<boolean> | undefined
  onDelete: () => void
  onClose: () => void
  onMakeCard: (text: string) => void
  onOpenNote: (note: NoteDetailValue) => void
  /** 把当前草稿交给 Agent：只预填输入栏，不自动发送 */
  onHandoff: (prompt: string) => void
  /** 共享元素转场时跳过 Motion 初始态，确保新快照里的标题可见。 */
  transitioning?: boolean
  /** 仅打开转场期间持有共享名称；返回列表时由源行独占。 */
  transitionName?: string
  titleRef?: Ref<HTMLHeadingElement>
}

const MAX_TAG = 40
const SUGGEST_LIMIT = 8

function toDetail(record: NoteRecord): NoteDetailValue {
  return {
    id: record.id,
    text: record.text,
    tag: record.tag,
    pinned: record.pinned,
    time: record.time
  }
}

export function NoteDetail({
  note,
  onSave,
  onDelete,
  onClose,
  onMakeCard,
  onOpenNote,
  onHandoff,
  transitioning = false,
  transitionName,
  titleRef
}: NoteDetailProps) {
  const reduceMotion = motionDisabled()
  const [text, setText] = useState(note.text)
  const [tag, setTag] = useState(note.tag ?? '')
  const [confirming, setConfirming] = useState(false)
  const [handoffOpen, setHandoffOpen] = useState(false)
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const [links, setLinks] = useState<NoteLinks | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggestPending, setSuggestPending] = useState(false)
  const [active, setActive] = useState(0)
  const [trigger, setTrigger] = useState<{ start: number; caret: number; query: string } | null>(
    null
  )
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)
  const restoreRef = useRef<HTMLElement | null>(null)
  const restoreNoteIdRef = useRef<string | null>(null)
  const suggestSeq = useRef(0)
  const suggestTimer = useRef<number | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在详情挂载时捕获入口，编辑正文不得覆盖 restore 目标
  useEffect(() => {
    const detailElement = boxRef.current
    restoreRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    restoreNoteIdRef.current = restoreRef.current?.dataset.noteId ?? null
    textRef.current?.focus()
    textRef.current?.setSelectionRange(note.text.length, note.text.length)
    return () => {
      // 双链会在旧详情退场期间挂载替代详情；旧 cleanup 不能把焦点抢回列表。
      if (hasReplacementNoteDetail(detailElement)) return
      if (restoreRef.current?.isConnected) {
        restoreRef.current.focus()
        return
      }
      const noteId = restoreNoteIdRef.current
      if (!noteId) return
      let attempts = 0
      const focusCurrentRow = () => {
        if (hasReplacementNoteDetail(detailElement)) return
        const target = document.querySelector<HTMLElement>(
          `.w1-nvrowbtn[data-note-id="${CSS.escape(noteId)}"]`
        )
        if (target) {
          target.focus()
          return
        }
        attempts += 1
        if (attempts < 8) window.setTimeout(focusCurrentRow, 50)
      }
      focusCurrentRow()
    }
  }, [])

  const api = typeof window === 'undefined' ? undefined : window.ws?.notes

  useEffect(() => {
    if (!api) return
    let cancelled = false
    api
      .links(note.id)
      .then((next) => {
        if (!cancelled) setLinks(next)
      })
      .catch((cause) => console.error('[notes] 读取链接失败', cause))
    return () => {
      cancelled = true
    }
  }, [api, note.id])

  useEffect(
    () => () => {
      if (suggestTimer.current) window.clearTimeout(suggestTimer.current)
    },
    []
  )

  // 预览里的双链按已保存的链接解析；草稿中新写的链接保存后才可点击。
  const noteLinks = useMemo<NoteLinkContext>(() => {
    const targets = new Map<string, NoteRecord>()
    for (const link of links?.outgoing ?? []) {
      if (link.status === 'ok' && link.target) targets.set(link.title, link.target)
    }
    return {
      state: (title) => {
        if (targets.has(title)) return { ok: true }
        const row = links?.outgoing.find((link) => link.title === title)
        return {
          ok: false,
          reason: row?.status === 'ambiguous' ? '有多篇同名笔记，不建立链接' : '找不到同名笔记'
        }
      },
      open: (title) => {
        const target = targets.get(title)
        if (target) onOpenNote(toDetail(target))
      }
    }
  }, [links, onOpenNote])

  const modeRef = useRef(mode)
  useEffect(() => {
    if (mode === 'edit' && modeRef.current === 'preview') {
      const node = textRef.current
      node?.focus()
      node?.setSelectionRange(node.value.length, node.value.length)
    }
    modeRef.current = mode
  }, [mode])

  const closeSuggestions = () => {
    suggestSeq.current += 1
    if (suggestTimer.current) window.clearTimeout(suggestTimer.current)
    setSuggestions([])
    setSuggestPending(false)
    setTrigger(null)
  }

  const syncTrigger = (value: string, caret: number) => {
    const found = api ? linkTrigger(value, caret) : null
    if (!found) {
      closeSuggestions()
      return
    }
    setTrigger({ start: found.start, caret, query: found.query })
    setActive(0)
    setSuggestPending(true)
    if (suggestTimer.current) window.clearTimeout(suggestTimer.current)
    const seq = ++suggestSeq.current
    suggestTimer.current = window.setTimeout(() => {
      void api
        ?.titles(found.query, SUGGEST_LIMIT, note.id)
        .then((names) => {
          if (seq === suggestSeq.current) {
            setSuggestions(names)
            setSuggestPending(false)
          }
        })
        .catch((cause) => {
          console.error('[notes] 读取补全失败', cause)
          if (seq === suggestSeq.current) {
            setSuggestions([])
            setSuggestPending(false)
          }
        })
    }, 120)
  }

  const choose = (title: string) => {
    if (!trigger) return
    const result = applyLink(
      text,
      { start: trigger.start, query: trigger.query },
      trigger.caret,
      title
    )
    setText(result.text)
    closeSuggestions()
    window.requestAnimationFrame(() => {
      const node = textRef.current
      if (!node) return
      node.focus()
      node.setSelectionRange(result.caret, result.caret)
    })
  }

  const dirty = text.trim() !== note.text || (note.tag ?? '') !== tag.trim()

  const save = async () => {
    const trimmed = text.trim()
    if (!trimmed) return
    const patch: NotePatch = {}
    if (trimmed !== note.text) patch.text = trimmed
    if (tag.trim() !== (note.tag ?? '')) patch.tag = tag.trim()
    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }
    await onSave(patch)
  }

  /** 交给 Agent 前先落库当前草稿（如果有改动），再切到 Agent 并预填提示词。 */
  const handoff = (target: NoteHandoffMode) => {
    const prompt = noteToAgentPrompt(text, target)
    if (!prompt) return
    onHandoff(prompt)
    if (dirty) save()
    else onClose()
  }

  return (
    <m.div
      className="w1-modalbackdrop"
      role="presentation"
      initial={reduceMotion || transitioning ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : DURATION.modalBackdrop }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <m.div
        ref={boxRef}
        className="w1-modal w1-notedetail"
        role="dialog"
        aria-modal="true"
        aria-label="笔记详情"
        tabIndex={-1}
        initial={
          reduceMotion || transitioning ? false : { opacity: 0, transform: 'translateY(12px)' }
        }
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        exit={reduceMotion ? undefined : { opacity: 0, transform: 'translateY(8px)' }}
        transition={{ duration: reduceMotion ? 0 : DURATION.modal, ease: EASE_OUT }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
            return
          }
          if (event.key === 'Tab') {
            const nodes = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
              )
            ).filter((node) => !node.closest('[inert]'))
            const target = nextTabbable(nodes, document.activeElement, event.shiftKey)
            if (target) {
              event.preventDefault()
              target.focus()
            }
          }
        }}
      >
        <div className="w1-modalhead">
          <span className="w1-eyebrow">// 笔记 · {note.time}</span>
          <div className="w1-modalheadacts">
            <button className="w1-modalx" type="button" aria-label="关闭" onClick={onClose}>
              ×
            </button>
          </div>
        </div>

        <h2
          ref={titleRef}
          className="w1-notedetail-title"
          style={transitionName ? { viewTransitionName: transitionName } : undefined}
        >
          {noteLinkName(note.text) || '未命名笔记'}
        </h2>

        <AnimatedTabs
          className="w1-nlmodes"
          listClassName="w1-nlmodeslist"
          items={[
            { id: 'edit', label: '编辑' },
            { id: 'preview', label: '预览' }
          ]}
          value={mode}
          layoutId="note-detail-mode"
          onChange={(next) => {
            if (next === 'preview') closeSuggestions()
            setMode(next as 'edit' | 'preview')
          }}
        >
          {mode === 'edit' ? (
            <textarea
              ref={textRef}
              className="w1-noteinput w1-notedetail-text"
              value={text}
              rows={8}
              maxLength={4000}
              aria-label="笔记正文"
              onChange={(event) => {
                const value = event.target.value
                setText(value)
                syncTrigger(value, event.target.selectionStart ?? value.length)
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return
                if (suggestions.length > 0) {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    setActive((index) => (index + 1) % suggestions.length)
                    return
                  }
                  if (event.key === 'ArrowUp') {
                    event.preventDefault()
                    setActive((index) => (index - 1 + suggestions.length) % suggestions.length)
                    return
                  }
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    choose(suggestions[active] ?? suggestions[0])
                    return
                  }
                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    closeSuggestions()
                    return
                  }
                }
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault()
                  save()
                }
              }}
            />
          ) : (
            <div className="w1-npreview" role="region" aria-label="笔记预览">
              <AgentMarkdown text={text} noteLinks={noteLinks} />
            </div>
          )}
        </AnimatedTabs>

        {mode === 'preview' && dirty ? (
          <p className="w1-nlhint">双链按已保存的内容解析，保存后更新。</p>
        ) : null}

        <AnimatePresence initial={false}>
          {suggestPending ? (
            <m.div
              key="pending"
              className="w1-nlsuggestpending"
              role="status"
              initial={reduceMotion ? false : { opacity: 0, y: -3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : DURATION.fast }}
            >
              正在查找链接笔记…
            </m.div>
          ) : null}
        </AnimatePresence>

        {suggestions.length > 0 ? (
          <div className="w1-nlsuggest" role="listbox" aria-label="链接笔记建议">
            {suggestions.map((name, index) => (
              <button
                key={name}
                className={index === active ? 'on' : ''}
                type="button"
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(name)}
              >
                <i>[[</i>
                {name}
                <i>]]</i>
              </button>
            ))}
          </div>
        ) : null}

        <div className="w1-notedetail-meta">
          <input
            className="w1-notedetail-tag"
            value={tag}
            maxLength={MAX_TAG}
            placeholder="标签（留空即无标签）"
            aria-label="笔记标签"
            onChange={(event) => setTag(event.target.value)}
          />
          <span className="w1-notedetail-count">{text.length} 字</span>
        </div>

        <div className="w1-nllinks">
          {links && links.outgoing.length > 0 ? (
            <div className="w1-nlgroup">
              <span className="w1-nllabel">引用</span>
              <div className="w1-nlchips">
                {links.outgoing.map((link) => {
                  const target = link.status === 'ok' ? link.target : undefined
                  if (target) {
                    return (
                      <button
                        key={link.title}
                        className="w1-nlchip"
                        type="button"
                        onClick={() => onOpenNote(toDetail(target))}
                      >
                        [[{link.title}]]
                      </button>
                    )
                  }
                  return (
                    <span
                      key={link.title}
                      className="w1-nlchip bad"
                      title={
                        link.status === 'ambiguous'
                          ? '有多篇同名笔记，不建立链接'
                          : '找不到同名笔记'
                      }
                    >
                      [[{link.title}]] · {link.status === 'ambiguous' ? '重名' : '未找到'}
                    </span>
                  )
                })}
              </div>
            </div>
          ) : null}

          {links && links.backlinks.length > 0 ? (
            <div className="w1-nlgroup">
              <span className="w1-nllabel">被引用 · {links.backlinks.length}</span>
              <div className="w1-nlbacklist">
                {links.backlinks.map((row) => (
                  <button
                    key={row.id}
                    className="w1-nlback"
                    type="button"
                    onClick={() => onOpenNote(toDetail(row))}
                  >
                    <span>{noteLinkName(row.text) || row.text.slice(0, 24)}</span>
                    <small>{row.time}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {links && links.outgoing.length === 0 && links.backlinks.length === 0 ? (
            <span className="w1-nlhint">输入 [[笔记首行]] 引用另一篇笔记</span>
          ) : null}
        </div>

        <div className="w1-modalacts">
          <button className="w1-pb" type="button" onClick={onClose}>
            取消
          </button>
          <button className="w1-notedetail-card" type="button" onClick={() => onMakeCard(text)}>
            变成卡片
          </button>
          {handoffOpen ? (
            <span className="w1-nlhandoff">
              <button className="w1-pb" type="button" onClick={() => handoff('summarize')}>
                总结
              </button>
              <button className="w1-pb" type="button" onClick={() => handoff('continue')}>
                续写
              </button>
            </span>
          ) : (
            <button
              className="w1-pb"
              type="button"
              disabled={!text.trim()}
              onClick={() => setHandoffOpen(true)}
            >
              交给 Agent
            </button>
          )}
          <button
            className="w1-notedetail-del"
            type="button"
            onClick={() => (confirming ? onDelete() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
          >
            {confirming ? '再次点击确认删除' : '删除'}
          </button>
          <button
            className="w1-pb pri"
            type="button"
            disabled={!dirty || !text.trim()}
            onClick={save}
          >
            保存修改 <span>^↵</span>
          </button>
        </div>
      </m.div>
    </m.div>
  )
}
