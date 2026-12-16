import { ipcMain } from 'electron'
import type {
  ProviderModelsInput,
  ProviderSaveInput,
  ProviderTarget,
  ProviderTestInput,
  ProviderWireApi
} from '@shared/ipc'
import { IPC_CHANNELS } from '@shared/ipc'
import { selectFallback } from '@shared/provider-routing'
import { assertFilled, assertRecord } from '../validate'
import type { ProviderService } from '../providers'

const IPC = IPC_CHANNELS
const MAX_ID = 120
const MAX_NAME = 80
const MAX_URL = 500
const MAX_MODEL = 120
const MAX_KEY = 500

function assertSaveInput(value: unknown): ProviderSaveInput {
  const record = assertRecord(value, 'Provider 参数')
  const connection = assertConnectionFields(record)
  const result: ProviderSaveInput = {
    ...connection,
    name: assertFilled(record.name, '名称', MAX_NAME)
  }
  const priority = record.priority
  if (priority !== undefined) {
    if (typeof priority !== 'number' || !Number.isFinite(priority)) {
      throw new TypeError('优先级无效')
    }
    result.priority = priority
  }
  return result
}

function assertTestInput(value: unknown): ProviderTestInput {
  return assertConnectionFields(assertRecord(value, 'Provider 参数'))
}

function assertModelsInput(value: unknown): ProviderModelsInput {
  return assertConnectionBase(assertRecord(value, 'Provider 参数'))
}

function assertConnectionBase(input: Record<string, unknown>): Omit<ProviderTestInput, 'model'> {
  const baseUrl = assertFilled(input.baseUrl, 'Base URL', MAX_URL)
  let parsed: URL
  try {
    parsed = new URL(baseUrl)
  } catch {
    throw new TypeError('Base URL 无效')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new TypeError('Base URL 只支持 http(s)')
  }
  const loopback =
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === 'localhost' ||
    parsed.hostname === '[::1]'
  if (parsed.protocol === 'http:' && !loopback) {
    throw new TypeError('Base URL 必须使用 HTTPS（本机回环地址除外）')
  }

  const target = assertTarget(input.target)
  const wireApi = assertWireApi(input.wireApi)
  // Codex CLI 0.166 起移除了 Chat Completions 适配，只接受 Responses。
  if (target === 'codex' && wireApi !== 'responses') {
    throw new TypeError('当前 Codex CLI 只支持 Responses 协议')
  }

  const result: Omit<ProviderTestInput, 'model'> = {
    target,
    wireApi,
    baseUrl
  }
  if (input.id !== undefined) result.id = assertFilled(input.id, 'Provider id', MAX_ID)
  if (input.apiKey !== undefined) {
    if (typeof input.apiKey !== 'string') throw new TypeError('API Key 无效')
    const apiKey = input.apiKey.trim()
    if (apiKey.length > MAX_KEY) throw new TypeError('API Key 过长')
    if (apiKey) result.apiKey = apiKey
  }
  return result
}

function assertConnectionFields(input: Record<string, unknown>): ProviderTestInput {
  return {
    ...assertConnectionBase(input),
    model: assertFilled(input.model, '模型', MAX_MODEL)
  }
}

function assertTarget(value: unknown): ProviderTarget {
  if (value !== 'claude' && value !== 'codex') throw new TypeError('Provider 目标无效')
  return value
}

function assertWireApi(value: unknown): ProviderWireApi {
  if (value !== 'responses' && value !== 'chat') throw new TypeError('Provider 协议无效')
  return value
}

function assertActiveId(value: unknown): string | null {
  if (value === null) return null
  return assertFilled(value, 'Provider id', MAX_ID)
}

export const providerValidators = {
  assertSaveInput,
  assertTestInput,
  assertModelsInput,
  assertActiveId,
  assertTarget,
  assertWireApi
}

export function registerProviderHandlers(service: ProviderService): void {
  ipcMain.handle(IPC.providerList, () => service.list())
  ipcMain.handle(IPC.providerSave, (_event, value: unknown) => service.save(assertSaveInput(value)))
  ipcMain.handle(IPC.providerSetActive, (_event, target: unknown, value: unknown) => {
    service.setActive(assertTarget(target), assertActiveId(value))
  })
  ipcMain.handle(IPC.providerTest, (_event, value: unknown) =>
    service.testConnection(assertTestInput(value))
  )
  ipcMain.handle(IPC.providerModels, (_event, value: unknown) =>
    service.listModels(assertModelsInput(value))
  )
  ipcMain.handle(IPC.providerFallbackFor, (_event, target: unknown) => {
    const t = assertTarget(target)
    const profiles = service.list().filter((p) => p.target === t)
    const activeId = profiles.find((p) => p.active)?.id ?? null
    const fallback = selectFallback(
      profiles.map((p) => ({ id: p.id, priority: p.priority, createdAt: p.createdAt })),
      activeId
    )
    if (!fallback) return null
    const profile = profiles.find((p) => p.id === fallback.id)
    return profile ? { id: profile.id, name: profile.name } : null
  })
}
