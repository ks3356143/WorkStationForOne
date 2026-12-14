import type { NoteRecord, NoteSearchHit } from '@shared/ipc'

export interface NoteListRow {
  id: string
  text: string
  time: string
  tag?: string
  pinned: boolean
  snippet?: string
}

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

/** 没有 preload 桥时的浏览器调试回退：本地模糊匹配，snippet 用正文本身。 */
export function memorySearchRows(notes: NoteRecord[], query: string): NoteListRow[] {
  const needle = query.trim().toLowerCase()
  const hits = notes.filter((note) => note.text.toLowerCase().includes(needle))
  return notesToRows(hits).map((row) => ({ ...row, snippet: row.text }))
}

export function toggleRowPin(rows: NoteListRow[], id: string): NoteListRow[] {
  return rows.map((row) => (row.id === id ? { ...row, pinned: !row.pinned } : row))
}
