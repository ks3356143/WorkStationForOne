import { ipcMain } from 'electron'
import type { PromptTemplateRepository } from '../db/prompt-templates'
import type { AuditLog } from '../db/audit'
import { IPC_CHANNELS } from '@shared/ipc'
import { assertRecord, assertText } from '../validate'
import { recordSettings } from './settings-audit'

const IPC = IPC_CHANNELS

function assertId(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('模板 id 无效')
  return value
}

function assertSaveInput(value: unknown): { id?: string; name: string; body: string } {
  const input = assertRecord(value, '模板参数')
  const name = assertText(input.name, '模板名称', 80)
  const body = assertText(input.body, '模板正文', 20_000)
  const id = input.id === undefined ? undefined : assertId(input.id)
  return { ...(id ? { id } : {}), name, body }
}

/** Composer `/` 提示词模板的 IPC。 */
export function registerPromptHandlers(prompts: PromptTemplateRepository, audit?: AuditLog): void {
  ipcMain.handle(IPC.promptsList, () => prompts.list())
  ipcMain.handle(IPC.promptsSave, (_event, value: unknown) => {
    const input = assertSaveInput(value)
    const saved = prompts.save(input)
    recordSettings(
      audit,
      '提示词模板',
      `${input.id ? '更新' : '新建'} · ${saved.id} · ${saved.name}`
    )
    return saved
  })
  ipcMain.handle(IPC.promptsRemove, (_event, value: unknown) => {
    const id = assertId(value)
    const removed = prompts.remove(id)
    if (removed) recordSettings(audit, '提示词模板', `删除 · ${id}`)
    return removed
  })
}

export const promptHandlerValidators = { assertId, assertSaveInput }
