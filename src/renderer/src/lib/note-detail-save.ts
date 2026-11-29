import type { NotePatch } from '../../../shared/ipc'

export async function saveNoteDetail(
  noteId: string,
  patch: NotePatch,
  updateNote: (noteId: string, patch: NotePatch) => Promise<boolean>,
  onSaved: () => void
): Promise<boolean> {
  const saved = await updateNote(noteId, patch)
  if (saved) onSaved()
  return saved
}
