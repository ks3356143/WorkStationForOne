const MAX_NAME = 60

/** 名称进 SQL、目录名与 CLI 参数，先卡死字符集。 */
export function assertSourceName(value: string): string {
  const name = value.trim()
  if (!name) throw new Error('源名称不能为空')
  if (name.length > MAX_NAME) throw new Error('源名称过长（最多 60 字）')
  if (!/^[A-Za-z0-9._-]+$/.test(name)) {
    throw new Error('源名称只能包含字母、数字、点、下划线与连字符')
  }
  return name
}
