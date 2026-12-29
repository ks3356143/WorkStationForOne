import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { m } from 'motion/react'
import { dateKey } from '@shared/date-key'
import {
  LEARNING_LIMITS,
  parseLearningCsv,
  type LearningCsvError,
  type LearningCsvRow
} from '@shared/learning-csv'
import { MEM_SUBJECTS } from '@shared/mem-starters'
import type { LearningReviewRecord } from '@shared/ipc'
import {
  deferredNewCount,
  dueQueue,
  estimatedMinutes,
  filterItems,
  learningSubjects
} from '../../lib/learning'
import { LEARNING_NEW_PER_DAY_OPTIONS, describeNewPerDay } from '../../lib/learning-limit'
import { planImport } from '../../lib/learning-import'
import { REVIEW_HISTORY_DAYS } from '../../lib/learning-stats'
import { replaceLearning } from '../../lib/learning-persistence'
import { DURATION, EASE_OUT } from '../../lib/motion'
import { useNow } from '../../lib/useNow'
import { useWorkstation } from '../../store/useWorkstation'
import { PlusIcon } from '../Glyphs'
import { LearningItemRow } from './LearningItemRow'
import { useListAnimate } from '../../lib/use-list-animate'
import { LearningStatsModal } from './LearningStatsModal'
import { NewCardForm } from './NewCardForm'
import { StudyTutorPanel } from './StudyTutorPanel'
import type { StudyTutorContext } from '@shared/ipc'
import { StatePlaceholder } from '../StatePlaceholder'

interface LearningLibraryProps {
  onStartReview: () => void
}

export function LearningLibrary({ onStartReview }: LearningLibraryProps) {
  const items = useWorkstation((state) => state.learningItems)
  const pendingCreateIds = useWorkstation((state) => state.pendingCreateIds)
  const learningReady = useWorkstation((state) => state.learningReady)
  const learningNewPerDay = useWorkstation((state) => state.learningNewPerDay)
  const learningNewIntroduced = useWorkstation((state) => state.learningNewIntroduced)
  const setLearningNewPerDay = useWorkstation((state) => state.setLearningNewPerDay)
  const scope = useWorkstation((state) => state.learningScope)
  const setScope = useWorkstation((state) => state.setLearningScope)
  const addItem = useWorkstation((state) => state.addLearningItem)
  const updateItem = useWorkstation((state) => state.updateLearningItem)
  const removeItem = useWorkstation((state) => state.removeLearningItem)
  const now = useNow(60_000)
  const today = dateKey(now)
  const api = typeof window === 'undefined' ? undefined : window.ws?.learning
  const fileRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [jumpId, setJumpId] = useState<string | null>(null)
  const jumpBusy = useRef(false)
  const learningJumpId = useWorkstation((state) => state.learningJumpId)
  const clearLearningJump = useWorkstation((state) => state.clearLearningJump)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [statsOpen, setStatsOpen] = useState(false)
  const [tutorOpen, setTutorOpen] = useState(false)
  const [tutorContext, setTutorContext] = useState<StudyTutorContext>({ mode: 'free' })
  const [reviewHistory, setReviewHistory] = useState<LearningReviewRecord[]>([])
  const [preview, setPreview] = useState<{
    fileName: string
    rows: LearningCsvRow[]
    errors: LearningCsvError[]
    duplicates: number
  } | null>(null)

  const active = items.filter((item) => item.active)
  const dueCount = dueQueue(items, today, {
    perDay: learningNewPerDay,
    introducedToday: learningNewIntroduced
  }).length
  const deferredNew = deferredNewCount(items, today, {
    perDay: learningNewPerDay,
    introducedToday: learningNewIntroduced
  })
  const inactiveCount = items.length - active.length
  const subjectDue = learningSubjects(items)
  const subjects = subjectDue.map((entry) => entry.subject)
  const cardListAnim = useListAnimate<HTMLDivElement>()
  // MEM 四项始终排在前面，现有科目（含历史互联网卡）继续保留、可继续选。
  const subjectOptions = [...new Set([...MEM_SUBJECTS, ...subjects])]
  const subjectCounts = new Map(subjectDue.map((entry) => [entry.subject, entry.count]))
  const visible = filterItems(items, scope, query)
  const searching = query.trim().length > 0

  // biome-ignore lint/correctness/useExhaustiveDependencies: scope/query 变化时收起展开项
  useEffect(() => {
    if (jumpBusy.current) return
    setExpandedId(null)
  }, [scope, query])

  // 全局搜索命中学习卡：清空筛选、展开卡片、滚到视野并高亮 1.8 秒
  useEffect(() => {
    if (!learningJumpId) return
    jumpBusy.current = true
    setQuery('')
    setExpandedId(learningJumpId)
    setJumpId(learningJumpId)
    clearLearningJump()
    const frame = requestAnimationFrame(() => {
      document.getElementById(`learn-item-${learningJumpId}`)?.scrollIntoView({ block: 'center' })
    })
    const timer = window.setTimeout(() => {
      jumpBusy.current = false
      setJumpId(null)
    }, 1800)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [learningJumpId, clearLearningJump])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!preview) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [preview])

  useEffect(() => {
    if (!statsOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setStatsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [statsOpen])

  useEffect(() => {
    if (!statsOpen) return
    let cancelled = false
    if (!api) {
      setReviewHistory([])
      return
    }
    void api
      .reviewHistory(REVIEW_HISTORY_DAYS)
      .then((rows) => {
        if (!cancelled) setReviewHistory(rows)
      })
      .catch((error) => {
        console.error('[learning] 读取复习历史失败', error)
        if (!cancelled) setReviewHistory([])
      })
    return () => {
      cancelled = true
    }
  }, [api, statsOpen])

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > LEARNING_LIMITS.maxBytes) {
      setNotice(`文件超过 ${LEARNING_LIMITS.maxBytes / 1024 / 1024}MB`)
      return
    }
    try {
      const parsed = parseLearningCsv(await file.text())
      const plan = planImport(parsed.rows, items)
      setPreview({
        fileName: file.name,
        rows: plan.rows,
        errors: parsed.errors,
        duplicates: plan.duplicates
      })
    } catch (error) {
      console.error('[learning] 读取 CSV 失败', error)
      setNotice('读取 CSV 失败')
    }
  }

  const confirmImport = async () => {
    if (!preview || !api) return
    try {
      const result = await api.createMany(preview.rows.map((row) => row.draft))
      replaceLearning(await api.list())
      const duplicates = preview.duplicates + result.skipped
      const errors = preview.errors.length + result.errors.length
      setNotice(
        [
          `已导入 ${result.created.length} 张`,
          duplicates > 0 ? `跳过重复 ${duplicates}` : '',
          errors > 0 ? `跳过错误 ${errors}` : ''
        ]
          .filter(Boolean)
          .join(' · ')
      )
      setPreview(null)
    } catch (error) {
      console.error('[learning] 导入失败', error)
      setNotice('导入失败，未写入任何卡片')
    }
  }

  const exportCards = async () => {
    if (!api) return
    const subject = scope.kind === 'subject' ? scope.subject : undefined
    try {
      const result = await api.exportCards(subject)
      if (result.canceled) return
      if (!result.count) {
        setNotice('没有可导出的卡片')
        return
      }
      const name = result.path?.split(/[\\/]/).pop() ?? 'CSV'
      setNotice(`已导出 ${result.count} 张 · ${name}`)
    } catch (error) {
      console.error('[learning] 导出失败', error)
      setNotice('导出失败')
    }
  }

  const title =
    scope.kind === 'inactive' ? '已停用' : scope.kind === 'subject' ? scope.subject : '全部卡片'

  return (
    <section
      className={`w1-workspace w1-learn${tutorOpen ? ' tutor-open' : ''}`}
      aria-label="学习工作区"
    >
      <aside className="w1-todorail w1-learnrail" aria-label="科目">
        <div className="w1-todorailhead">
          <span className="w1-eyebrow">// 科目</span>
          <button
            className="w1-todonew"
            type="button"
            onClick={() => {
              setQuery('')
              setCreating(true)
            }}
          >
            <PlusIcon width={10} height={10} />
            新建
          </button>
        </div>

        <div className="w1-todonav" role="group" aria-label="卡片范围">
          <button
            type="button"
            className={`w1-todorow${scope.kind === 'all' ? ' on' : ''}`}
            aria-pressed={scope.kind === 'all'}
            onClick={() => {
              setQuery('')
              setScope({ kind: 'all' })
            }}
          >
            <span className="w1-todokey">01</span>
            <span className="w1-todolabel">全部</span>
            <span className="w1-todocount">{active.length}</span>
          </button>

          {subjects.map((subject, index) => {
            const current = scope.kind === 'subject' && scope.subject === subject
            const count = subjectCounts.get(subject) ?? 0
            return (
              <button
                key={subject}
                type="button"
                className={`w1-todorow${current ? ' on' : ''}`}
                aria-pressed={current}
                onClick={() => {
                  setQuery('')
                  setScope({ kind: 'subject', subject })
                }}
              >
                <span className="w1-todokey">{String(index + 2).padStart(2, '0')}</span>
                <span className="w1-todolabel">{subject}</span>
                <span className="w1-todocount">{count}</span>
              </button>
            )
          })}

          <button
            type="button"
            className={`w1-todorow${scope.kind === 'inactive' ? ' on' : ''}`}
            aria-pressed={scope.kind === 'inactive'}
            onClick={() => {
              setQuery('')
              setScope({ kind: 'inactive' })
            }}
          >
            <span className="w1-todokey">—</span>
            <span className="w1-todolabel">已停用</span>
            <span className="w1-todocount">{inactiveCount}</span>
          </button>
        </div>

        <div className="w1-todorailfoot">
          <kbd>{dueCount}</kbd>
          <span>{dueCount > 0 ? '张今天到期' : '今天没有到期'}</span>
        </div>
      </aside>

      <div className="w1-todomain w1-learnmain">
        <header className="w1-todohead">
          <div>
            <div className="w1-date">
              <i>//</i> 学习
            </div>
            <h1 className="w1-todotitle">
              {title}
              <span>.</span>
            </h1>
            <div className="w1-todosub">
              {searching ? (
                <>
                  搜索 <b>{visible.length}</b> 张
                </>
              ) : (
                <>
                  <span className="w1-subtag">到期</span>
                  <b>{dueCount}</b> 张 · 本轮约 <b>{estimatedMinutes(dueCount)}</b> 分钟
                  <label className="w1-lnewlimit">
                    <span>每日新卡</span>
                    <select
                      aria-label="每日新卡上限"
                      value={learningNewPerDay}
                      onChange={(event) => setLearningNewPerDay(Number(event.target.value))}
                    >
                      {LEARNING_NEW_PER_DAY_OPTIONS.map((value) => (
                        <option key={value} value={value}>
                          {describeNewPerDay(value)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {learningNewPerDay > 0 && learningNewIntroduced > 0 ? (
                    <span className="w1-lnewdefer">
                      · 今日 {Math.min(learningNewIntroduced, learningNewPerDay)}/
                      {learningNewPerDay}
                    </span>
                  ) : null}
                  {deferredNew > 0 ? (
                    <span className="w1-lnewdefer">· {deferredNew} 张留到明天</span>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <div className="w1-learnacts">
            <div className="w1-learnactionrow">
              <button
                type="button"
                className={`w1-lfilebtn w1-ltutortoggle${tutorOpen ? ' on' : ''}`}
                aria-expanded={tutorOpen}
                onClick={() => {
                  setTutorOpen((open) => !open)
                  setTutorContext(
                    scope.kind === 'subject'
                      ? { mode: 'subject', subject: scope.subject }
                      : { mode: 'free' }
                  )
                }}
              >
                学习助手
              </button>
              <button className="w1-lrevbtn" type="button" onClick={onStartReview}>
                开始复习{' '}
                <span>{dueCount > 0 ? `约 ${estimatedMinutes(dueCount)} 分钟` : '今天已清空'}</span>
              </button>
              <button
                className="w1-lfilebtn"
                type="button"
                title="查看未来 7 天负载与记忆保持率"
                onClick={() => setStatsOpen(true)}
              >
                统计
              </button>
              <input
                ref={fileRef}
                id="learn-import-file"
                className="w1-limportfile"
                type="file"
                accept=".csv,text/csv"
                aria-label="选择 CSV 文件"
                onChange={pickFile}
              />
              <button
                className="w1-lfilebtn"
                type="button"
                disabled={!api}
                title="从 CSV 导入卡片"
                onClick={() => fileRef.current?.click()}
              >
                导入
              </button>
              <button
                className="w1-lfilebtn"
                type="button"
                disabled={!api}
                title="把当前科目导出为 CSV"
                onClick={() => void exportCards()}
              >
                导出
              </button>
            </div>
            <div className="w1-todosearch">
              <span aria-hidden="true">&gt;</span>
              <input
                value={query}
                placeholder="搜索正面、来源与背面…"
                aria-label="搜索卡片"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return
                  if (event.key === 'Escape' && query) {
                    event.preventDefault()
                    setQuery('')
                  }
                }}
              />
              {query ? (
                <button type="button" onClick={() => setQuery('')} aria-label="清空卡片搜索">
                  清空
                </button>
              ) : null}
            </div>
          </div>
        </header>

        {notice ? <div className="w1-lnotice">{notice}</div> : null}

        <div className="w1-todoscroll w1-learnscroll">
          {creating ? (
            <NewCardForm
              subjects={subjectOptions}
              today={today}
              onSubmit={(draft) => {
                addItem(draft)
                setCreating(false)
              }}
              onCancel={() => setCreating(false)}
            />
          ) : null}

          <div role="list" aria-label={title} ref={cardListAnim}>
            {visible.map((item) => (
              <LearningItemRow
                key={item.id}
                item={item}
                today={today}
                subjects={subjectOptions}
                expanded={expandedId === item.id}
                pending={pendingCreateIds.has(item.id)}
                jump={jumpId === item.id}
                onExpand={() => setExpandedId((current) => (current === item.id ? null : item.id))}
                onSave={(patch) => {
                  updateItem(item.id, patch)
                  setExpandedId(null)
                }}
                onDelete={() => {
                  removeItem(item.id)
                  setExpandedId(null)
                  setNotice('卡片已删除')
                }}
                onCollapse={() => setExpandedId(null)}
                onAskTutor={
                  item.active
                    ? () => {
                        setTutorContext({ mode: 'card', cardTitle: item.title })
                        setTutorOpen(true)
                      }
                    : undefined
                }
              />
            ))}
          </div>

          {!learningReady && !creating ? (
            <StatePlaceholder kind="loading" rows={4} />
          ) : visible.length === 0 && !creating ? (
            <div className="w1-todoempty">
              <b>
                {searching
                  ? '没有匹配的卡片。'
                  : scope.kind === 'inactive'
                    ? '没有停用的卡片。'
                    : '先建一张卡，明天就能开始复习。'}
              </b>
              <span>
                {searching ? '换个关键词，或清空搜索。' : '点左上角「新建」写下第一张卡。'}
              </span>
            </div>
          ) : (
            <div className="w1-todoend">
              <span>// END</span>
              <b>
                {visible.length} 张{dueCount > 0 ? ` · ${dueCount} 张今天到期` : ''}
              </b>
            </div>
          )}
        </div>
      </div>

      {preview ? (
        <m.div
          className="w1-modalbackdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreview(null)
          }}
        >
          <m.div
            className="w1-modal w1-limport"
            role="dialog"
            aria-modal="true"
            aria-label="导入学习卡片"
            tabIndex={-1}
            initial={{ opacity: 0, transform: 'translateY(12px)' }}
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            transition={{ duration: DURATION.modal, ease: EASE_OUT }}
          >
            <div className="w1-modalhead">
              <span className="w1-eyebrow">// 导入 · {preview.fileName}</span>
              <button
                className="w1-modalx"
                type="button"
                aria-label="关闭"
                onClick={() => setPreview(null)}
              >
                ×
              </button>
            </div>
            <div className="w1-modaltitle">导入学习卡片。</div>
            <div className="w1-limportstats">
              <span>
                可导入 <b>{preview.rows.length}</b> 张
              </span>
              <span>
                重复 <b>{preview.duplicates}</b>
              </span>
              <span className={preview.errors.length > 0 ? 'bad' : ''}>
                错误 <b>{preview.errors.length}</b>
              </span>
            </div>
            <div className="w1-limportlist">
              {preview.rows.slice(0, 8).map((row) => (
                <div
                  key={`${row.line}-${row.draft.subject}-${row.draft.title}`}
                  className="w1-limportrow"
                >
                  <span>{row.draft.subject}</span>
                  <b>{row.draft.title}</b>
                  {row.draft.kind === 'cloze' ? <em>挖空</em> : null}
                </div>
              ))}
              {preview.errors.slice(0, 5).map((error) => (
                <div key={`${error.line}-${error.message}`} className="w1-limporterr">
                  第 {error.line} 行：{error.message}
                </div>
              ))}
            </div>
            <p className="w1-limportnote">
              导入的卡片都是新卡、今天到期；重复与错误行会跳过，不覆盖已有卡片。
            </p>
            <div className="w1-modalacts">
              <button className="w1-pb" type="button" onClick={() => setPreview(null)}>
                取消
              </button>
              <button
                className="w1-pb pri"
                type="button"
                disabled={preview.rows.length === 0}
                onClick={() => void confirmImport()}
              >
                导入 {preview.rows.length} 张
              </button>
            </div>
          </m.div>
        </m.div>
      ) : null}

      {statsOpen ? (
        <LearningStatsModal
          items={items}
          reviewHistory={reviewHistory}
          today={today}
          todayQueue={dueCount}
          deferredNew={deferredNew}
          onClose={() => setStatsOpen(false)}
        />
      ) : null}

      {tutorOpen ? (
        <StudyTutorPanel
          context={tutorContext}
          subjects={subjectOptions}
          onContextChange={setTutorContext}
          onClose={() => setTutorOpen(false)}
        />
      ) : null}
    </section>
  )
}
