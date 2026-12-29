import type { SearchSequence } from './note-search'

export function hasReplacementNoteDetail(
  previous: Element | null,
  root: ParentNode = document
): boolean {
  if (!previous) return false
  return Array.from(root.querySelectorAll('.w1-notedetail')).some((node) => node !== previous)
}

/** 详情关闭后把焦点还给指定行（行不存在时由 findRow 回退）；新发起请求作废上一轮重试。 */
export function scheduleNoteRowFocus(options: {
  noteId: string
  sequence: SearchSequence
  findRow: (noteId: string) => HTMLElement | null
  isDetailOpen: () => boolean
  schedule: (fn: () => void) => void
  maxAttempts?: number
}): void {
  const { noteId, sequence, findRow, isDetailOpen, schedule, maxAttempts = 40 } = options
  const token = sequence.next()
  let attempts = 0
  const run = () => {
    if (!sequence.isCurrent(token)) return
    if (!isDetailOpen()) {
      const row = findRow(noteId)
      if (row) {
        row.focus()
        return
      }
    }
    attempts += 1
    if (attempts < maxAttempts) schedule(run)
  }
  run()
}
