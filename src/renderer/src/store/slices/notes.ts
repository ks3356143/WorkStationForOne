import type { StateCreator } from 'zustand'
import type { WorkstationState } from '../useWorkstation'
import type { NotePatch } from '@shared/ipc'
import { dateKey } from '@shared/date-key'
import { dailyNoteTitle, findDailyNote } from '../../lib/daily-note'
import type { Note, NoteJump } from '../../types'
import {
  mutations,
  notePersistence,
  upsertCreated,
  refreshDomain,
  setCreatePending,
  reportPersistenceError
} from '../internals'
export interface NotesActions {
  addNote: (text: string, tag?: string) => void
  openDailyNote: () => void
  toggleNotePin: (noteId: string) => void
  updateNote: (noteId: string, patch: NotePatch) => Promise<boolean>
  removeNote: (noteId: string) => void
}
export const createNotesSlice: StateCreator<WorkstationState, [], [], NotesActions> = (
  set,
  get
) => ({
  addNote: (text, tag = '想法') => {
    const trimmed = text.trim()
    if (!trimmed) return
    const persistence = notePersistence
    const local: Note = { id: `n-${Date.now()}`, text: trimmed, time: '刚刚', tag }
    set((state) => ({
      notes: [local, ...state.notes],
      noteTotal: state.noteTotal + 1,
      noteRevision: state.noteRevision + (persistence ? 0 : 1),
      quickNoteOpen: false
    }))

    if (!persistence) return
    setCreatePending(local.id, true)
    void persistence
      .create(trimmed, tag)
      .then((saved) => {
        set((state) => {
          const localNote = state.notes.find((note) => note.id === local.id)
          const next = localNote
            ? { ...saved, text: localNote.text, time: localNote.time, tag: localNote.tag }
            : saved
          return {
            notes: upsertCreated(state.notes, local.id, next),
            noteRevision: state.noteRevision + 1
          }
        })
      })
      .catch((error) => {
        set((state) => ({
          notes: state.notes.filter((note) => note.id !== local.id),
          noteTotal: Math.max(0, state.noteTotal - 1)
        }))
        reportPersistenceError(error)
      })
      .finally(() => setCreatePending(local.id, false))
  },

  openDailyNote: () => {
    const title = dailyNoteTitle(dateKey())
    const persistence = notePersistence
    const open = (note: NoteJump) => set({ activeView: 'notes', noteJump: note })
    const createAndOpen = () => {
      if (!persistence) {
        get().addNote(`${title}\n`, '日记')
        const created = get().notes[0]
        if (created) open(created)
        return
      }
      void persistence
        .create(`${title}\n`, '日记')
        .then((saved) => {
          set((state) => ({
            notes: [saved, ...state.notes],
            noteTotal: state.noteTotal + 1,
            noteRevision: state.noteRevision + 1
          }))
          open(saved)
        })
        .catch(reportPersistenceError)
    }
    const local = findDailyNote(get().notes, title)
    if (local) {
      open(local)
      return
    }
    if (!persistence?.search) {
      createAndOpen()
      return
    }
    void persistence
      .search(title, 20, '日记')
      .then((hits) => {
        const existing = findDailyNote(hits, title)
        if (existing) open(existing)
        else createAndOpen()
      })
      .catch(() => createAndOpen())
  },

  toggleNotePin: (noteId) => {
    if (mutations.isPending(noteId)) return
    const note = get().notes.find((item) => item.id === noteId)
    const togglePin = notePersistence?.togglePin
    if (!note) {
      // 内存里只载入了前几条；笔记不在列表时直接写库再刷新
      if (!togglePin) return
      void mutations
        .mutate(`notes:${noteId}`, () => togglePin(noteId), {
          refresh: () => refreshDomain('notes')
        })
        .then(() => set((state) => ({ noteRevision: state.noteRevision + 1 })))
        .catch(reportPersistenceError)
      return
    }
    const pinned = !note.pinned
    set((state) => ({
      notes: state.notes.map((item) => (item.id === noteId ? { ...item, pinned } : item))
    }))

    if (!togglePin) {
      set((state) => ({ noteRevision: state.noteRevision + 1 }))
      return
    }
    void mutations
      .mutate(`notes:${noteId}`, () => togglePin(noteId), {
        rollback: () =>
          set((state) => ({
            notes: state.notes.map((item) =>
              item.id === noteId ? { ...item, pinned: note.pinned } : item
            ),
            noteRevision: state.noteRevision + 1
          })),
        refresh: () => refreshDomain('notes')
      })
      .then(() => set((state) => ({ noteRevision: state.noteRevision + 1 })))
      .catch(reportPersistenceError)
  },

  updateNote: async (noteId, patch) => {
    if (mutations.isPending(noteId)) return false
    const previous = get().notes.find((note) => note.id === noteId)
    const next: NotePatch = {}
    if (patch.text !== undefined) {
      const text = patch.text.trim()
      if (!text) return false
      next.text = text
    }
    if (patch.tag !== undefined) next.tag = patch.tag.trim()
    if (patch.pinned !== undefined) next.pinned = patch.pinned
    if (Object.keys(next).length === 0) return false
    const update = notePersistence?.update

    // 笔记不在内存列表（只载入了前几条）时直接写库，不做内存乐观更新
    if (!previous) {
      if (!update) return false
      return mutations
        .mutate(`notes:${noteId}`, () => update(noteId, next), {
          refresh: () => refreshDomain('notes')
        })
        .then(() => {
          set((state) => ({ noteRevision: state.noteRevision + 1 }))
          return true
        })
        .catch((error) => {
          reportPersistenceError(error)
          return false
        })
    }

    // 先改内存副本让面板立刻反映，等写库成功再 bump revision——
    // 反过来的话笔记页会抢在 IPC 落库前重读，读回的还是旧正文。
    set((state) => ({
      notes: state.notes.map((note) =>
        note.id === noteId
          ? {
              ...note,
              ...(next.text !== undefined ? { text: next.text } : {}),
              ...(next.tag !== undefined ? { tag: next.tag || undefined } : {}),
              ...(next.pinned !== undefined ? { pinned: next.pinned } : {})
            }
          : note
      )
    }))

    if (!update) {
      set((state) => ({ noteRevision: state.noteRevision + 1 }))
      return true
    }
    return mutations
      .mutate(`notes:${noteId}`, () => update(noteId, next), {
        rollback: () =>
          set((state) => ({
            notes: state.notes.map((note) => (note.id === noteId ? previous : note))
          })),
        refresh: () => refreshDomain('notes')
      })
      .then(() => {
        set((state) => ({ noteRevision: state.noteRevision + 1 }))
        return true
      })
      .catch((error) => {
        reportPersistenceError(error)
        return false
      })
  },

  removeNote: (noteId) => {
    if (mutations.isPending(noteId)) return
    const removed = get().notes.find((note) => note.id === noteId)
    set((state) => ({
      notes: state.notes.filter((note) => note.id !== noteId),
      noteTotal: Math.max(0, state.noteTotal - 1)
    }))
    const remove = notePersistence?.remove
    if (!removed) {
      // 笔记不在内存前几条里时没有可回滚的内存行，只清计数并写库
      if (!remove) return
      void mutations
        .mutate(
          `notes:${noteId}`,
          async () => {
            const ok = await remove(noteId)
            if (!ok) throw new Error('笔记删除失败')
          },
          {
            rollback: () => set((state) => ({ noteTotal: state.noteTotal + 1 })),
            refresh: () => refreshDomain('notes')
          }
        )
        .then(() => set((state) => ({ noteRevision: state.noteRevision + 1 })))
        .catch(reportPersistenceError)
      return
    }

    const restore = () =>
      set((state) => ({
        notes: [removed, ...state.notes],
        noteTotal: state.noteTotal + 1,
        noteRevision: state.noteRevision + 1
      }))

    if (!remove) {
      set((state) => ({ noteRevision: state.noteRevision + 1 }))
      return
    }
    // 同样等落库再刷新；主进程说没删掉（false）就回滚那一行
    void mutations
      .mutate(
        `notes:${noteId}`,
        async () => {
          const ok = await remove(noteId)
          if (!ok) throw new Error('笔记删除失败')
        },
        { rollback: restore, refresh: () => refreshDomain('notes') }
      )
      .then(() => set((state) => ({ noteRevision: state.noteRevision + 1 })))
      .catch(reportPersistenceError)
  }
})
