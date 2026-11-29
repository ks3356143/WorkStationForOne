import { ipcMain } from 'electron'
import { assertNotEmpty, assertRecord, assertText } from '../validate'
import type { NoteRepository } from '../db/notes'
import type { NotePatch, NoteRecord } from '../../shared/ipc'
import { IPC_CHANNELS } from '../../shared/ipc'

const MAX_NOTE_TEXT = 4000
const MAX_NOTE_TAG = 40
const MAX_NOTES_BOOTSTRAP = 1000

function assertNote(value: unknown): NoteRecord {
  const note = assertRecord(value, '笔记')
  if (typeof note.id !== 'string' || note.id.length === 0) throw new TypeError('笔记 id 无效')
  if (typeof note.text !== 'string' || note.text.length === 0) throw new TypeError('笔记正文无效')
  const text = assertText(note.text, '笔记正文', MAX_NOTE_TEXT)
  if (typeof note.time !== 'string') throw new TypeError('笔记时间无效')
  const tag = note.tag === undefined ? undefined : assertText(note.tag, '笔记标签', MAX_NOTE_TAG)
  if (note.pinned !== undefined && typeof note.pinned !== 'boolean')
    throw new TypeError('置顶状态无效')
  return {
    id: note.id,
    text,
    time: note.time,
    tag,
    pinned: note.pinned
  }
}

function assertPageArgs(offset: unknown, limit: unknown): { offset: number; limit: number } {
  if (typeof offset !== 'number' || !Number.isFinite(offset)) throw new TypeError('偏移量无效')
  if (typeof limit !== 'number' || !Number.isFinite(limit)) throw new TypeError('每页数量无效')
  return { offset, limit }
}

function assertNoteId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new TypeError('笔记 id 无效')
  return value
}

function assertNoteTag(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw new TypeError('笔记标签无效')
  const tag = value.trim()
  if (tag.length > MAX_NOTE_TAG) throw new TypeError('笔记标签过长')
  return tag || undefined
}

function assertTitlesArgs(
  query: unknown,
  limit: unknown,
  excludeId: unknown
): { query: string; limit: number; excludeId?: string } {
  if (typeof query !== 'string') throw new TypeError('查询必须是字符串')
  if (typeof limit !== 'number' || !Number.isFinite(limit)) throw new TypeError('结果数量无效')
  if (excludeId !== undefined && (typeof excludeId !== 'string' || excludeId.length === 0)) {
    throw new TypeError('排除的笔记 id 无效')
  }
  return {
    query: query.trim(),
    limit: Math.min(Math.max(1, Math.trunc(limit)), 50),
    ...(excludeId === undefined ? {} : { excludeId })
  }
}

export function assertNotePatch(value: unknown): NotePatch {
  if (typeof value !== 'object' || value === null) throw new TypeError('笔记补丁必须是对象')
  const patch = value as Record<string, unknown>
  const result: NotePatch = {}

  if (patch.text !== undefined) {
    if (typeof patch.text !== 'string') throw new TypeError('笔记正文无效')
    const text = patch.text.trim()
    if (text.length === 0) throw new TypeError('笔记正文无效')
    if (text.length > MAX_NOTE_TEXT) throw new TypeError('笔记正文过长')
    result.text = text
  }
  if (patch.tag !== undefined) {
    if (typeof patch.tag !== 'string') throw new TypeError('笔记标签无效')
    if (patch.tag.trim().length > MAX_NOTE_TAG) throw new TypeError('笔记标签过长')
    // 空串是「清除标签」的显式指令，不能当成 undefined 丢掉
    result.tag = patch.tag.trim()
  }
  if (patch.pinned !== undefined) {
    if (typeof patch.pinned !== 'boolean') throw new TypeError('置顶状态无效')
    result.pinned = patch.pinned
  }

  return assertNotEmpty(result, '笔记补丁')
}

export const noteValidators = {
  assertNote,
  assertPageArgs,
  assertNotePatch,
  assertNoteId,
  assertNoteTag,
  assertTitlesArgs
}

export function registerNoteHandlers(repository: NoteRepository): void {
  ipcMain.handle(IPC_CHANNELS.notesBootstrap, (_event, value: unknown) => {
    if (!Array.isArray(value) || value.length > MAX_NOTES_BOOTSTRAP) {
      throw new TypeError(`笔记引导数据必须是数组，且最多 ${MAX_NOTES_BOOTSTRAP} 条`)
    }
    repository.bootstrap(value.map(assertNote))
  })

  ipcMain.handle(
    IPC_CHANNELS.notesPage,
    (_event, offset: unknown, limit: unknown, tag: unknown) => {
      const args = assertPageArgs(offset, limit)
      return repository.page(args.offset, args.limit, assertNoteTag(tag))
    }
  )

  ipcMain.handle(
    IPC_CHANNELS.notesSearch,
    (_event, query: unknown, limit: unknown, tag: unknown) => {
      if (typeof query !== 'string') throw new TypeError('查询必须是字符串')
      if (typeof limit !== 'number' || !Number.isFinite(limit)) throw new TypeError('结果数量无效')
      return repository.search(query, limit, assertNoteTag(tag))
    }
  )

  ipcMain.handle(IPC_CHANNELS.notesTags, () => repository.tags())

  ipcMain.handle(IPC_CHANNELS.notesCreate, (_event, text: unknown, tag: unknown) => {
    const body = assertText(text, '笔记正文', MAX_NOTE_TEXT).trim()
    if (!body) throw new TypeError('笔记正文无效')
    const noteTag = tag === undefined ? undefined : assertText(tag, '笔记标签', MAX_NOTE_TAG).trim()
    return repository.create(body, noteTag || undefined)
  })

  ipcMain.handle(IPC_CHANNELS.notesTogglePin, (_event, id: unknown) => {
    repository.togglePin(assertNoteId(id))
  })

  ipcMain.handle(IPC_CHANNELS.notesUpdate, (_event, id: unknown, patch: unknown) =>
    repository.update(assertNoteId(id), assertNotePatch(patch))
  )

  ipcMain.handle(IPC_CHANNELS.notesRemove, (_event, id: unknown) =>
    repository.remove(assertNoteId(id))
  )

  ipcMain.handle(IPC_CHANNELS.notesLinks, (_event, id: unknown) =>
    repository.links(assertNoteId(id))
  )

  ipcMain.handle(IPC_CHANNELS.notesGet, (_event, id: unknown) => repository.find(assertNoteId(id)))

  ipcMain.handle(IPC_CHANNELS.notesGraph, () => repository.graph())

  ipcMain.handle(
    IPC_CHANNELS.notesTitles,
    (_event, query: unknown, limit: unknown, exclude: unknown) => {
      const args = assertTitlesArgs(query, limit, exclude)
      return repository.titles(args.query, args.limit, args.excludeId)
    }
  )
}
