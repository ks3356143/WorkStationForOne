import { ipcMain } from 'electron'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

const { noteValidators, registerNoteHandlers } = await import('./notes')
const { IPC_CHANNELS } = await import('../../shared/ipc')

describe('笔记补全参数', () => {
  it('去掉查询首尾空白并保留可选的排除 id', () => {
    expect(noteValidators.assertTitlesArgs('  项目  ', 8, 'n1')).toEqual({
      query: '项目',
      limit: 8,
      excludeId: 'n1'
    })
  })

  it('没有排除 id 时保持缺省', () => {
    expect(noteValidators.assertTitlesArgs('', 8, undefined)).toEqual({ query: '', limit: 8 })
  })

  it('拒绝非法数量与排除 id', () => {
    expect(() => noteValidators.assertTitlesArgs('a', Number.NaN, undefined)).toThrow(TypeError)
    expect(() => noteValidators.assertTitlesArgs('a', 8, 1)).toThrow(TypeError)
    expect(() => noteValidators.assertTitlesArgs(1, 8, undefined)).toThrow(TypeError)
  })
})

describe('笔记引导写入边界', () => {
  function bootstrapHandler() {
    const repository = { bootstrap: vi.fn() }
    registerNoteHandlers(repository as never)
    return {
      repository,
      handler: vi
        .mocked(ipcMain.handle)
        .mock.calls.find(([channel]) => channel === IPC_CHANNELS.notesBootstrap)?.[1]
    }
  }

  const note = { id: 'n1', text: '正文', time: '刚刚' }

  it('拒绝超长正文与标签，且不写入仓储', () => {
    const { handler, repository } = bootstrapHandler()
    if (!handler) throw new Error('缺少引导 handler')
    expect(() => handler({} as never, [{ ...note, text: 'x'.repeat(4001) }])).toThrow(/正文过长/)
    expect(() => handler({} as never, [{ ...note, tag: 'x'.repeat(41) }])).toThrow(/标签过长/)
    expect(repository.bootstrap).not.toHaveBeenCalled()
  })

  it('拒绝超量引导数组，且不写入仓储', () => {
    const { handler, repository } = bootstrapHandler()
    if (!handler) throw new Error('缺少引导 handler')
    const notes = Array.from({ length: 1001 }, (_, index) => ({ ...note, id: `n-${index}` }))
    expect(() => handler({} as never, notes)).toThrow(/最多 1000/)
    expect(repository.bootstrap).not.toHaveBeenCalled()
  })

  it('接受边界长度与数量的引导数据', () => {
    const { handler, repository } = bootstrapHandler()
    if (!handler) throw new Error('缺少引导 handler')
    const notes = Array.from({ length: 1000 }, (_, index) => ({
      ...note,
      id: `n-${index}`,
      text: index === 0 ? 'x'.repeat(4000) : '正文',
      tag: index === 0 ? 'x'.repeat(40) : undefined
    }))
    handler({} as never, notes)
    expect(repository.bootstrap).toHaveBeenCalledWith(notes)
  })
})

describe('笔记创建边界', () => {
  function createHandler() {
    const repository = { create: vi.fn((text: string, tag?: string) => ({ text, tag })) }
    registerNoteHandlers(repository as never)
    return {
      repository,
      handler: vi
        .mocked(ipcMain.handle)
        .mock.calls.find(([channel]) => channel === IPC_CHANNELS.notesCreate)?.[1]
    }
  }

  it('拒绝超长正文和标签，且不写入仓储', () => {
    const { handler, repository } = createHandler()
    expect(handler).toBeTypeOf('function')
    if (!handler) throw new Error('缺少创建 handler')
    expect(() => handler({} as never, 'x'.repeat(4001), '想法')).toThrow(/正文过长/)
    expect(() => handler({} as never, '正文', 'x'.repeat(41))).toThrow(/标签过长/)
    expect(repository.create).not.toHaveBeenCalled()
  })

  it('接受边界长度并清理标签空白', () => {
    const { handler, repository } = createHandler()
    if (!handler) throw new Error('缺少创建 handler')
    handler({} as never, 'x'.repeat(4000), '  想法  ')
    expect(repository.create).toHaveBeenCalledWith('x'.repeat(4000), '想法')
  })
})
