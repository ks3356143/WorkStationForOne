export const LIST_NAME_MAX = 80

export function listNameError(raw: string, existing: string[], current: string): string | null {
  const name = raw.trim()
  if (!name) return '清单名不能为空'
  if (name.length > LIST_NAME_MAX) return `清单名最多 ${LIST_NAME_MAX} 字`
  if (name !== current && existing.includes(name)) return '已存在同名清单'
  return null
}
