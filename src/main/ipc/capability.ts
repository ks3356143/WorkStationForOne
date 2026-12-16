import { dialog, ipcMain, shell } from 'electron'
import type { CapabilityCenter } from '../capabilities'
import { scanRecommended } from '../capabilities/recommend'
import type { AuditLog } from '../db/audit'
import type { ExternalMcpSaveInput, McpToolApproval } from '@shared/ipc'
import { EXTERNAL_MCP_TARGETS, IPC_CHANNELS } from '@shared/ipc'
import { redactSensitiveText } from '@shared/redact'
import { assertBoolean, assertId, assertRecord, assertText } from '../validate'
import { recordSettings } from './settings-audit'

const IPC = IPC_CHANNELS
const MAX_ID = 240

/** 插件与 MCP 的 id 含 `name@market` 形式，比通用上限宽。 */
const assertLongId = (value: unknown, label: string) => assertId(value, label, MAX_ID)
const assertOptionalBoolean = (value: unknown) => value === true

function assertSaveInput(value: unknown): ExternalMcpSaveInput {
  const input = assertRecord(value, 'MCP 配置')
  if (typeof input.name !== 'string') throw new TypeError('MCP 名称无效')
  if (input.transport !== 'stdio' && input.transport !== 'http') {
    throw new TypeError('传输方式无效')
  }
  if (input.args !== undefined && !Array.isArray(input.args)) {
    throw new TypeError('MCP 参数无效')
  }
  for (const key of ['env', 'headers'] as const) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'object' || input[key] === null || Array.isArray(input[key])) {
        throw new TypeError(key === 'env' ? '环境变量无效' : 'Header 无效')
      }
    }
  }
  if (
    input.targets !== undefined &&
    !EXTERNAL_MCP_TARGETS.includes(input.targets as (typeof EXTERNAL_MCP_TARGETS)[number])
  ) {
    throw new TypeError('Agent 归属无效')
  }
  if (input.auth !== undefined && input.auth !== 'headers' && input.auth !== 'oauth') {
    throw new TypeError('认证方式无效')
  }
  return input as unknown as ExternalMcpSaveInput
}

function describe(input: ExternalMcpSaveInput): string {
  if (input.catalogId) return `catalog:${input.catalogId}`
  const base =
    input.transport === 'http' ? `http:${input.url ?? ''}` : `stdio:${input.command ?? ''}`
  const detail = input.targets && input.targets !== 'both' ? `${base} for=${input.targets}` : base
  return redactSensitiveText(detail, 200)
}

function assertAgentKind(value: unknown): 'claude' | 'codex' {
  if (value !== 'claude' && value !== 'codex') throw new TypeError('Agent 类型无效')
  return value
}

function assertDirection(value: unknown): 'up' | 'down' {
  if (value !== 'up' && value !== 'down') throw new TypeError('排序方向无效')
  return value
}

/**
 * 能力中心 IPC：只操作应用私有库与应用私有插件目录；
 * 审计只记录标题与配置摘要，不记录 env / header 的值。
 */
export function registerCapabilityHandlers(center: CapabilityCenter, audit?: AuditLog): void {
  const record = (title: string, detail: string) => recordSettings(audit, title, detail)

  ipcMain.handle(IPC.capabilityBuiltinTools, () => center.builtinTools())

  ipcMain.handle(IPC.capabilityToolSurface, () => center.toolSurface.bundle())

  ipcMain.handle(IPC.capabilityToolSet, (_event, agent: unknown, id: unknown, enabled: unknown) => {
    const target = assertAgentKind(agent)
    const toolId = assertId(id, '工具 id', 120)
    const next = center.toolSurface.setNative(target, toolId, assertBoolean(enabled, '开关'))
    record('工具面 · 原生工具', `${target}:${toolId} → ${enabled ? '启用' : '停用'}`)
    return next
  })

  ipcMain.handle(
    IPC.capabilityToolMove,
    (_event, agent: unknown, key: unknown, direction: unknown) => {
      const target = assertAgentKind(agent)
      const toolKey = assertId(key, '工具键', 240)
      const move = assertDirection(direction)
      const next = center.toolSurface.move(target, toolKey, move)
      record('工具面 · 排序', `${target}:${toolKey} ${move}`)
      return next
    }
  )

  ipcMain.handle(
    IPC.capabilityToolPrefer,
    (_event, agent: unknown, key: unknown, preferred: unknown) => {
      const target = assertAgentKind(agent)
      const toolKey = assertId(key, '工具键', 240)
      const next = center.toolSurface.setPreferred(
        target,
        toolKey,
        assertBoolean(preferred, '首选')
      )
      record('工具面 · 首选', `${target}:${toolKey} → ${preferred === true ? '首选' : '普通'}`)
      return next
    }
  )

  ipcMain.handle(IPC.capabilityToolNote, (_event, agent: unknown, key: unknown, note: unknown) => {
    const target = assertAgentKind(agent)
    const toolKey = assertId(key, '工具键', 240)
    const text = assertText(note, '用途说明', 200)
    const next = center.toolSurface.setNote(target, toolKey, text)
    // 说明正文可能含用户隐私，审计只记是否有内容。
    record('工具面 · 用途', `${target}:${toolKey} → ${text.trim() ? '有说明' : '已清空'}`)
    return next
  })

  ipcMain.handle(IPC.capabilityBuiltinToolSet, (_event, name: unknown, enabled: unknown) => {
    const tool = assertLongId(name, '工具名')
    const next = assertBoolean(enabled, '工具状态')
    const tools = center.setBuiltinTool(tool, next)
    record('builtin-tool', `${tool} → ${next ? 'enabled' : 'disabled'}`)
    return tools
  })

  ipcMain.handle(IPC.capabilityEnvironment, (_event, force: unknown) =>
    center.environment(force === true)
  )

  ipcMain.handle(IPC.capabilityCliRecommend, () => scanRecommended(process.env.PATH ?? ''))

  const assertCliRuntimeId = (value: unknown): string => {
    if (value !== 'uv' && value !== 'bun' && value !== 'node') {
      throw new TypeError('环境依赖 id 无效')
    }
    return value
  }
  const assertCliSource = (value: unknown): 'system' | 'managed' => {
    if (value !== 'system' && value !== 'managed') throw new TypeError('源无效')
    return value
  }

  ipcMain.handle(IPC.capabilityCliRuntimes, () => center.runtimeService.states())
  ipcMain.handle(IPC.capabilityCliSetSource, (_event, id: unknown, source: unknown) => {
    const runtimeId = assertCliRuntimeId(id)
    center.runtimeService.setSource(runtimeId, assertCliSource(source))
    record('cli-runtime', `${runtimeId} → ${String(source)}`)
    return center.runtimeService.states()
  })
  ipcMain.handle(IPC.capabilityCliInstall, async (_event, id: unknown) => {
    const runtimeId = assertCliRuntimeId(id)
    await center.runtimeService.install(runtimeId)
    record('cli-runtime', `${runtimeId} 托管安装`)
    return center.runtimeService.states()
  })
  ipcMain.handle(IPC.capabilityCliUninstall, (_event, id: unknown) => {
    const runtimeId = assertCliRuntimeId(id)
    center.runtimeService.uninstall(runtimeId)
    record('cli-runtime', `${runtimeId} 托管卸载`)
    return center.runtimeService.states()
  })
  ipcMain.handle(IPC.capabilityCliUpdates, () => center.runtimeService.updates())

  ipcMain.handle(IPC.capabilitySkillsList, () => center.plugins.list())

  ipcMain.handle(IPC.capabilitySkillsMarket, (_event, force: unknown) =>
    center.plugins.market(force === true)
  )

  ipcMain.handle(IPC.capabilitySkillsInstall, async (_event, pluginId: unknown) => {
    const id = assertLongId(pluginId, '插件 id')
    const installed = await center.plugins.install(id)
    record('skill.install', id)
    return installed
  })

  ipcMain.handle(IPC.capabilitySkillsUpdate, async (_event, pluginId: unknown) => {
    const id = assertLongId(pluginId, '插件 id')
    const updated = await center.plugins.update(id)
    record('skill.update', id)
    return updated
  })

  ipcMain.handle(IPC.capabilitySkillsRemove, async (_event, pluginId: unknown) => {
    const id = assertLongId(pluginId, '插件 id')
    await center.plugins.remove(id)
    center.toolSurface.remove('claude', `skill:${id}`)
    record('skill.remove', id)
  })

  ipcMain.handle(IPC.capabilitySkillsImportLocal, async () => {
    let source = process.env.WS_PICK_SKILL?.trim() ?? ''
    if (!source) {
      const result = await dialog.showOpenDialog({
        title: '导入本地技能或插件目录',
        properties: ['openDirectory']
      })
      if (result.canceled || !result.filePaths[0]) return null
      source = result.filePaths[0]
    }
    const plugin = center.plugins.importLocal(source)
    record('skill.import-local', `${plugin.name} · ${plugin.id}`)
    return plugin
  })

  ipcMain.handle(IPC.capabilitySkillsInspect, (_event, pluginId: unknown) =>
    center.plugins.inspectSkill(assertLongId(pluginId, '插件 id'))
  )

  ipcMain.handle(IPC.capabilitySkillsOpenFolder, async (_event, pluginId: unknown) => {
    const folder = center.plugins.folderFor(assertLongId(pluginId, '插件 id'))
    const error = await shell.openPath(folder)
    if (error) throw new Error(error)
  })

  ipcMain.handle(
    IPC.capabilitySkillsSetEnabled,
    (_event, pluginId: unknown, enabled: unknown, trust: unknown) => {
      const id = assertLongId(pluginId, '插件 id')
      const next = assertBoolean(enabled, '插件状态')
      const updated = center.plugins.setEnabled(id, next, assertOptionalBoolean(trust))
      record(next ? 'skill.enable' : 'skill.disable', id)
      return updated
    }
  )

  ipcMain.handle(IPC.capabilityMcpList, () => center.mcp.list())

  ipcMain.handle(IPC.capabilityMcpCatalog, () => center.mcp.catalog())

  ipcMain.handle(IPC.capabilityMcpAdd, (_event, value: unknown) => {
    const input = assertSaveInput(value)
    const created = center.mcp.add(input)
    record('mcp.add', `${created.name} · ${describe(input)}`)
    return created
  })

  ipcMain.handle(IPC.capabilityMcpUpdate, (_event, id: unknown, value: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    const input = assertSaveInput(value)
    const updated = center.mcp.update(target, input)
    record('mcp.update', `${updated.name} · ${describe(input)}`)
    return updated
  })

  ipcMain.handle(IPC.capabilityMcpRemove, (_event, id: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    center.mcp.remove(target)
    // 排序行不依赖外键：显式清掉，避免同名新 Server 继承旧顺序
    center.toolSurface.remove('claude', `mcp:${target}`)
    center.toolSurface.remove('codex', `mcp:${target}`)
    record('mcp.remove', target)
  })

  ipcMain.handle(
    IPC.capabilityMcpSetEnabled,
    (_event, id: unknown, enabled: unknown, trust: unknown) => {
      const target = assertLongId(id, 'MCP Server id')
      const next = assertBoolean(enabled, 'MCP 状态')
      const updated = center.mcp.setEnabled(target, next, assertOptionalBoolean(trust))
      record(next ? 'mcp.enable' : 'mcp.disable', updated.name)
      return updated
    }
  )

  ipcMain.handle(IPC.capabilityMcpTest, async (_event, id: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    const tested = await center.mcp.test(target)
    record(
      'mcp.test',
      tested.lastError
        ? `${tested.name} · ${tested.lastError}`
        : `${tested.name} · ${tested.toolNames.length} tools`
    )
    return tested
  })

  ipcMain.handle(IPC.capabilityMcpOAuthLogin, async (_event, id: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    const name = center.repository.findMcpServer(target)?.name ?? target
    const result = await center.mcp.login(target)
    record(
      result.ok ? 'mcp.oauth-login' : 'mcp.oauth-login-failed',
      result.ok ? name : `${name} · ${result.message.slice(0, 120)}`
    )
    return result
  })

  ipcMain.handle(IPC.capabilityMcpOAuthLogout, (_event, id: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    const name = center.repository.findMcpServer(target)?.name ?? target
    center.mcp.logout(target)
    record('mcp.oauth-logout', name)
  })

  ipcMain.handle(
    IPC.capabilityMcpSetToolPolicy,
    (_event, id: unknown, toolName: unknown, approval: unknown) => {
      const target = assertLongId(id, 'MCP Server id')
      const tool = assertLongId(toolName, '工具名')
      if (approval !== 'allow' && approval !== 'ask' && approval !== 'deny') {
        throw new TypeError('工具权限无效')
      }
      const updated = center.mcp.setToolPolicy(target, tool, approval as McpToolApproval)
      record('mcp.tool-policy', `${updated.name} · ${tool} · ${approval}`)
      return updated
    }
  )

  ipcMain.handle(IPC.capabilityMcpImport, (_event, text: unknown) => {
    if (typeof text !== 'string') throw new TypeError('MCP 配置文本无效')
    if (text.length > 200_000) throw new TypeError('MCP 配置过大')
    const result = center.mcp.importConfig(text)
    record('mcp.import', `${result.added.length} added / ${result.skipped.length} skipped`)
    return result
  })

  ipcMain.handle(IPC.capabilityMcpExport, () => center.mcp.exportConfig())

  ipcMain.handle(IPC.capabilityMcpCheckUpdates, () => center.mcp.checkUpdates())

  ipcMain.handle(IPC.capabilityMcpApplyUpdate, async (_event, id: unknown) => {
    const target = assertLongId(id, 'MCP Server id')
    const updated = await center.mcp.applyUpdate(target)
    record('mcp.update', `${updated.name} · ${updated.version}`)
    return updated
  })
}
