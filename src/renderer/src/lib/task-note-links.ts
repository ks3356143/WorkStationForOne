import { noteLinkName } from '@shared/note-links'
import { linkTrigger, type LinkTrigger } from './note-link-input'

export const MAX_NOTE_LINKS = 12
const MAX_TITLE_LENGTH = 200

/** 提取备注里的 `[[笔记标题]]`：跨行、未闭合与空标记都不算，去重并保留首次出现顺序。 */
export function parseNoteLinkTitles(text: string): string[] {
  const titles: string[] = []
  const seen = new Set<string>()
  const pattern = /\[\[([^[\]\n]{1,500})\]\]/g
  for (const match of text.matchAll(pattern)) {
    const title = Array.from(match[1].trim()).slice(0, MAX_TITLE_LENGTH).join('')
    if (!title || seen.has(title)) continue
    seen.add(title)
    titles.push(title)
    if (titles.length >= MAX_NOTE_LINKS) break
  }
  return titles
}

export interface NoteLinkCandidate {
  id: string
  text: string
  time: string
  tag?: string
  pinned?: boolean
}

export type NoteLinkMatch =
  | { status: 'ok'; note: NoteLinkCandidate }
  | { status: 'ambiguous'; matches: NoteLinkCandidate[] }
  | { status: 'missing' }

function firstLine(text: string): string {
  return noteLinkName(text)
}

/** 只认链接名（第一个非空行、剥方括号）与标记完全相等的笔记：唯一命中给 ok，多篇同名给 ambiguous，其余视为未命中。 */
export function pickExactNoteMatch(
  hits: readonly NoteLinkCandidate[],
  title: string
): NoteLinkMatch {
  const wanted = noteLinkName(title) || title.trim()
  if (!wanted) return { status: 'missing' }
  const matches = hits.filter((hit) => firstLine(hit.text) === wanted)
  if (matches.length === 1) return { status: 'ok', note: matches[0] }
  if (matches.length > 1) return { status: 'ambiguous', matches }
  return { status: 'missing' }
}

/** 光标移动时同步 `[[` 触发区间：若光标移出原触发片段（跨行、跨过闭合标记或移到 `[[` 前），返回 null 关闭候选。 */
export function resolveActiveLinkTrigger(
  text: string,
  selectionStart: number,
  active: { trigger: LinkTrigger; caret: number } | null
): { trigger: LinkTrigger; caret: number } | null {
  if (!active) return null
  const nextTrigger = linkTrigger(text, selectionStart)
  if (!nextTrigger || nextTrigger.start !== active.trigger.start) return null
  return { trigger: nextTrigger, caret: selectionStart }
}
