import type { TaskDraft } from '@shared/ipc'
import { dateKey } from '@shared/date-key'
import { parseTaskInput } from './todo-parser'

export const MAX_EXTRACT_TASKS = 50

export interface ExtractedTaskItem {
  key: string
  draft: TaskDraft
  source: string
}

/** 去掉围栏代码块与行内代码内容，避免把代码里的列表符号误当待办。 */
function stripCode(markdown: string): string {
  const withoutFence = markdown.replace(
    /^[ \t]*(`{3,}|~{3,})[^\n]*\r?\n[\s\S]*?^[ \t]*\1[ \t]*(?:\r?\n|$)/gm,
    '\n'
  )
  return withoutFence.replace(/`[^`\n]*`/g, '')
}

function cleanTitleText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 从回复正文提取未完成的待办 / 列表 / 编号条目，并用快速添加语法解析日期、时间、优先级、清单。 */
export function extractTaskItems(text: string, today: string = dateKey()): ExtractedTaskItem[] {
  const lines = stripCode(text).split('\n')
  const items: ExtractedTaskItem[] = []
  for (const line of lines) {
    if (items.length >= MAX_EXTRACT_TASKS) break
    const trimmed = line.trim()
    if (
      !trimmed.startsWith('-') &&
      !trimmed.startsWith('*') &&
      !trimmed.startsWith('+') &&
      !/^\d/.test(trimmed)
    ) {
      continue
    }
    // 已勾选的 [x] / [X] 是已完成事项，不再建成新待办
    if (/^[-*+]\s+\[[xX]\]\s*/.test(trimmed)) continue
    const bullet = /^(?:[-*+]\s+(?:\[ \]\s*)?|\d{1,3}(?:、\s*|[.)）．]\s+))(.+)$/.exec(trimmed)
    if (!bullet) continue
    const rawBody = cleanTitleText(bullet[1])
    if (!rawBody) continue
    const parsed = parseTaskInput(rawBody, today, { conservative: true })
    if (!parsed.title) continue
    const draft: TaskDraft = {
      title: parsed.title.slice(0, 200),
      ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
      ...(parsed.time ? { time: parsed.time } : {}),
      ...(parsed.priority ? { priority: parsed.priority } : {}),
      ...(parsed.list ? { list: parsed.list } : {})
    }
    items.push({ key: `task-${items.length}`, draft, source: rawBody })
  }
  return items
}

/** 解析出至少 2 个可建条目时才弹批量勾选面板；0 或 1 条沿用一键建单任务。 */
export function shouldOpenExtractSheet(text: string, today: string = dateKey()): boolean {
  return extractTaskItems(text, today).length >= 2
}
