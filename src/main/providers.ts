import { safeStorage } from 'electron'
import type {
  ProviderModelsInput,
  ProviderModelsResult,
  ProviderProfileRecord,
  ProviderSaveInput,
  ProviderTarget,
  ProviderTestInput,
  ProviderTestResult,
  ProviderWireApi
} from '@shared/ipc'
import type { ProviderRepository } from './db/providers'
import { listProviderModels, testProviderConnection } from './provider-connection'

export interface ProviderRuntime {
  baseUrl: string
  model: string
  token: string
  target: ProviderTarget
  wireApi: ProviderWireApi
}

export class ProviderService {
  constructor(private readonly repository: ProviderRepository) {}

  list(): ProviderProfileRecord[] {
    return this.repository.list()
  }

  save(input: ProviderSaveInput): ProviderProfileRecord {
    let token: Buffer | undefined
    if (input.apiKey) {
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error('系统加密不可用，无法安全保存 API Key')
      }
      token = safeStorage.encryptString(input.apiKey)
    }
    const saved = this.repository.save(input, token)
    this.repository.setActive(saved.target, saved.id)
    return { ...saved, active: true }
  }

  setActive(target: ProviderTarget, id: string | null): void {
    this.repository.setActive(target, id)
  }

  /** 取本次测试 / 列模型用的 Key：显式填写优先，复用库内 Key 时要求 Base URL 与存档一致。 */
  private resolveToken(input: {
    id?: string
    target: ProviderTarget
    baseUrl: string
    apiKey?: string
  }): { token?: string; message?: string } {
    const typed = input.apiKey?.trim()
    if (typed) return { token: typed }
    if (!input.id) return { message: '没有可用的 API Key，请先填写' }
    const profile = this.repository
      .list()
      .find((item) => item.id === input.id && item.target === input.target)
    if (!profile) return { message: '找不到这个 Provider 配置' }
    let storedHost = ''
    let inputHost = ''
    try {
      storedHost = new URL(profile.baseUrl).hostname
      inputHost = new URL(input.baseUrl).hostname
    } catch {
      return { message: 'Base URL 无效' }
    }
    if (storedHost !== inputHost) {
      return { message: 'Base URL 与已保存的 Provider 主机不一致，请重新填写 API Key' }
    }
    if (!safeStorage.isEncryptionAvailable()) {
      return { message: '系统加密不可用，无法读取 Provider API Key' }
    }
    const encrypted = this.repository.secretFor(input.id, input.target)
    if (!encrypted) return { message: '没有可用的 API Key，请先填写' }
    try {
      return { token: safeStorage.decryptString(encrypted) }
    } catch {
      return { message: '凭据无法解密，请重新填写 API Key' }
    }
  }

  async testConnection(input: ProviderTestInput): Promise<ProviderTestResult> {
    const resolved = this.resolveToken(input)
    if (!resolved.token) {
      return {
        ok: false,
        latencyMs: 0,
        message: resolved.message ?? '没有可用的 API Key，请先填写'
      }
    }
    return testProviderConnection({
      target: input.target,
      wireApi: input.wireApi,
      baseUrl: input.baseUrl,
      model: input.model,
      token: resolved.token
    })
  }

  async listModels(input: ProviderModelsInput): Promise<ProviderModelsResult> {
    const resolved = this.resolveToken(input)
    if (!resolved.token) {
      return {
        ok: false,
        models: [],
        latencyMs: 0,
        message: resolved.message ?? '没有可用的 API Key，请先填写'
      }
    }
    return listProviderModels({
      target: input.target,
      wireApi: input.wireApi,
      baseUrl: input.baseUrl,
      token: resolved.token
    })
  }

  /** 自定义 provider 的运行时配置；没有激活配置时返回 undefined（继承 CLI）。 */
  runtime(target: ProviderTarget): ProviderRuntime | undefined {
    const active = this.repository.activeSecret(target)
    if (!active) return undefined
    if (!active.token) {
      throw new Error('Provider 缺少 API Key，请先在设置中填写')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('系统加密不可用，无法读取 Provider API Key')
    }
    let token: string
    try {
      token = safeStorage.decryptString(active.token)
    } catch {
      throw new Error('Provider 凭据无法解密，请重新填写 API Key')
    }
    return {
      baseUrl: active.profile.baseUrl,
      model: active.profile.model,
      token,
      target: active.profile.target,
      // Codex CLI 0.166 起移除了 Chat，历史 chat 配置按 Responses 运行。
      wireApi: active.profile.target === 'codex' ? 'responses' : active.profile.wireApi
    }
  }
}
