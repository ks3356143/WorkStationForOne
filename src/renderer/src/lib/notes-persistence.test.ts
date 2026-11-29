import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialData } from '../data/mock'
import { useWorkstation } from '../store/useWorkstation'
import { hydrateNotes, refreshNotesFromDatabase, type HydrateNoteDeps } from './notes-persistence'

function deps(overrides: Partial<HydrateNoteDeps> = {}): HydrateNoteDeps {
  return {
    bootstrap: vi.fn().mockResolvedValue(undefined),
    page: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    create: vi.fn().mockResolvedValue({ id: 'x', text: 'x', time: '刚刚' }),
    ...overrides
  }
}

beforeEach(() => {
  useWorkstation.setState(createInitialData())
})

describe('hydrateNotes', () => {
  it('数据库为空时写入种子笔记', async () => {
    const d = deps()
    await hydrateNotes(d)

    expect(d.bootstrap).toHaveBeenCalledWith(useWorkstation.getState().notes)
  })

  it('已有数据时用数据库内容替换预览列表', async () => {
    const stored = [
      { id: 'a', text: '来自数据库', time: '12:00', pinned: true },
      { id: 'b', text: '第二条', time: '11:00' }
    ]
    await hydrateNotes(deps({ page: vi.fn().mockResolvedValue({ items: stored, total: 9 }) }))

    expect(useWorkstation.getState().notes).toEqual(stored)
    expect(useWorkstation.getState().noteTotal).toBe(9)
  })

  it('新增笔记时导航总数加一', async () => {
    await hydrateNotes(deps())
    const before = useWorkstation.getState().noteTotal

    useWorkstation.getState().addNote('新的想法')

    expect(useWorkstation.getState().noteTotal).toBe(before + 1)
  })

  it('没有 preload 桥时保持种子', async () => {
    await hydrateNotes(undefined)
    expect(useWorkstation.getState().notes).toHaveLength(4)
  })

  it('读取失败时保留内存数据', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await hydrateNotes(deps({ page: vi.fn().mockRejectedValue(new Error('db locked')) }))

    expect(useWorkstation.getState().notes).toHaveLength(4)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('hydrate 后新增笔记会调用数据库写入', async () => {
    const d = deps({
      create: vi.fn().mockResolvedValue({ id: 'saved', text: '新笔记', time: '刚刚' })
    })
    await hydrateNotes(d)

    useWorkstation.getState().addNote('新笔记')
    await Promise.resolve()
    await Promise.resolve()

    expect(d.create).toHaveBeenCalledWith('新笔记', '想法')
  })

  it('新增笔记保存后递增 noteRevision，供笔记页刷新', async () => {
    const d = deps({
      create: vi.fn().mockResolvedValue({ id: 'saved', text: '新笔记', time: '刚刚' })
    })
    await hydrateNotes(d)
    const before = useWorkstation.getState().noteRevision

    useWorkstation.getState().addNote('新笔记')

    await vi.waitFor(() => {
      expect(useWorkstation.getState().noteRevision).toBe(before + 1)
    })
  })
})

describe('hydrateNotes · 创建刷新', () => {
  it('创建待落库时刷新保留临时笔记及总数，保存后替换记录', async () => {
    let resolveCreate!: (note: { id: string; text: string; time: string }) => void
    const d = deps({
      create: vi.fn(
        () =>
          new Promise<{ id: string; text: string; time: string }>((resolve) => {
            resolveCreate = resolve
          })
      )
    })
    await hydrateNotes(d)
    useWorkstation.getState().addNote('创建中')
    const localId = useWorkstation.getState().notes[0].id
    const stored = [{ id: 'existing', text: '库内笔记', time: '12:00' }]

    await refreshNotesFromDatabase(
      deps({ page: vi.fn().mockResolvedValue({ items: stored, total: 1 }) })
    )
    expect(useWorkstation.getState().notes.map((note) => note.id)).toEqual([localId, 'existing'])
    expect(useWorkstation.getState().noteTotal).toBe(2)

    resolveCreate({ id: 'saved-note', text: '创建中', time: '刚刚' })
    await vi.waitFor(() => expect(useWorkstation.getState().pendingCreateIds.size).toBe(0))
    expect(useWorkstation.getState().notes.map((note) => note.id)).toEqual([
      'saved-note',
      'existing'
    ])
  })
})

describe('hydrateNotes · 编辑与删除', () => {
  it('hydrate 后编辑笔记会调用数据库更新并递增 revision', async () => {
    const update = vi.fn().mockResolvedValue({ id: 'a', text: '改了', time: '12:00' })
    await hydrateNotes(
      deps({
        page: vi
          .fn()
          .mockResolvedValue({ items: [{ id: 'a', text: '原文', time: '12:00' }], total: 1 }),
        update
      })
    )
    const before = useWorkstation.getState().noteRevision

    useWorkstation.getState().updateNote('a', { text: '改了' })

    expect(useWorkstation.getState().notes[0].text).toBe('改了')
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledWith('a', { text: '改了' })
      expect(useWorkstation.getState().noteRevision).toBe(before + 1)
    })
  })

  it('revision 等写库成功后才递增，避免笔记页抢在落库前重读', async () => {
    let resolve: ((value: unknown) => void) | undefined
    const update = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)))
    await hydrateNotes(
      deps({
        page: vi
          .fn()
          .mockResolvedValue({ items: [{ id: 'a', text: '原文', time: '12:00' }], total: 1 }),
        update
      })
    )
    const before = useWorkstation.getState().noteRevision

    useWorkstation.getState().updateNote('a', { text: '改了' })
    await Promise.resolve()
    expect(useWorkstation.getState().noteRevision).toBe(before)

    resolve?.({ id: 'a', text: '改了', time: '12:00' })
    await vi.waitFor(() => {
      expect(useWorkstation.getState().noteRevision).toBe(before + 1)
    })
  })

  it('删除笔记会同步总数并调用数据库', async () => {
    const remove = vi.fn().mockResolvedValue(true)
    await hydrateNotes(
      deps({
        page: vi.fn().mockResolvedValue({
          items: [
            { id: 'a', text: '一', time: '12:00' },
            { id: 'b', text: '二', time: '11:00' }
          ],
          total: 2
        }),
        remove
      })
    )

    useWorkstation.getState().removeNote('a')

    expect(useWorkstation.getState().notes.map((note) => note.id)).toEqual(['b'])
    expect(useWorkstation.getState().noteTotal).toBe(1)
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith('a'))
  })

  it('数据库说没删掉时把那一行放回去', async () => {
    const remove = vi.fn().mockResolvedValue(false)
    await hydrateNotes(
      deps({
        page: vi
          .fn()
          .mockResolvedValue({ items: [{ id: 'a', text: '一', time: '12:00' }], total: 1 }),
        remove
      })
    )

    useWorkstation.getState().removeNote('a')

    await vi.waitFor(() => {
      expect(useWorkstation.getState().notes.map((note) => note.id)).toContain('a')
    })
  })

  it('标签清空后不留下空字符串标签', async () => {
    await hydrateNotes(
      deps({
        page: vi.fn().mockResolvedValue({
          items: [{ id: 'a', text: '一', time: '12:00', tag: '旧标签' }],
          total: 1
        }),
        update: vi.fn().mockResolvedValue({ id: 'a', text: '一', time: '12:00' })
      })
    )

    useWorkstation.getState().updateNote('a', { tag: '' })

    expect(useWorkstation.getState().notes[0].tag).toBeUndefined()
  })
})
