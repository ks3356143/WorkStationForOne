import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import type { NotePatch, NoteRecord, NoteSearchHit, NoteTags } from '../../../shared/ipc'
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
  createSharedTransitionTracker,
  sharedElementName,
  sharedTransitionAvailable,
  type SharedTransitionTracker,
  withSharedElementTransition
} from '../lib/shared-element'
import { PlusIcon } from './Glyphs'
import { NoteDetail, type NoteDetailValue } from './NoteDetail'
import { NoteGraphView } from './note-graph/NoteGraphView'
import { NoteList, NoteListFooter, type NoteListRow } from './NoteList'

type Mode = 'browse' | 'search'

const PAGE_SIZE = 60
const SEARCH_LIMIT = 60

export function notesToRows(notes: NoteRecord[]): NoteListRow[] {
  return notes.map((note) => ({
    id: note.id,
    text: note.text,
    time: note.time,
    tag: note.tag,
    pinned: note.pinned === true
  }))
}

export function hitsToRows(hits: NoteSearchHit[]): NoteListRow[] {
  return hits.map((hit) => ({
    id: hit.id,
    text: hit.text,
    time: hit.time,
    tag: hit.tag,
    pinned: hit.pinned === true,
    snippet: hit.snippet
  }))
}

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
  const [mode, setMode] = useState<Mode>('browse')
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
  const searchSeq = useRef(0)
  const revisionRef = useRef(noteRevision)
  const noticeTimer = useRef<number | null>(null)
  // 用 ref 而不是 state 做互斥：清空搜索时要在同一次提交里取消在途加载，
  // 闭包里的 loading 永远是旧值，会把 loadPage 挡在门外并卡住载入态。
  const loadingRef = useRef(false)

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
      if (!api || loadingRef.current) return
      loadingRef.current = true
      setLoading(true)
      setError(null)
      try {
        const offset = reset ? 0 : offsetRef.current
        const page = await api.page(offset, PAGE_SIZE, activeTag ?? undefined)
        offsetRef.current = offset + page.items.length
        setRows((current) =>
          reset ? notesToRows(page.items) : [...current, ...notesToRows(page.items)]
        )
        setTotal(page.total)
        setMode('browse')
      } catch (cause) {
        console.error('[notes] 读取失败', cause)
        setError('读取笔记失败')
      } finally {
        loadingRef.current = false
        setLoading(false)
      }
    },
    [api, activeTag]
  )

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: api 与 loadPage 在挂载后不变，只在挂载时拉第一页
  useEffect(() => {
    if (!api) return
    void loadPage(true)
  }, [])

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
    const trimmed = query.trim()

    if (!trimmed) {
      // 清空查询同时作废在途搜索，否则迟到的搜索结果会盖掉浏览列表。
      searchSeq.current += 1
      loadingRef.current = false
      if (api) void loadPage(true)
      else {
        setRows(notesToRows(memoryNotes))
        setTotal(memoryNotes.length)
        setMode('browse')
      }
      return
    }

    if (!api) {
      const needle = trimmed.toLowerCase()
      const hits = memoryNotes.filter((note) => note.text.toLowerCase().includes(needle))
      const rowsFromMemory = notesToRows(hits).map((row) => ({ ...row, snippet: row.text }))
      setRows(rowsFromMemory)
      setTotal(rowsFromMemory.length)
      setMode('search')
      return
    }

    const seq = ++searchSeq.current
    loadingRef.current = true
    setLoading(true)
    setError(null)
    const timer = window.setTimeout(() => {
      void api
        .search(trimmed, SEARCH_LIMIT, activeTag ?? undefined)
        .then((hits) => {
          if (seq !== searchSeq.current) return
          setRows(hitsToRows(hits))
          setTotal(hits.length)
          setMode('search')
        })
        .catch((cause) => {
          if (seq !== searchSeq.current) return
          console.error('[notes] 搜索失败', cause)
          setError('搜索失败')
        })
        .finally(() => {
          if (seq === searchSeq.current) {
            loadingRef.current = false
            setLoading(false)
          }
        })
    }, 160)

    return () => {
      window.clearTimeout(timer)
      // 被取消的搜索要自己收掉载入态与互斥标记，否则页面会一直停在「载入中」。
      if (seq === searchSeq.current) {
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

  const focusNoteRow = (noteId: string) => {
    let attempts = 0
    const focus = () => {
      const row = document.querySelector<HTMLElement>(
        `.w1-nvrowbtn[data-note-id="${CSS.escape(noteId)}"]`
      )
      if (row && !document.querySelector('.w1-notedetail')) {
        row.focus()
        return
      }
      attempts += 1
      if (attempts < 20) window.setTimeout(focus, 50)
    }
    requestAnimationFrame(focus)
  }

  const closeDetail = () => {
    if (!detail) return
    const source = detailTitleRef.current
    const target = noteTitleRefs.current.get(detail.id)
    if (!source?.isConnected || !target?.isConnected) {
      setDetail(null)
      focusNoteRow(detail.id)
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
      if (returningNoteTransition.clear(token)) {
        setReturningNoteId(null)
        focusNoteRow(detail.id)
      }
    }
    if (transition) void transition.finished.finally(clearReturning).catch(() => {})
    else clearReturning()
  }

  const togglePin = (row: NoteListRow) => {
    if (pinningId) return
    setPinningId(row.id)
    setRows((current) =>
      current.map((item) => (item.id === row.id ? { ...item, pinned: !item.pinned } : item))
    )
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
              {graphOpen
                ? '关系图谱'
                : mode === 'search'
                  ? `命中 ${total}${total >= SEARCH_LIMIT ? '+' : ''}`
                  : `共 ${total} 条 · 已载入 ${rows.length}`}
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

        {error ? <div className="w1-nverror">{error}</div> : null}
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
                  emptyLabel={activeTag ? `标签 #${activeTag} 下还没有笔记。` : undefined}
                  endLabel={
                    !hasMore && rows.length > 0
                      ? `// END · ${mode === 'search' ? '命中' : '共'} ${total} 条`
                      : undefined
                  }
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
          <span>{graphOpen ? '双链来自 [[笔记首行]]' : '本地 SQLite · trigram 全文索引'}</span>
          <span>
            {graphOpen
              ? '滚轮缩放 · 拖拽平移 · 点击打开笔记'
              : mode === 'search'
                ? '两字以内自动回退模糊匹配'
                : activeTag
                  ? `标签 #${activeTag} · 置顶优先`
                  : '置顶优先 · 按更新时间排序'}
          </span>
        </div>
      </div>

      {canUseSharedTransition ? <AnimatePresence>{detailContent}</AnimatePresence> : detailContent}
    </section>
  )
}
