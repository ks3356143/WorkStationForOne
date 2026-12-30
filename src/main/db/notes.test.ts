import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MIGRATIONS, migrate, openDatabase, userVersion } from './database'
import { NoteRepository, planSearch } from './notes'
import type { NoteRecord } from '@shared/ipc'

const dirs: string[] = []

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-notes-'))
  dirs.push(dir)
  return openDatabase(join(dir, 'workstation.db'))
}

function seedDb() {
  const db = tempDb()
  migrate(db)
  return { db, repo: new NoteRepository(db) }
}

afterEach(() => {
  while (dirs.length) {
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

const notes: NoteRecord[] = [
  {
    id: 'n1',
    text: '工作台不是聊天窗口，是把 agent 的产出沉淀成可检索的记忆。',
    time: '今天 13:58',
    tag: '产品思考',
    pinned: true
  },
  { id: 'n2', text: '线代 · 特征值三条性质', time: '12:20' },
  { id: 'n3', text: 'Codex 周报提示词 v2', time: '昨天' },
  { id: 'n4', text: '登录 500 的修复思路：session 过期分支未捕获异常', time: '周二' }
]

describe('迁移', () => {
  it('笔记迁移建立 FTS 表并推进到最新版本', () => {
    const { db } = seedDb()
    expect(userVersion(db)).toBe(MIGRATIONS.at(-1)!.version)
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type IN ('table','trigger') AND name LIKE 'notes%'"
      )
      .all()
      .map((row) => (row as { name: string }).name)
    expect(tables).toEqual(
      expect.arrayContaining(['notes', 'notes_fts', 'notes_fts_insert', 'notes_fts_update'])
    )
    db.close()
  })
})

describe('NoteRepository 列表', () => {
  it('首次启动写入种子，置顶优先', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    const page = repo.page(0, 10)
    expect(page.total).toBe(4)
    expect(page.items[0].id).toBe('n1')
    expect(page.items[0].pinned).toBe(true)
    db.close()
  })

  it('已有数据时不再写入种子', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.bootstrap([{ id: 'x', text: '不应写入', time: '—' }])
    expect(repo.count()).toBe(4)
    db.close()
  })

  it('分页只返回请求的条数', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    const first = repo.page(0, 2)
    const second = repo.page(2, 2)
    expect(first.items).toHaveLength(2)
    expect(second.items).toHaveLength(2)
    expect(first.total).toBe(4)
    expect(new Set([...first.items, ...second.items].map((note) => note.id)).size).toBe(4)
    db.close()
  })

  it('限制单页上限并修正负数偏移', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    expect(repo.page(-5, 1000).items.length).toBeLessThanOrEqual(200)
    db.close()
  })
})

describe('NoteRepository 标签', () => {
  it('统计标签数量、排除空标签并返回全部笔记数', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.create('甲想法', '想法')
    repo.create('乙想法', '想法')
    repo.create('丙学习', '学习')

    const summary = repo.tags()
    expect(summary.total).toBe(7)
    expect(summary.tags.find((item) => item.tag === '想法')?.count).toBe(2)
    expect(summary.tags.find((item) => item.tag === '学习')?.count).toBe(1)
    expect(summary.tags.find((item) => item.tag === '产品思考')?.count).toBe(1)
    expect(summary.tags.every((item) => item.tag.length > 0)).toBe(true)
    db.close()
  })

  it('分页按标签过滤并同步总数', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.create('甲想法', '想法')
    repo.create('乙想法', '想法')

    const page = repo.page(0, 10, '想法')
    expect(page.total).toBe(2)
    expect(page.items.map((note) => note.text)).toEqual(['乙想法', '甲想法'])
    expect(repo.page(0, 10, '不存在')).toEqual({ items: [], total: 0 })
    db.close()
  })

  it('搜索按标签过滤，长词与短词回退都生效', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.create('标签筛选测试甲', '甲')
    repo.create('标签筛选测试乙', '乙')

    expect(repo.search('标签筛选', 10, '甲').map((hit) => hit.text)).toEqual(['标签筛选测试甲'])
    expect(repo.search('标签', 10, '乙').map((hit) => hit.text)).toEqual(['标签筛选测试乙'])
    expect(repo.search('标签筛选', 10, '丙')).toEqual([])
    db.close()
  })
})

describe('NoteRepository 搜索', () => {
  it('三字及以上中文走 FTS 并能命中', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    const hits = repo.search('特征值', 10)
    expect(hits.map((hit) => hit.id)).toEqual(['n2'])
    expect(hits[0].snippet).toContain('[特征值]')
    db.close()
  })

  it('两字中文回退 LIKE 仍能命中', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    const hits = repo.search('登录', 10)
    expect(hits.map((hit) => hit.id)).toContain('n4')
    expect(hits[0].snippet).toContain('[登录]')
    db.close()
  })

  it('英文关键词可命中', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    expect(repo.search('agent', 10).map((hit) => hit.id)).toEqual(['n1'])
    db.close()
  })

  it('普通关键词不会被当成 FTS 语法', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    expect(() => repo.search('"(', 10)).not.toThrow()
    expect(() => repo.search('NOT AND OR', 10)).not.toThrow()
    expect(() => repo.search('*', 10)).not.toThrow()
    db.close()
  })

  it('LIKE 回退转义 % 与 _', () => {
    const { db, repo } = seedDb()
    repo.bootstrap([{ id: 'p1', text: '进度 100% 完成', time: '—' }])

    expect(repo.search('100%', 10)).toHaveLength(1)
    expect(repo.search('%', 10)).toHaveLength(1)
    db.close()
  })

  it('短词多关键词必须同时命中', () => {
    const { db, repo } = seedDb()
    repo.bootstrap([
      { id: 'm1', text: '登录 修复 思路', time: '—' },
      { id: 'm2', text: '登录失败', time: '—' }
    ])

    expect(repo.search('登录 修复', 10).map((hit) => hit.id)).toEqual(['m1'])
    db.close()
  })

  it('长词搜索也能命中标签，与短词回退结果一致', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    expect(repo.search('产品思考', 10).map((hit) => hit.id)).toEqual(['n1'])
    db.close()
  })

  it('空查询返回空数组', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    expect(repo.search('   ', 10)).toEqual([])
    db.close()
  })
})

describe('NoteRepository 写入', () => {
  it('新建笔记后排在非置顶项之前并同步进 FTS 索引', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    const created = repo.create('新的检索测试笔记', '想法')
    expect(created.text).toBe('新的检索测试笔记')

    const page = repo.page(0, 10)
    expect(page.items[0].id).toBe('n1')
    expect(page.items[1].id).toBe(created.id)
    expect(repo.search('检索测试', 10).map((hit) => hit.id)).toContain(created.id)
    db.close()
  })

  it('切换置顶状态影响排序', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)

    repo.togglePin('n2')
    expect(repo.page(0, 1).items[0].id).toBe('n2')

    repo.togglePin('n2')
    expect(repo.page(0, 1).items[0].id).toBe('n1')
    db.close()
  })

  it('关闭后重开数据仍在', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-notes-'))
    dirs.push(dir)
    const file = join(dir, 'workstation.db')

    const first = openDatabase(file)
    migrate(first)
    new NoteRepository(first).bootstrap(notes)
    first.close()

    const second = openDatabase(file)
    migrate(second)
    expect(new NoteRepository(second).count()).toBe(4)
    second.close()
  })
})

describe('planSearch', () => {
  it('三字以上使用 FTS 短语', () => {
    expect(planSearch('特征值')).toMatchObject({ mode: 'fts', value: '"特征值"' })
  })

  it('少于三字回退 LIKE', () => {
    expect(planSearch('登录')?.mode).toBe('like')
  })

  it('转义引号避免语法错误', () => {
    expect(planSearch('abc"def')).toMatchObject({ mode: 'fts', value: '"abc""def"' })
  })

  it('空白输入返回 null', () => {
    expect(planSearch('  ')).toBeNull()
  })

  it('关键词超过上限时只取前 8 个，避免拼出超长 LIKE', () => {
    const raw = Array.from({ length: 20 }, (_, index) => `w${index}`).join(' ')
    expect(planSearch(raw)?.terms).toHaveLength(8)
  })
})

describe('NoteRepository 链接', () => {
  it('保存正文时建立出链与反向链接', () => {
    const { db, repo } = seedDb()
    const target = repo.create('线代 · 特征值\n三条性质')
    const source = repo.create('复习计划\n先看 [[线代 · 特征值]]')

    const links = repo.links(source.id)
    expect(links.outgoing).toHaveLength(1)
    expect(links.outgoing[0]).toMatchObject({
      title: '线代 · 特征值',
      status: 'ok',
      targetId: target.id
    })
    expect(repo.links(target.id).backlinks.map((note) => note.id)).toEqual([source.id])
    db.close()
  })

  it('更新正文会重写链接', () => {
    const { db, repo } = seedDb()
    const target = repo.create('目标笔记')
    const source = repo.create('来源\n[[目标笔记]]')

    repo.update(source.id, { text: '来源\n不再引用' })
    expect(repo.links(source.id).outgoing).toEqual([])
    expect(repo.links(target.id).backlinks).toEqual([])

    repo.update(source.id, { text: '来源\n重新引用 [[目标笔记]]' })
    expect(repo.links(target.id).backlinks.map((note) => note.id)).toEqual([source.id])
    db.close()
  })

  it('重名标题不建立链接并标记歧义', () => {
    const { db, repo } = seedDb()
    repo.create('重名\n第一篇')
    repo.create('重名\n第二篇')
    const source = repo.create('来源\n[[重名]]')

    expect(repo.links(source.id).outgoing[0]).toMatchObject({ status: 'ambiguous' })
    expect(repo.links(source.id).outgoing[0].targetId).toBeUndefined()
    db.close()
  })

  it('不存在的标题标记为缺失', () => {
    const { db, repo } = seedDb()
    const source = repo.create('来源\n[[不存在的笔记]]')
    expect(repo.links(source.id).outgoing[0]).toMatchObject({
      title: '不存在的笔记',
      status: 'missing'
    })
    db.close()
  })

  it('先写链接再新建同名目标时补建链接', () => {
    const { db, repo } = seedDb()
    const source = repo.create('来源\n[[后建目标]]')
    expect(repo.links(source.id).outgoing[0]).toMatchObject({ status: 'missing' })

    const target = repo.create('后建目标\n正文')
    expect(repo.links(source.id).outgoing[0]).toMatchObject({
      title: '后建目标',
      status: 'ok',
      targetId: target.id
    })
    expect(repo.links(target.id).backlinks.map((note) => note.id)).toEqual([source.id])
    db.close()
  })

  it('目标笔记改名后旧链接仍指向它', () => {
    const { db, repo } = seedDb()
    const target = repo.create('旧名字\n正文')
    const source = repo.create('来源\n[[旧名字]]')

    repo.update(target.id, { text: '新名字\n正文' })
    const link = repo.links(source.id).outgoing[0]
    expect(link).toMatchObject({ title: '旧名字', status: 'ok', targetId: target.id })
    expect(link.target?.text).toBe('新名字\n正文')
    expect(repo.links(target.id).backlinks.map((note) => note.id)).toEqual([source.id])
    db.close()
  })

  it('删除目标笔记后级联清掉链接', () => {
    const { db, repo } = seedDb()
    const target = repo.create('目标笔记')
    const source = repo.create('来源\n[[目标笔记]]')

    repo.remove(target.id)
    expect(repo.links(source.id).outgoing[0]).toMatchObject({ status: 'missing' })
    expect((db.prepare('SELECT COUNT(*) AS n FROM note_links').get() as { n: number }).n).toBe(0)
    db.close()
  })

  it('补全只返回唯一的笔记名并排除自己', () => {
    const { db, repo } = seedDb()
    const a = repo.create('项目计划\nA')
    repo.create('项目计划\nB')
    const c = repo.create('项目复盘\nC')

    expect(repo.titles('项目', 10, c.id)).toEqual([])
    expect(repo.titles('项目复盘', 10, a.id)).toEqual(['项目复盘'])
    expect(repo.titles('项目计划', 10, a.id)).toEqual([])
    db.close()
  })

  it('重开后链接仍在', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-notes-'))
    dirs.push(dir)
    const file = join(dir, 'workstation.db')

    const first = openDatabase(file)
    migrate(first)
    const repo = new NoteRepository(first)
    const target = repo.create('持久化目标')
    const source = repo.create('持久化来源\n[[持久化目标]]')
    first.close()

    const second = openDatabase(file)
    migrate(second)
    const reopened = new NoteRepository(second)
    expect(reopened.links(source.id).outgoing[0]).toMatchObject({
      status: 'ok',
      targetId: target.id
    })
    expect(reopened.links(target.id).backlinks.map((note) => note.id)).toEqual([source.id])
    second.close()
  })
})

describe('NoteRepository 编辑与删除', () => {
  it('更新正文后列表与全文索引都跟着变', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.update('n2', { text: '线代 · 特征向量的几何意义' })
    expect(repo.page(0, 10).items.find((note) => note.id === 'n2')?.text).toBe(
      '线代 · 特征向量的几何意义'
    )
    // FTS 由触发器同步：旧词查不到、新词查得到
    expect(repo.search('特征值', 10).some((hit) => hit.id === 'n2')).toBe(false)
    expect(repo.search('特征向量', 10).map((hit) => hit.id)).toContain('n2')
    db.close()
  })

  it('更新标签与置顶状态', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.update('n3', { tag: '提示词', pinned: true })
    const row = repo.page(0, 10).items.find((note) => note.id === 'n3')
    expect(row).toMatchObject({ tag: '提示词', pinned: true })
    db.close()
  })

  it('标签传空字符串表示清除', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.update('n1', { tag: '' })
    expect(repo.page(0, 10).items.find((note) => note.id === 'n1')?.tag).toBeUndefined()
    db.close()
  })

  it('删除后总数与搜索都不再返回它', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    repo.remove('n4')
    expect(repo.count()).toBe(3)
    expect(repo.search('session', 10)).toEqual([])
    expect(repo.page(0, 10).items.some((note) => note.id === 'n4')).toBe(false)
    db.close()
  })

  it('删除不存在的 id 不抛错', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    expect(() => repo.remove('missing')).not.toThrow()
    expect(repo.count()).toBe(4)
    db.close()
  })

  it('更新不存在的 id 返回 undefined 而不是写脏数据', () => {
    const { db, repo } = seedDb()
    repo.bootstrap(notes)
    expect(repo.update('missing', { text: '不存在' })).toBeUndefined()
    expect(repo.count()).toBe(4)
    db.close()
  })

  it('编辑后重新打开仍然保留修改', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-notes-'))
    dirs.push(dir)
    const file = join(dir, 'workstation.db')

    const first = openDatabase(file)
    migrate(first)
    const repo = new NoteRepository(first)
    repo.bootstrap(notes)
    repo.update('n2', { text: '改写后的正文' })
    repo.remove('n3')
    first.close()

    const second = openDatabase(file)
    migrate(second)
    const reopened = new NoteRepository(second)
    expect(reopened.page(0, 10).items.find((note) => note.id === 'n2')?.text).toBe('改写后的正文')
    expect(reopened.page(0, 10).items.some((note) => note.id === 'n3')).toBe(false)
    second.close()
  })
})

describe('NoteRepository 关系图谱', () => {
  it('返回笔记节点与已解析的双链', () => {
    const { db, repo } = seedDb()
    const target = repo.create('目标笔记\n正文')
    const source = repo.create('来源笔记\n[[目标笔记]]')

    const graph = repo.graph()

    expect(graph.nodes).toHaveLength(2)
    expect(graph.nodes.find((node) => node.id === target.id)?.title).toBe('目标笔记')
    expect(graph.edges).toEqual([{ sourceId: source.id, targetId: target.id, title: '目标笔记' }])
    db.close()
  })
})

describe('NoteRepository 链接写路径性能与历史边保留', () => {
  it('目标改名后新建无关带链笔记，不会抹掉历史已建立的链接边', () => {
    const { db, repo } = seedDb()
    const target = repo.create('旧名字\n正文')
    const source = repo.create('来源\n[[旧名字]]')
    expect(repo.links(target.id).backlinks).toHaveLength(1)

    repo.update(target.id, { text: '新名字\n正文' })
    // 新建一篇完全无关、只是带双链的笔记，此前触发 relinkIncoming 全量 DELETE 重插会把改名边抹掉
    repo.create('另一篇笔记\n[[别的目标]]')

    const link = repo.links(source.id).outgoing[0]
    expect(link).toMatchObject({ title: '旧名字', status: 'ok', targetId: target.id })
    expect(repo.links(target.id).backlinks.map((n) => n.id)).toEqual([source.id])
    db.close()
  })

  it('批量创建带双链笔记时，全表 nameIndex 扫描次数随 N 线性增长而非平方增长', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-notes-perf-'))
    dirs.push(dir)
    const db = openDatabase(join(dir, 'workstation.db'))
    migrate(db)
    const repo = new NoteRepository(db)

    const origSql = (
      repo as unknown as { sql: (q: string) => { all: (...args: unknown[]) => unknown[] } }
    ).sql.bind(repo)
    let fullScanSelects = 0
    ;(repo as unknown as { sql: unknown }).sql = (q: string) => {
      const stmt = origSql(q)
      if (!/SELECT id, body FROM notes WHERE id != \?/.test(q)) return stmt
      return new Proxy(stmt, {
        get(target, prop) {
          if (prop === 'all')
            return (...args: unknown[]) => {
              fullScanSelects++
              return target.all(...args)
            }
          return (target as unknown as Record<string | symbol, unknown>)[prop]
        }
      }) as typeof stmt
    }

    // 建 80 篇互相带链接的笔记（旧实现在这里产生 80×80 ≈ 6400 次全表 nameIndex 查询）
    const t0 = Date.now()
    for (let i = 0; i < 200; i++) {
      repo.create(`节点${i}\n[[节点${(i + 1) % 200}]]`)
    }
    expect(fullScanSelects).toBeLessThanOrEqual(400)
    expect(Date.now() - t0).toBeLessThan(5000)
    // 抽样验证链接依然正确建立
    const last = db.prepare("SELECT id FROM notes WHERE body LIKE '节点0%'").get() as { id: string }
    expect(repo.links(last.id).outgoing[0]?.status).toBe('ok')
    db.close()
  })
})

it('已建立的链接在后来出现同名笔记时仍保留原指向，新写入的同名引用不建边', () => {
  const { db, repo } = seedDb()
  const target1 = repo.create('同名主题\n第一篇')
  const earlySource = repo.create('早期来源\n[[同名主题]]')
  expect(repo.links(earlySource.id).outgoing[0]).toMatchObject({
    status: 'ok',
    targetId: target1.id
  })

  // 新建第二篇同名笔记（触发 relinkIncoming）：旧的有效边不能被删，新来源的重名引用不能乱建边
  repo.create('同名主题\n第二篇')
  const lateSource = repo.create('晚期来源\n[[同名主题]]')

  expect(repo.links(earlySource.id).outgoing[0]).toMatchObject({
    status: 'ok',
    targetId: target1.id
  })
  expect(repo.links(target1.id).backlinks.map((n) => n.id)).not.toContain(lateSource.id)
  db.close()
})
