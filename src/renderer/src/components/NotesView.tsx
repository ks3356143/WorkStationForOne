import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import type { NotePatch, NoteTags } from '@shared/ipc'
import { useWorkstation } from '../store/useWorkstation'
import { useListAnimate } from '../lib/use-list-animate'
import {
  DURATION,
  EASE_OUT,
  directionContentVariants,
  directionFromIndex,
  motionDisabled,
  type MotionDirection
} from '../lib/motion'
import { noteToCard } from '../lib/note-card'
import { saveNoteDetail } from '../lib/note-detail-save'
import {
  noteCountLabel,
  noteEmptyLabel,
  noteEndLabel,
  noteFooterHints,
  type NoteListMode
} from '../lib/note-list-copy'
import {
  hitsToRows,
  memorySearchRows,
  notesToRows,
  toggleRowPin,
  type NoteListRow
} from '../lib/note-rows'
import { createSearchSequence, planNoteSearch, type SearchSequence } from '../lib/note-search'
import { scheduleNoteRowFocus } from '../lib/note-detail-focus'
import {
  createSharedTransitionTracker,
  sharedElementName,
  sharedTransitionAvailable,
  type SharedTransitionTracker,
  withSharedElementTransition
} from '../lib/shared-element'
import { PlusIcon } from './Glyphs'
import { NoteDetail, type NoteDetailValue } from './NoteDetail'
import { NoteGraphView } from './note-graph/NoteGraphView'
import { NoteList, NoteListFooter } from './NoteList'

const PAGE_SIZE = 60
const SEARCH_LIMIT = 60

export function NotesView() {
  const api = typeof window === 'undefined' ? undefined : window.ws?.notes
  const memoryNotes = useWorkstation((state) => state.notes)
  const notesReady = useWorkstation((state) => state.notesReady)
  const noteRevision = useWorkstation((state) => state.noteRevision)
  const noteJump = useWorkstation((state) => state.noteJump)
  const clearNoteJump = useWorkstation((state) => state.clearNoteJump)
  const openQuickNote = useWorkstation((state) => state.openQuickNote)
  const toggleNotePin = useWorkstation((state) => state.toggleNotePin)
  const updateNote = useWorkstation((state) => state.updateNote)
  const removeNote = useWorkstation((state) => state.removeNote)
  const setView = useWorkstation((state) => state.setView)
  const addLearningItem = useWorkstation((state) => state.addLearningItem)
  const composeAgent = useWorkstation((state) => state.composeAgent)

  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<NoteListMode>('browse')
  const [graphOpen, setGraphOpen] = useState(false)
  const [graphDirection, setGraphDirection] = useState<MotionDirection>(1)
  const reduceMotion = motionDisabled()
  const contentVariants = directionContentVariants(graphDirection)
  const controlVariants = directionContentVariants(graphDirection, 18)
  const [rows, setRows] = useState<NoteListRow[]>(() => notesToRows(memoryNotes))
  const [total, setTotal] = useState(memoryNotes.length)
  const [loading, setLoading] = useState(() => !notesReady)
  const [searchRefresh, setSearchRefresh] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<NoteDetailValue | null>(null)
  const detailRef = useRef(detail)
  detailRef.current = detail
  const [openingNoteId, setOpeningNoteId] = useState<string | null>(null)
  const [returningNoteId, setReturningNoteId] = useState<string | null>(null)
  const openingNoteTransitionRef = useRef<SharedTransitionTracker | null>(null)
  const returningNoteTransitionRef = useRef<SharedTransitionTracker | null>(null)
  openingNoteTransitionRef.current ??= createSharedTransitionTracker()
  returningNoteTransitionRef.current ??= createSharedTransitionTracker()
  const openingNoteTransition = openingNoteTransitionRef.current
  const returningNoteTransition = returningNoteTransitionRef.current
  const canUseSharedTransition = sharedTransitionAvailable()
  const noteTitleRefs = useRef(new Map<string, HTMLElement>())
  const detailTitleRef = useRef<HTMLHeadingElement>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [tags, setTags] = useState<NoteTags>({ total: 0, tags: [] })
  const [tagsLoaded, setTagsLoaded] = useState(false)
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const tagBarAnim = useListAnimate<HTMLDivElement>()
  const [pinningId, setPinningId] = useState<string | null>(null)
  const offsetRef = useRef(0)
  const searchSeqRef = useRef<SearchSequence | null>(null)
  searchSeqRef.current ??= createSearchSequence()
  const searchSeq = searchSeqRef.current
  const revisionRef = useRef(noteRevision)
  const noticeTimer = useRef<number | null>(null)
  // 用 ref 而不是 state 做互斥：清空搜索时要在同一次提交里取消在途加载，
  // 闭包里的 loading 永远是旧值，会把 loadPage 挡在门外并卡住载入态。
  const loadingRef = useRef(false)
  // 分页请求代次：切标签 / 开始搜索 / 再次重置时让旧响应作废，避免迟到结果覆盖新列表
  const requestSeq = useRef(0)

  const flash = useCallback((text: string) => {
    setNotice(text)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(null), 2400)
  }, [])

  const registerNoteTitle = useCallback((id: string, node: HTMLElement | null) => {
    if (node) noteTitleRefs.current.set(id, node)
    else noteTitleRefs.current.delete(id)
  }, [])

  useEffect(
    () => () => {
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    },
    []
  )

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (!api) return
      // 增量加载保持互斥；重置可由切标签 / 清空搜索强制发起，旧请求按代次作废
      if (!reset && loadingRef.current) return
      const seq = requestSeq.current + 1
      requestSeq.current = seq
      loadingRef.current = true
      setLoading(true)
      setError(null)
      try {
        const offset = reset ? 0 : offsetRef.current
        const page = await api.page(offset, PAGE_SIZE, activeTag ?? undefined)
        if (seq !== requestSeq.current) return
        offsetRef.current = offset + page.items.length
        setRows((current) =>
          reset ? notesToRows(page.items) : [...current, ...notesToRows(page.items)]
        )
        setTotal(page.total)
        setMode('browse')
      } catch (cause) {
        if (seq !== requestSeq.current) return
        console.error('[notes] 读取失败', cause)
        setError('读取笔记失败')
      } finally {
        if (seq === requestSeq.current) {
          loadingRef.current = false
          setLoading(false)
        }
      }
    },
    [api, activeTag]
  )

  const retryLoad = useCallback(() => {
    setError(null)
    if (query.trim()) setSearchRefresh((value) => value + 1)
    else if (api) void loadPage(true)
  }, [api, query, loadPage])

  const loadTags = useCallback(async () => {
    if (!api) return
    try {
      setTags(await api.tags())
    } catch (cause) {
      console.error('[notes] 读取标签失败', cause)
    } finally {
      setTagsLoaded(true)
    }
  }, [api])

  useEffect(() => {
    void loadTags()
  }, [loadTags])

  // biome-ignore lint/correctness/useExhaustiveDependencies: noteRevision 是刷新标签计数的触发器
  useEffect(() => {
    if (!loading) void loadTags()
  }, [loading, loadTags, noteRevision])

  useEffect(() => {
    if (!tagsLoaded) return
    if (activeTag && !tags.tags.some((item) => item.tag === activeTag)) setActiveTag(null)
  }, [activeTag, tags, tagsLoaded])

  // biome-ignore lint/correctness/useExhaustiveDependencies: noteRevision 是清空置顶 busy 状态的触发器
  useEffect(() => {
    setPinningId(null)
  }, [noteRevision])

  // 没有 preload 桥时页面拉不到数据，靠读取标记结束占位，避免骨架永远转下去
  useEffect(() => {
    if (notesReady && !api) setLoading(false)
  }, [notesReady, api])

  useEffect(() => {
    if (revisionRef.current === noteRevision) return
    if (!api || loading) return
    revisionRef.current = noteRevision
    if (query.trim()) {
      setSearchRefresh((value) => value + 1)
      return
    }
    void loadPage(true)
  }, [api, loading, noteRevision, query, loadPage])

  // biome-ignore lint/correctness/useExhaustiveDependencies: 依赖刻意收窄到 query/searchRefresh/activeTag；loadPage 依赖 loading，展开会重复触发搜索
  useEffect(() => {
    const plan = planNoteSearch(query, Boolean(api))

    if (plan.kind === 'browse') {
      // 清空查询同时作废在途搜索，否则迟到的搜索结果会盖掉浏览列表。
      searchSeq.invalidate()
      if (api) void loadPage(true)
      else {
        setRows(notesToRows(memoryNotes))
        setTotal(memoryNotes.length)
        setMode('browse')
      }
      return
    }

    if (!api) {
      const rowsFromMemory = memorySearchRows(memoryNotes, plan.query)
      setRows(rowsFromMemory)
      setTotal(rowsFromMemory.length)
      setMode('search')
      return
    }

    const seq = searchSeq.next()
    // 作废在途分页请求：否则迟到的一页会把搜索结果盖回浏览列表
    requestSeq.current += 1
    loadingRef.current = true
    setLoading(true)
    setError(null)
    const timer = window.setTimeout(() => {
      void api
        .search(plan.query, SEARCH_LIMIT, activeTag ?? undefined)
        .then((hits) => {
          if (!searchSeq.isCurrent(seq)) return
          setRows(hitsToRows(hits))
          setTotal(hits.length)
          setMode('search')
        })
        .catch((cause) => {
          if (!searchSeq.isCurrent(seq)) return
          console.error('[notes] 搜索失败', cause)
          setError('搜索失败')
        })
        .finally(() => {
          if (searchSeq.isCurrent(seq)) {
            loadingRef.current = false
            setLoading(false)
          }
        })
    }, 160)

    return () => {
      window.clearTimeout(timer)
      // 被取消的搜索要自己收掉载入态与互斥标记，否则页面会一直停在「载入中」。
      if (searchSeq.isCurrent(seq)) {
        loadingRef.current = false
        setLoading(false)
      }
    }
  }, [query, searchRefresh, activeTag])

  useEffect(() => {
    if (!noteJump) return
    setDetail({
      id: noteJump.id,
      text: noteJump.text,
      time: noteJump.time,
      tag: noteJump.tag,
      pinned: noteJump.pinned
    })
    clearNoteJump()
  }, [noteJump, clearNoteJump])

  const hasMore = mode === 'browse' && rows.length < total
  const footer = noteFooterHints({ graphOpen, mode, activeTag })

  const openDetail = (row: NoteListRow, source: HTMLElement | null) => {
    setReturningNoteId(null)
    returningNoteTransitionRef.current = null
    const token = openingNoteTransition.start(row.id)
    const transition = withSharedElementTransition(
      source,
      sharedElementName('note', row.id),
      () => {
        setOpeningNoteId(row.id)
        setDetail({ id: row.id, text: row.text, tag: row.tag, pinned: row.pinned, time: row.time })
      }
    )
    const clearOpening = () => {
      if (openingNoteTransition.clear(token)) setOpeningNoteId(null)
    }
    if (transition) void transition.finished.finally(clearOpening).catch(() => {})
    else clearOpening()
  }

  const changeGraphOpen = (next: boolean) => {
    if (next === graphOpen) return
    setGraphDirection(directionFromIndex(graphOpen ? 1 : 0, next ? 1 : 0))
    setGraphOpen(next)
  }

  const focusRowSeqRef = useRef<SearchSequence | null>(null)
  focusRowSeqRef.current ??= createSearchSequence()
  const prevDetailIdRef = useRef<string | null>(detail?.id ?? null)

  // 详情关闭（保存/关闭/删除等任何把 detail 置空的路径）统一在此归还列表焦点：单一出口，不与子组件竞争。
  useEffect(() => {
    const prevId = prevDetailIdRef.current
    prevDetailIdRef.current = detail?.id ?? null
    if (detail || !prevId) return
    if (useWorkstation.getState().activeView !== 'notes') return
    const sequence = focusRowSeqRef.current
    if (!sequence) return
    const frame = requestAnimationFrame(() => {
      scheduleNoteRowFocus({
        noteId: prevId,
        sequence,
        findRow: (id) =>
          document.querySelector<HTMLElement>(`.w1-nvrowbtn[data-note-id="${CSS.escape(id)}"]`) ??
          document.querySelector<HTMLElement>('.w1-nvrowbtn'),
        isDetailOpen: () => Boolean(document.querySelector('.w1-notedetail')),
        schedule: (fn) => {
          window.setTimeout(fn, 50)
        }
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [detail])

  const closeDetail = () => {
    if (!detail) return
    const source = detailTitleRef.current
    const target = noteTitleRefs.current.get(detail.id)
    if (!source?.isConnected || !target?.isConnected) {
      setDetail(null)
      return
    }
    const token = returningNoteTransition.start(detail.id)
    const transition = withSharedElementTransition(
      source,
      sharedElementName('note', detail.id),
      () => {
        setReturningNoteId(detail.id)
        setDetail(null)
      }
    )
    const clearReturning = () => {
      if (returningNoteTransition.clear(token)) setReturningNoteId(null)
    }
    if (transition) void transition.finished.finally(clearReturning).catch(() => {})
    else clearReturning()
  }

  const togglePin = (row: NoteListRow) => {
    if (pinningId) return
    setPinningId(row.id)
    setRows((current) => toggleRowPin(current, row.id))
    toggleNotePin(row.id)
    flash(row.pinned ? '已取消置顶' : '已置顶')
  }

  const saveDetail = (patch: NotePatch) => {
    if (!detail) return Promise.resolve(false)
    return saveNoteDetail(detail.id, patch, updateNote, () => {
      if (detailRef.current?.id !== detail.id) return
      closeDetail()
      flash('已保存修改')
    })
  }

  const deleteDetail = () => {
    if (!detail) return
    removeNote(detail.id)
    setDetail(null)
    flash('笔记已删除')
  }

  const makeCard = (text: string) => {
    const card = noteToCard(text)
    if (!card) return
    addLearningItem({
      subject: '笔记',
      title: card.title,
      notes: card.notes,
      source: detail?.tag ?? '',
      ...(detail ? { noteId: detail.id } : {})
    })
    setDetail(null)
    setView('learning')
  }

  const detailContent = detail ? (
    <NoteDetail
      key={detail.id}
      note={detail}
      onSave={saveDetail}
      onDelete={deleteDetail}
      onClose={closeDetail}
      onMakeCard={makeCard}
      onOpenNote={setDetail}
      onHandoff={composeAgent}
      transitioning={openingNoteId === detail.id}
      transitionName={
        openingNoteId === detail.id ? sharedElementName('note', detail.id) : undefined
      }
      titleRef={detailTitleRef}
    />
  ) : null

  return (
    <section className="w1-notesview" aria-label="全部笔记">
      <div className="w1-nvbox">
        <header className="w1-nvhead">
          <div className="w1-nvtitle">
            <div className="w1-date">
              <i>//</i> 笔记库
            </div>
            <h1>
              全部笔记<span>.</span>
            </h1>
          </div>
          <div className="w1-nvheadright">
            <span className="w1-nvcount">
              {noteCountLabel({
                graphOpen,
                mode,
                total,
                visible: rows.length,
                searchLimit: SEARCH_LIMIT
              })}
            </span>
            <div className="w1-nvmodes" role="group" aria-label="笔记显示模式">
              {(
                [
                  { open: false, label: '列表', title: '返回笔记列表' },
                  { open: true, label: '图谱', title: '查看笔记关系图谱' }
                ] as const
              ).map((mode) => (
                <button
                  key={mode.label}
                  className={`w1-nvnew w1-nvgraphbtn w1-nvmode${graphOpen === mode.open ? ' on' : ''}`}
                  type="button"
                  aria-pressed={graphOpen === mode.open}
                  title={mode.title}
                  onClick={() => changeGraphOpen(mode.open)}
                >
                  {graphOpen === mode.open ? (
                    <m.span
                      className="w1-nvmodeselect"
                      layoutId={reduceMotion ? undefined : 'notes-mode-active'}
                      transition={
                        reduceMotion ? { duration: 0 } : { duration: DURATION.ui, ease: EASE_OUT }
                      }
                    />
                  ) : null}
                  <span>{mode.label}</span>
                </button>
              ))}
            </div>
            <button
              className="w1-nvnew"
              type="button"
              title="新建笔记（Ctrl+N）"
              onClick={openQuickNote}
            >
              <PlusIcon width={10} height={10} />
              新建笔记
              <kbd>^N</kbd>
            </button>
          </div>
        </header>

        <AnimatePresence initial={false} mode="popLayout">
          {!graphOpen ? (
            <m.div
              key="list-controls"
              className="w1-nvcontrols"
              variants={controlVariants}
              initial={reduceMotion ? false : 'initial'}
              animate="animate"
              exit={reduceMotion ? undefined : 'exit'}
              transition={{ duration: DURATION.ui, ease: EASE_OUT }}
            >
              <div className="w1-nvsearch">
                <span>&gt;</span>
                <input
                  className="w1-nvinput"
                  value={query}
                  placeholder="搜索笔记内容，支持中文与英文…"
                  aria-label="搜索笔记"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing || event.keyCode === 229) return
                    if (event.key === 'Escape' && query) setQuery('')
                  }}
                />
                {query ? (
                  <button className="w1-nvclear" type="button" onClick={() => setQuery('')}>
                    清空
                  </button>
                ) : (
                  <kbd>Esc</kbd>
                )}
              </div>

              {tags.tags.length > 0 ? (
                <div className="w1-nvtagbar" role="group" aria-label="按标签筛选" ref={tagBarAnim}>
                  <button
                    className={`w1-nvfilter${activeTag === null ? ' on' : ''}`}
                    type="button"
                    aria-pressed={activeTag === null}
                    onClick={() => setActiveTag(null)}
                  >
                    全部 <i>{tags.total}</i>
                  </button>
                  {tags.tags.map((item) => (
                    <button
                      key={item.tag}
                      className={`w1-nvfilter${activeTag === item.tag ? ' on' : ''}`}
                      type="button"
                      aria-pressed={activeTag === item.tag}
                      onClick={() => setActiveTag(activeTag === item.tag ? null : item.tag)}
                    >
                      #{item.tag} <i>{item.count}</i>
                    </button>
                  ))}
                </div>
              ) : null}
            </m.div>
          ) : null}
        </AnimatePresence>

        {error ? (
          <div className="w1-nverror" role="alert">
            <span>{error}</span>
            <button type="button" className="w1-capmini" onClick={retryLoad}>
              重试
            </button>
          </div>
        ) : null}
        {notice ? <div className="w1-nvnotice">{notice}</div> : null}

        <AnimatePresence initial={false} mode="popLayout">
          <m.div
            key={graphOpen ? 'graph' : 'list'}
            className="w1-nvcontent"
            variants={contentVariants}
            initial={reduceMotion ? false : 'initial'}
            animate="animate"
            exit={reduceMotion ? undefined : 'exit'}
            transition={{ duration: DURATION.ui, ease: EASE_OUT }}
          >
            {graphOpen ? (
              <NoteGraphView
                revision={noteRevision}
                onOpenNote={(note) => {
                  changeGraphOpen(false)
                  setDetail(note)
                }}
              />
            ) : (
              <>
                <NoteList
                  rows={rows}
                  loading={loading}
                  mode={mode}
                  resetKey={`${mode}:${query}:${activeTag ?? ''}`}
                  onOpen={openDetail}
                  onTogglePin={togglePin}
                  registerTitle={registerNoteTitle}
                  returningNoteId={returningNoteId}
                  pinningId={pinningId}
                  emptyLabel={noteEmptyLabel(activeTag)}
                  endLabel={noteEndLabel({ hasMore, visible: rows.length, mode, total })}
                />

                {hasMore ? (
                  <NoteListFooter
                    loading={loading}
                    visible={rows.length}
                    total={total}
                    onMore={() => void loadPage(false)}
                  />
                ) : null}
              </>
            )}
          </m.div>
        </AnimatePresence>

        <div className="w1-nvfoot">
          <span>{footer.left}</span>
          <span>{footer.right}</span>
        </div>
      </div>

      {canUseSharedTransition ? <AnimatePresence>{detailContent}</AnimatePresence> : detailContent}
    </section>
  )
}
