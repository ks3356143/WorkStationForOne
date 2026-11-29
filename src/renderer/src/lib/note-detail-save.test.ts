import { describe, expect, it, vi } from 'vitest'
import { saveNoteDetail } from './note-detail-save'

describe('saveNoteDetail', () => {
  it('落库确认后才关闭详情并显示成功提示', async () => {
    let resolve!: (saved: boolean) => void
    const updateNote = vi.fn(() => new Promise<boolean>((done) => (resolve = done)))
    const closeDetail = vi.fn()
    const flash = vi.fn()
    const saving = saveNoteDetail('n1', { text: '新正文' }, updateNote, () => {
      closeDetail()
      flash('已保存修改')
    })

    expect(closeDetail).not.toHaveBeenCalled()
    expect(flash).not.toHaveBeenCalled()
    resolve(true)
    await saving
    expect(closeDetail).toHaveBeenCalledOnce()
    expect(flash).toHaveBeenCalledWith('已保存修改')
  })

  it('落库失败时保持编辑器打开且不显示成功提示', async () => {
    const updateNote = vi.fn().mockResolvedValue(false)
    const closeDetail = vi.fn()
    const flash = vi.fn()

    const saved = await saveNoteDetail('n1', { text: '新正文' }, updateNote, () => {
      closeDetail()
      flash('已保存修改')
    })

    expect(saved).toBe(false)
    expect(closeDetail).not.toHaveBeenCalled()
    expect(flash).not.toHaveBeenCalled()
  })
})
