import { describe, expect, it } from 'vitest'
import {
  parseMarketplace,
  resolvePluginSource,
  sourceSlug,
  validateSourceRef,
  validateSourceUrl
} from './sources'

describe('validateSourceUrl', () => {
  it('接受 owner/repo、HTTPS、SSH 与本地绝对路径', () => {
    expect(validateSourceUrl('owner/repo')).toBe('')
    expect(validateSourceUrl('https://github.com/a/b')).toBe('')
    expect(validateSourceUrl('git@github.com:a/b.git')).toBe('')
    expect(validateSourceUrl('ssh://git@host/a/b')).toBe('')
    expect(validateSourceUrl('D:\\plugins')).toBe('')
  })

  it('拒绝空值、相对路径与带选项的注入', () => {
    expect(validateSourceUrl('')).toContain('不能为空')
    expect(validateSourceUrl('./local')).toContain('绝对路径')
    expect(validateSourceUrl('https://x/y --upload-pack=evil')).toContain('非法字符')
    expect(validateSourceUrl('owner/repo; rm -rf /')).toContain('非法字符')
  })
})

describe('validateSourceRef', () => {
  it('接受普通分支 / 标签，拒绝选项注入与越界字符', () => {
    expect(validateSourceRef('')).toBe('')
    expect(validateSourceRef('main')).toBe('')
    expect(validateSourceRef('feature/x-1.2')).toBe('')
    expect(validateSourceRef('v1.0.0')).toBe('')
    expect(validateSourceRef('--upload-pack=evil')).toContain('分支')
    expect(validateSourceRef('-c')).toContain('分支')
    expect(validateSourceRef('a..b')).toContain('分支')
    expect(validateSourceRef('a b')).toContain('分支')
  })
})

describe('sourceSlug', () => {
  it('生成文件名安全的 slug 并处理保留名', () => {
    expect(sourceSlug('My Market')).toBe('my-market')
    expect(sourceSlug('wsfo-official')).toBe('wsfo-official-local')
    expect(sourceSlug('中文名')).toBe('source')
  })
})

describe('parseMarketplace', () => {
  it('解析标准清单，读取插件名、来源与描述', () => {
    const parsed = parseMarketplace(
      JSON.stringify({
        name: 'community',
        owner: { name: 'me' },
        plugins: [
          { name: 'demo', source: './plugins/demo', description: 'Demo' },
          { name: 'plain' }
        ]
      })
    )
    expect(parsed.name).toBe('community')
    expect(parsed.plugins).toEqual([
      {
        name: 'demo',
        source: './plugins/demo',
        sourceKind: 'local',
        subdir: '',
        description: 'Demo'
      },
      { name: 'plain', source: '', sourceKind: 'local', subdir: '', description: '' }
    ])
  })

  it('拒绝缺 name、非法 JSON 与越界 source', () => {
    expect(() => parseMarketplace('{')).toThrow(/JSON/)
    expect(() => parseMarketplace(JSON.stringify({ plugins: [] }))).toThrow(/name/)
    expect(() =>
      parseMarketplace(
        JSON.stringify({ name: 'x', plugins: [{ name: 'bad', source: '../../../etc' }] })
      )
    ).toThrow(/仓库外/)
  })

  it('解析 url 与 git-subdir 形态的外部来源', () => {
    const parsed = parseMarketplace(
      JSON.stringify({
        name: 'x',
        plugins: [
          {
            name: 'remote',
            source: { source: 'url', url: 'https://github.com/a/b.git', sha: 'abc' }
          },
          {
            name: 'sub',
            source: {
              source: 'git-subdir',
              url: 'https://github.com/c/d.git',
              path: 'plugins/sub',
              ref: 'v1'
            }
          }
        ]
      })
    )
    expect(parsed.plugins[0]).toMatchObject({
      name: 'remote',
      source: 'https://github.com/a/b.git',
      sourceKind: 'url',
      subdir: ''
    })
    expect(parsed.plugins[1]).toMatchObject({
      name: 'sub',
      source: 'https://github.com/c/d.git',
      sourceKind: 'git-subdir',
      subdir: 'plugins/sub'
    })
  })

  it('本地相对路径仍带 local 标记', () => {
    const parsed = parseMarketplace(
      JSON.stringify({ name: 'x', plugins: [{ name: 'a', source: './plugins/a' }] })
    )
    expect(parsed.plugins[0]).toMatchObject({ sourceKind: 'local', source: './plugins/a' })
  })

  it('没有 plugins 数组时返回空列表', () => {
    expect(parseMarketplace(JSON.stringify({ name: 'x' })).plugins).toEqual([])
  })
})

describe('resolvePluginSource', () => {
  it('把相对 source 解析到源根目录内', () => {
    expect(resolvePluginSource('D:\\src', './plugins/demo')).toBe('D:\\src\\plugins\\demo')
  })

  it('拒绝越界路径', () => {
    expect(() => resolvePluginSource('D:\\src', '../outside')).toThrow(/仓库外/)
  })

  it('拒绝绝对路径 / UNC / 盘符 source', () => {
    expect(() => resolvePluginSource('D:\\src', 'C:\\Windows\\evil')).toThrow(/相对路径|仓库外/)
    expect(() => resolvePluginSource('D:\\src', '\\\\host\\share')).toThrow(/相对路径|仓库外/)
    expect(() => resolvePluginSource('D:\\src', '/etc/passwd')).toThrow(/相对路径|仓库外/)
  })
})
