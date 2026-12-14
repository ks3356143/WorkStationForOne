export type NoteListMode = 'browse' | 'search'

export function noteCountLabel(state: {
  graphOpen: boolean
  mode: NoteListMode
  total: number
  visible: number
  searchLimit: number
}): string {
  if (state.graphOpen) return '关系图谱'
  if (state.mode === 'search') {
    return `命中 ${state.total}${state.total >= state.searchLimit ? '+' : ''}`
  }
  return `共 ${state.total} 条 · 已载入 ${state.visible}`
}

export function noteEndLabel(state: {
  hasMore: boolean
  visible: number
  mode: NoteListMode
  total: number
}): string | undefined {
  if (state.hasMore || state.visible === 0) return undefined
  return `// END · ${state.mode === 'search' ? '命中' : '共'} ${state.total} 条`
}

export function noteEmptyLabel(activeTag: string | null): string | undefined {
  return activeTag ? `标签 #${activeTag} 下还没有笔记。` : undefined
}

export function noteFooterHints(state: {
  graphOpen: boolean
  mode: NoteListMode
  activeTag: string | null
}): { left: string; right: string } {
  if (state.graphOpen) {
    return { left: '双链来自 [[笔记首行]]', right: '滚轮缩放 · 拖拽平移 · 点击打开笔记' }
  }
  const right =
    state.mode === 'search'
      ? '两字以内自动回退模糊匹配'
      : state.activeTag
        ? `标签 #${state.activeTag} · 置顶优先`
        : '置顶优先 · 按更新时间排序'
  return { left: '本地 SQLite · trigram 全文索引', right }
}
