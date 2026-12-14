import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../types'
import { collectArtifacts } from './agent-artifacts'

const message = (tools: { name: string; meta: string }[]): ChatMessage => ({
  id: 'm1',
  role: 'assistant',
  text: '',
  time: '',
  tools: tools.map((tool) => ({ ...tool, status: 'done' }))
})

describe('collectArtifacts', () => {
  it('只收 write / edit / patch 类工具，大小写不敏感', () => {
    const thread = [
      message([
        { name: 'Write', meta: 'src/a.ts' },
        { name: 'multi_edit', meta: 'src/b.ts' },
        { name: 'ApplyPatch', meta: 'src/c.ts' },
        { name: 'Read', meta: 'src/d.ts' },
        { name: 'Bash', meta: 'src/e.ts' }
      ])
    ]
    expect(collectArtifacts(undefined, thread).map((item) => item.path)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/c.ts'
    ])
  })

  it('只取 meta 首行并 trim', () => {
    const thread = [message([{ name: 'Write', meta: '  src/a.ts  \n第二行说明' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([{ path: 'src/a.ts', name: 'a.ts' }])
  })

  it('不像路径的 meta 跳过', () => {
    const thread = [
      message([
        { name: 'Write', meta: '已完成' },
        { name: 'Write', meta: '' }
      ])
    ]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('带扩展名的单段文件名也算路径', () => {
    expect(collectArtifacts(undefined, [message([{ name: 'Write', meta: 'note.md' }])])).toEqual([
      { path: 'note.md', name: 'note.md' }
    ])
  })

  it('剥掉工作区根前缀，根与路径的分隔符都归一化', () => {
    const thread = [message([{ name: 'Write', meta: 'E:\\proj\\src\\a.ts' }])]
    expect(collectArtifacts('E:\\proj\\', thread)).toEqual([{ path: 'src/a.ts', name: 'a.ts' }])
  })

  it('根之外的绝对路径跳过（盘符与 POSIX 都算）', () => {
    const thread = [
      message([
        { name: 'Write', meta: 'C:/other/a.ts' },
        { name: 'Write', meta: '/etc/passwd' },
        { name: 'Write', meta: 'src/ok.ts' }
      ])
    ]
    expect(collectArtifacts('E:/proj', thread).map((item) => item.path)).toEqual(['src/ok.ts'])
  })

  it('没有工作区时绝对路径也跳过', () => {
    const thread = [message([{ name: 'Write', meta: '/etc/passwd' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('含 .. 的路径跳过', () => {
    const thread = [message([{ name: 'Write', meta: '../secret.ts' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('同一路径只保留首次出现', () => {
    const thread = [
      message([{ name: 'Write', meta: 'src/a.ts' }]),
      message([
        { name: 'Edit', meta: 'src/a.ts' },
        { name: 'Write', meta: 'src/b.ts' }
      ])
    ]
    expect(collectArtifacts(undefined, thread).map((item) => item.path)).toEqual([
      'src/a.ts',
      'src/b.ts'
    ])
  })

  it('没有工具或空线程返回空数组', () => {
    expect(collectArtifacts(undefined, [])).toEqual([])
    expect(collectArtifacts(undefined, [{ id: 'm', role: 'user', text: '', time: '' }])).toEqual([])
  })
})
