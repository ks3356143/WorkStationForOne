import { createServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { migrate, openDatabase } from './db/database'
import { ProviderRepository } from './db/providers'
import { ProviderService } from './providers'

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((value: string) => Buffer.from(`enc:${value}`)),
    decryptString: vi.fn((value: Buffer) => value.toString().replace('enc:', ''))
  }
}))

const dirs: string[] = []

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-provider-service-'))
  dirs.push(dir)
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db)
  return { db, service: new ProviderService(new ProviderRepository(db)) }
}

beforeEach(() => {
  vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(true)
})

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

describe('ProviderService', () => {
  it('加密保存 Key，激活后 runtime 返回解密后的配置', () => {
    const { db, service } = setup()
    const saved = service.save({
      name: 'DeepSeek',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'deepseek-v4-flash',
      apiKey: 'sk-test'
    })

    expect(saved).toMatchObject({ active: true, hasToken: true })
    expect(safeStorage.encryptString).toHaveBeenCalledWith('sk-test')
    expect(service.runtime('claude')).toEqual({
      baseUrl: 'http://127.0.0.1:23333',
      model: 'deepseek-v4-flash',
      token: 'sk-test',
      target: 'claude',
      wireApi: 'responses'
    })

    service.setActive('claude', null)
    expect(service.runtime('claude')).toBeUndefined()
    db.close()
  })

  it('编辑时省略 Key 会保留旧 Key', () => {
    const { db, service } = setup()
    const saved = service.save({
      name: 'DeepSeek',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm',
      apiKey: 'keep'
    })
    service.save({
      id: saved.id,
      name: '改名',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm2'
    })
    expect(service.runtime('claude')?.token).toBe('keep')
    db.close()
  })

  it('系统加密不可用时拒绝保存 Key', () => {
    const { db, service } = setup()
    vi.mocked(safeStorage.isEncryptionAvailable).mockReturnValue(false)
    expect(() =>
      service.save({
        name: 'x',
        target: 'claude',
        wireApi: 'responses',
        baseUrl: 'http://x',
        model: 'm',
        apiKey: 'secret'
      })
    ).toThrow(/加密/)
    db.close()
  })

  it('旧 Codex Chat 配置按 Responses 运行，避免 CLI 启动即失败', () => {
    const { db, service } = setup()
    service.save({
      name: '旧 Codex',
      target: 'codex',
      wireApi: 'chat',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      apiKey: 'old'
    })

    expect(service.runtime('codex')).toMatchObject({ target: 'codex', wireApi: 'responses' })
    db.close()
  })

  it('模型列表复用已保存的 Key', async () => {
    const { db, service } = setup()
    const server = createServer((req, res) => {
      req.resume()
      if (req.url === '/v1/models') {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: 'saved-model' }] }))
        return
      }
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end('{}')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('测试服务器没有端口')
    const baseUrl = `http://127.0.0.1:${address.port}`
    try {
      const saved = service.save({
        name: 'Claude 代理',
        target: 'claude',
        wireApi: 'responses',
        baseUrl,
        model: 'm',
        apiKey: 'keep'
      })
      const result = await service.listModels({
        id: saved.id,
        target: 'claude',
        wireApi: 'responses',
        baseUrl
      })
      expect(result).toMatchObject({ ok: true, models: ['saved-model'] })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
      db.close()
    }
  })

  it('没有 Key 时不发请求并明确拒绝', async () => {
    const { db, service } = setup()
    const result = await service.listModels({
      target: 'codex',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:1'
    })
    expect(result).toMatchObject({ ok: false, models: [] })
    expect(result.message).toContain('API Key')
    db.close()
  })

  it('复用已保存 Key 时要求 Base URL 主机与存档一致', async () => {
    const { db, service } = setup()
    const saved = service.save({
      name: '代理',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm',
      apiKey: 'keep'
    })
    const result = await service.listModels({
      id: saved.id,
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'https://attacker.example/v1'
    })
    expect(result).toMatchObject({ ok: false, models: [] })
    expect(result.message).toContain('不一致')
    db.close()
  })

  it('凭据解密失败时给出可读提示而不是抛原始异常', async () => {
    const { db, service } = setup()
    const saved = service.save({
      name: '代理',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm',
      apiKey: 'keep'
    })
    vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
      throw new Error('dpapi broken')
    })
    const result = await service.testConnection({
      id: saved.id,
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm'
    })
    expect(result).toMatchObject({ ok: false })
    expect(result.message).toContain('无法解密')
    db.close()
  })

  it('runtime 解密失败抛出可读错误', () => {
    const { db, service } = setup()
    service.save({
      name: '代理',
      target: 'claude',
      wireApi: 'responses',
      baseUrl: 'http://127.0.0.1:23333',
      model: 'm',
      apiKey: 'keep'
    })
    vi.mocked(safeStorage.decryptString).mockImplementationOnce(() => {
      throw new Error('dpapi broken')
    })
    expect(() => service.runtime('claude')).toThrow(/无法解密/)
    db.close()
  })
})
