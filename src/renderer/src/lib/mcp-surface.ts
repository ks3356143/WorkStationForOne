import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  ToolSurfaceMcpRecord
} from '@shared/ipc'

const GROUP_HINT = '首选分组固定置顶；先取消 ★ 再和其它项换位'

/** 首选组固定置顶：只有换位会跨越首选/非首选边界时才提示先取消 ★。 */
export function mcpMoveTitle(
  surface: ToolSurfaceMcpRecord[],
  index: number,
  direction: 'up' | 'down'
): string | undefined {
  const neighbor = direction === 'up' ? index - 1 : index + 1
  const current = surface[index]
  if (!current || neighbor < 0 || neighbor >= surface.length) return undefined
  return current.preferred !== surface[neighbor]?.preferred ? GROUP_HINT : undefined
}

export function markMcpUpdated(
  list: ExternalMcpUpdateInfo[],
  updated: ExternalMcpServerRecord
): ExternalMcpUpdateInfo[] {
  return list.map((item) =>
    item.id === updated.id ? { ...item, currentVersion: updated.version, hasUpdate: false } : item
  )
}
