import type { SearchSequence } from './note-search'

export function hasReplacementNoteDetail(
  previous: Element | null,
  root: ParentNode = document
): boolean {
  if (!previous) return false
  return Array.from(root.querySelectorAll('.w1-notedetail')).some((node) => node !== previous)
}

/** 详情关闭后把焦点还给指定笔记行；新发起的焦点恢复会作废旧轮询，避免迟到的重试抢焦点。 */
export function scheduleNoteRowFocus(options: {
  noteId: string
  sequence: SearchSequence
  findRow: (noteId: string) => HTMLElement | null
  isDetailOpen: () => boolean
  schedule: (fn: () => void) => void
  maxAttempts?: number
}): void {
  const { noteId, sequence, findRow, isDetailOpen, schedule, maxAttempts = 20 } = options
  const token = sequence.next()
  let attempts = 0
  const run = () => {
    if (!sequence.isCurrent(token)) return
    const row = findRow(noteId)
    if (row && !isDetailOpen()) {
      row.focus()
      return
    }
    attempts += 1
    if (attempts < maxAttempts) schedule(run)
  }
  run()
}
