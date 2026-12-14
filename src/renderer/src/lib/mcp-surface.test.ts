import { describe, expect, it } from 'vitest'
import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  ToolSurfaceMcpRecord
} from '@shared/ipc'
import { markMcpUpdated, mcpMoveTitle } from './mcp-surface'

const item = (id: string, preferred: boolean): ToolSurfaceMcpRecord => ({
  id,
  name: id,
  enabled: true,
  preferred,
  note: '',
  tools: []
})

const GROUP_HINT = '首选分组固定置顶；先取消 ★ 再和其它项换位'

describe('mcpMoveTitle', () => {
  const surface = [item('a', true), item('b', false), item('c', false)]

  it('首项不能上移、末项不能下移，都不给提示', () => {
    expect(mcpMoveTitle(surface, 0, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 2, 'down')).toBeUndefined()
  })

  it('跨越首选分组边界时给提示', () => {
    expect(mcpMoveTitle(surface, 1, 'up')).toBe(GROUP_HINT)
    expect(mcpMoveTitle(surface, 0, 'down')).toBe(GROUP_HINT)
  })

  it('同组内换位不给提示', () => {
    expect(mcpMoveTitle(surface, 2, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 1, 'down')).toBeUndefined()
  })

  it('索引越界或空列表不抛错', () => {
    expect(mcpMoveTitle([], 0, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 9, 'down')).toBeUndefined()
  })
})

describe('markMcpUpdated', () => {
  const list: ExternalMcpUpdateInfo[] = [
    { id: 'm1', name: 'A', currentVersion: '1.0.0', latestVersion: '1.1.0', hasUpdate: true },
    { id: 'm2', name: 'B', currentVersion: '2.0.0', latestVersion: '2.1.0', hasUpdate: true }
  ]
  const updated = { id: 'm1', version: '1.1.0' } as ExternalMcpServerRecord

  it('只把目标项的版本推进并清掉可更新标记', () => {
    const next = markMcpUpdated(list, updated)
    expect(next[0]).toEqual({ ...list[0], currentVersion: '1.1.0', hasUpdate: false })
    expect(next[1]).toBe(list[1])
  })

  it('列表里没有该项时原样返回内容', () => {
    expect(markMcpUpdated(list, { id: 'other', version: '9' } as ExternalMcpServerRecord)).toEqual(
      list
    )
  })
})
