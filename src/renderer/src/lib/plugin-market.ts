import type { InstalledPluginRecord, SkillMarketSnapshot } from '@shared/ipc'

/** 安装 / 移除后只改目标条目的 installed，其余条目与快照元数据原样保留。 */
export function markMarketInstalled(
  snapshot: SkillMarketSnapshot | null,
  pluginId: string,
  installed: boolean
): SkillMarketSnapshot | null {
  if (!snapshot) return snapshot
  return {
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.pluginId === pluginId ? { ...entry, installed } : entry
    )
  }
}

export function skillFilePreview(files: string[]): { visible: string[]; overflow: number } {
  return { visible: files.slice(0, 40), overflow: Math.max(0, files.length - 40) }
}

export function codexPluginVersionLine(plugin: InstalledPluginRecord): string {
  const version = plugin.version || '未标注版本'
  return plugin.syncedSkills.length > 0
    ? `${version} · 已同步 ${plugin.syncedSkills.length} 个 skill`
    : version
}
