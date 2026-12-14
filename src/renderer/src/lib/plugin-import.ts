import type { LocalScanRecord, PluginAgent } from '@shared/ipc'

export type ImportKind = 'markets' | 'plugins'

export interface ImportSelection {
  markets: string[]
  plugins: string[]
}

export const EMPTY_IMPORT_SELECTION: ImportSelection = { markets: [], plugins: [] }

export function toggleImportSelection(
  current: ImportSelection,
  kind: ImportKind,
  id: string
): ImportSelection {
  const list = current[kind]
  return {
    ...current,
    [kind]: list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
  }
}

/** 勾选是跨 Agent 共享的，提交前必须按当前 Agent 的扫描结果过滤掉不存在的项。 */
export function localImportPayload(
  scan: LocalScanRecord[] | null,
  agent: PluginAgent,
  selection: ImportSelection
): { markets: string[]; plugins: string[] } {
  const record = scan?.find((item) => item.agent === agent)
  return {
    markets: selection.markets.filter((id) => record?.marketplaces.some((m) => m.name === id)),
    plugins: selection.plugins.filter((id) => record?.plugins.some((p) => p.id === id))
  }
}

export interface LocalImportOutcome {
  importedMarkets: string[]
  importedPlugins: string[]
  skipped: Array<{ id: string; reason: string }>
}

export function localImportSummary(outcome: LocalImportOutcome): string {
  const skipped = outcome.skipped.length
  return `导入 ${outcome.importedMarkets.length} 个市场、${outcome.importedPlugins.length} 个插件${
    skipped > 0 ? ` · ${skipped} 项跳过` : ''
  }`
}
