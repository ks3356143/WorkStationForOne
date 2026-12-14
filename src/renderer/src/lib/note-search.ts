export type NoteSearchPlan =
  | { kind: 'browse' }
  | { kind: 'memory'; query: string }
  | { kind: 'remote'; query: string }

/** 空查询回浏览列表；没有 preload 桥只能本地模糊匹配；有桥走远端全文搜索。 */
export function planNoteSearch(query: string, hasBridge: boolean): NoteSearchPlan {
  const trimmed = query.trim()
  if (!trimmed) return { kind: 'browse' }
  return hasBridge ? { kind: 'remote', query: trimmed } : { kind: 'memory', query: trimmed }
}

export interface SearchSequence {
  next(): number
  invalidate(): void
  isCurrent(token: number): boolean
}

/** 搜索代次：清空查询或发新搜索都会作废在途结果，迟到回调必须被丢弃。 */
export function createSearchSequence(): SearchSequence {
  let current = 0
  return {
    next() {
      current += 1
      return current
    },
    invalidate() {
      current += 1
    },
    isCurrent(token) {
      return token === current
    }
  }
}
