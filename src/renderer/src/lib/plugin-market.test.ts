import { describe, expect, it } from 'vitest'
import type { InstalledPluginRecord, SkillMarketSnapshot } from '@shared/ipc'
import { codexPluginVersionLine, markMarketInstalled, skillFilePreview } from './plugin-market'

const entry = (pluginId: string, installed = false) => ({
  pluginId,
  name: pluginId,
  description: '',
  marketplace: 'claude-plugins-official',
  source: './x',
  installed,
  installCount: 0
})

const snapshot = (over: Partial<SkillMarketSnapshot> = {}): SkillMarketSnapshot => ({
  entries: [entry('a'), entry('b', true)],
  fetchedAt: 0,
  stale: false,
  ...over
})

const plugin = (over: Partial<InstalledPluginRecord> = {}): InstalledPluginRecord => ({
  id: 'p1',
  name: 'demo',
  market: 'codex',
  version: '',
  agent: 'codex',
  enabled: false,
  trusted: false,
  missingOnDisk: false,
  adopted: false,
  components: [],
  hasHooks: false,
  hasMcp: false,
  installPath: '',
  syncedSkills: [],
  ...over
})

describe('markMarketInstalled', () => {
  it('只改目标项的 installed，其它项保持同一引用', () => {
    const before = snapshot()
    const next = markMarketInstalled(before, 'a', true)
    expect(next?.entries[0].installed).toBe(true)
    expect(next?.entries[1]).toBe(before.entries[1])
    expect(before.entries[0].installed).toBe(false)
  })

  it('取消安装同样只改目标项', () => {
    expect(markMarketInstalled(snapshot(), 'b', false)?.entries[1].installed).toBe(false)
  })

  it('快照为 null 时原样透传，不造空快照', () => {
    expect(markMarketInstalled(null, 'a', true)).toBeNull()
  })

  it('保留 fetchedAt / stale / error 等元数据', () => {
    const next = markMarketInstalled(
      snapshot({ fetchedAt: 42, stale: true, error: '旧' }),
      'a',
      true
    )
    expect(next?.fetchedAt).toBe(42)
    expect(next?.stale).toBe(true)
    expect(next?.error).toBe('旧')
  })

  it('目标不在清单里时内容不变', () => {
    const before = snapshot()
    expect(markMarketInstalled(before, 'missing', true)?.entries).toEqual(before.entries)
  })
})

describe('skillFilePreview', () => {
  it('最多列 40 个文件，其余折成溢出数', () => {
    const files = Array.from({ length: 45 }, (_, index) => `f${index}`)
    const preview = skillFilePreview(files)
    expect(preview.visible).toHaveLength(40)
    expect(preview.overflow).toBe(5)
  })

  it('不足 40 个时溢出为 0', () => {
    expect(skillFilePreview(['a'])).toEqual({ visible: ['a'], overflow: 0 })
    expect(skillFilePreview([])).toEqual({ visible: [], overflow: 0 })
  })
})

describe('codexPluginVersionLine', () => {
  it('无版本时显示未标注版本', () => {
    expect(codexPluginVersionLine(plugin())).toBe('未标注版本')
  })

  it('有同步 skill 时追加后缀', () => {
    expect(codexPluginVersionLine(plugin({ version: '1.2.0', syncedSkills: ['a', 'b'] }))).toBe(
      '1.2.0 · 已同步 2 个 skill'
    )
  })

  it('没有同步 skill 时不加后缀', () => {
    expect(codexPluginVersionLine(plugin({ version: '1.2.0' }))).toBe('1.2.0')
  })
})
