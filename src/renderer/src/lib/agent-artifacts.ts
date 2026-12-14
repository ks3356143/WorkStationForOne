import type { ChatMessage } from '../types'

/** 从写入类工具的首行 meta 收集产物路径：剥工作区根、排除绝对路径与 ..、按首次出现去重。 */
export function collectArtifacts(
  workspace: string | undefined,
  thread: ChatMessage[]
): { path: string; name: string }[] {
  const root = workspace?.replaceAll('\\', '/').replace(/\/+$/, '')
  const seen = new Set<string>()
  const result: { path: string; name: string }[] = []
  for (const message of thread) {
    for (const tool of message.tools ?? []) {
      if (!/write|edit|patch/i.test(tool.name)) continue
      const raw = tool.meta.split(/\r?\n/)[0]?.trim() ?? ''
      const pathLike = raw.includes('/') || raw.includes('\\') || /\.[A-Za-z0-9]{1,8}$/.test(raw)
      if (!raw || !pathLike) continue
      const normalized = raw.replaceAll('\\', '/')
      let path = normalized
      if (root && normalized.startsWith(`${root}/`)) path = normalized.slice(root.length + 1)
      else if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/')) continue
      if (path.includes('..') || seen.has(path)) continue
      seen.add(path)
      result.push({ path, name: path.split('/').at(-1) ?? path })
    }
  }
  return result
}
