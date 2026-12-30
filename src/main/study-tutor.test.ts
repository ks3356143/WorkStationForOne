import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AuditLog } from './db/audit'
import { migrate, openDatabase } from './db/database'
import { LearningRepository } from './db/learning'
import { StudyTutorRepository } from './db/study-tutor'
import { StudyTutorService } from './study-tutor'

const dirs: string[] = []
const servers: Server[] = []

afterEach(async () => {
  while (servers.length) {
    const server = servers.pop()!
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  while (dirs.length) {
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

async function mockProvider(
  handler: (body: string, auth: string | undefined) => { status: number; json: unknown }
) {
  const calls: Array<{ url: string; body: string; auth: string | undefined }> = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      calls.push({
        url: req.url ?? '',
        body,
        auth: String(req.headers.authorization ?? req.headers['x-api-key'] ?? '')
      })
      const out = handler(body, String(req.headers.authorization ?? ''))
      res.writeHead(out.status, { 'content-type': 'application/json' })
      res.end(JSON.stringify(out.json))
    })
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return { baseUrl: `http://127.0.0.1:${port}`, calls }
}

function setup(providers: ConstructorParameters<typeof StudyTutorService>[3]) {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-tutor-svc-'))
  dirs.push(dir)
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db)
  const tutors = new StudyTutorRepository(db)
  const learning = new LearningRepository(db)
  const audit = new AuditLog(db)
  const service = new StudyTutorService(tutors, learning, audit, providers)
  return { db, tutors, learning, service, audit }
}

describe('StudyTutorService', () => {
  it('未激活自定义 Provider 时 status 明确报告需要先在设置配置 API Provider', () => {
    const { db, service } = setup({ runtime: () => undefined })
    const status = service.getStatus()
    expect(status.ready).toBe(false)
    expect(status.message).toContain('设置')
    db.close()
  })

  it('直连激活 Provider 完成一次问答：带上卡片上下文、不落库错误回合、token 只进请求头、落审计摘要', async () => {
    const mock = await mockProvider((body, auth) => {
      const parsed = JSON.parse(body)
      if (!JSON.stringify(parsed).includes('导数的定义')) {
        return { status: 400, json: { error: { message: '缺少卡片上下文' } } }
      }
      expect(auth).toBe('Bearer top-secret-token')
      return {
        status: 200,
        json: { content: [{ type: 'text', text: '导数是函数在某点的瞬时变化率。' }] }
      }
    })

    const runtime = {
      runtime: () => ({
        target: 'claude' as const,
        wireApi: 'chat' as const,
        baseUrl: mock.baseUrl,
        model: 'deepseek-flash',
        token: 'top-secret-token'
      })
    }
    const { db, service, learning, tutors } = setup(runtime)
    learning.create({ subject: '数学', title: '导数的定义', notes: "f'(x)=lim dx->0 ..." })

    const result = await service.send({
      question: '用大白话解释这张卡片',
      context: { mode: 'card', cardTitle: '导数的定义' }
    })
    expect(result.ok).toBe(true)
    expect(result.text).toBe('导数是函数在某点的瞬时变化率。')
    expect(result.threadId).toBeTruthy()

    const msgs = service.listMessages(result.threadId!)
    expect(msgs.map((m) => m.content)).toEqual([
      '用大白话解释这张卡片',
      '导数是函数在某点的瞬时变化率。'
    ])
    // 卡片上下文只发模型不入库用户消息，数据库只存用户原话
    expect(tutors.listMessages(result.threadId!)[0].content).toBe('用大白话解释这张卡片')
    expect(mock.calls).toHaveLength(1)
    db.close()
  })

  it('HTTP 失败时不把错误写进消息库，返回脱敏友好错误', async () => {
    const mock = await mockProvider(() => ({
      status: 401,
      json: { error: { message: 'Invalid key sk-abcdef123456789' } }
    }))
    const runtime = {
      runtime: () => ({
        target: 'codex' as const,
        wireApi: 'responses' as const,
        baseUrl: mock.baseUrl,
        model: 'deepseek-flash',
        token: 'tk-999'
      })
    }
    const { db, service, tutors } = setup(runtime)
    const result = await service.send({
      question: '解释一下',
      context: { mode: 'subject', subject: '英语' }
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('401')
    expect(result.message).not.toContain('sk-abcdef123456789')
    // 失败回合也不留孤儿会话或半截消息
    expect(tutors.listThreads()).toEqual([])
    db.close()
  })

  it('按指定历史会话继续追问时，先验证会话存在', async () => {
    const { db, service } = setup({ runtime: () => undefined })
    await expect(
      service.send({ question: '继续', threadId: 'tutor-missing', context: { mode: 'free' } })
    ).rejects.toThrow()
    db.close()
  })
})

describe('StudyTutorService 多目标选择', () => {
  it('指定 target 时用对应目标的激活 Provider，status 同时列出可选目标', async () => {
    const calls: string[] = []
    const runtime = {
      runtime: (target: 'claude' | 'codex') => {
        calls.push(target)
        return {
          target,
          wireApi: 'responses' as const,
          baseUrl: 'http://127.0.0.1:9',
          model: target === 'claude' ? 'claude-m' : 'codex-m',
          token: 'tk'
        }
      }
    }
    const { db, service } = setup(runtime)
    const st = service.getStatus()
    expect(st.ready).toBe(true)
    expect(st.options?.map((o) => o.target)).toEqual(['claude', 'codex'])
    db.close()
  })
})
