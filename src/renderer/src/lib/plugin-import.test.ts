import { describe, expect, it } from 'vitest'
import type { LocalScanRecord } from '@shared/ipc'
import {
  EMPTY_IMPORT_SELECTION,
  localImportPayload,
  localImportSummary,
  toggleImportSelection,
  type ImportSelection
} from './plugin-import'

const scan = (over: Partial<LocalScanRecord> = {}): LocalScanRecord => ({
  agent: 'claude',
  detected: true,
  marketplaces: [{ name: 'official', source: './x', kind: 'git' }],
  plugins: [
    { id: 'p1', name: 'P1', market: 'official', version: '', enabled: false, installPath: '' }
  ],
  errors: [],
  ...over
})

describe('toggleImportSelection', () => {
  it('未选中则追加，已选中则移除，另一类不受影响', () => {
    const once = toggleImportSelection(EMPTY_IMPORT_SELECTION, 'markets', 'official')
    expect(once).toEqual({ markets: ['official'], plugins: [] })
    const twice = toggleImportSelection(once, 'markets', 'official')
    expect(twice).toEqual(EMPTY_IMPORT_SELECTION)
    const withPlugin = toggleImportSelection(once, 'plugins', 'p1')
    expect(withPlugin).toEqual({ markets: ['official'], plugins: ['p1'] })
  })

  it('不改原对象', () => {
    const before: ImportSelection = { markets: ['a'], plugins: [] }
    toggleImportSelection(before, 'markets', 'b')
    expect(before).toEqual({ markets: ['a'], plugins: [] })
  })
})

describe('localImportPayload', () => {
  it('只保留该 Agent 扫描结果里真实存在的项', () => {
    const selection: ImportSelection = { markets: ['official', 'ghost'], plugins: ['p1', 'nope'] }
    expect(localImportPayload([scan()], 'claude', selection)).toEqual({
      markets: ['official'],
      plugins: ['p1']
    })
  })

  it('另一个 Agent 的勾选项不会混进来', () => {
    const selection: ImportSelection = { markets: ['official'], plugins: ['p1'] }
    expect(localImportPayload([scan()], 'codex', selection)).toEqual({ markets: [], plugins: [] })
  })

  it('扫描为 null 或没有该 Agent 时返回空选', () => {
    const selection: ImportSelection = { markets: ['official'], plugins: ['p1'] }
    expect(localImportPayload(null, 'claude', selection)).toEqual({ markets: [], plugins: [] })
    expect(localImportPayload([], 'claude', selection)).toEqual({ markets: [], plugins: [] })
  })
})

describe('localImportSummary', () => {
  it('有跳过时追加跳过数', () => {
    expect(
      localImportSummary({
        importedMarkets: ['a'],
        importedPlugins: ['p1', 'p2'],
        skipped: [{ id: 'x', reason: '重名' }]
      })
    ).toBe('导入 1 个市场、2 个插件 · 1 项跳过')
  })

  it('没有跳过时不加后缀', () => {
    expect(localImportSummary({ importedMarkets: [], importedPlugins: ['p1'], skipped: [] })).toBe(
      '导入 0 个市场、1 个插件'
    )
  })
})
