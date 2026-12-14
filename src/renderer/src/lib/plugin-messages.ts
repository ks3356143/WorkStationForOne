const COMPONENT_LABELS: Record<string, string> = {
  skills: '技能',
  commands: '命令',
  agents: '子代理',
  hooks: 'hooks',
  mcp: 'MCP'
}

export function componentLabel(component: string): string {
  return COMPONENT_LABELS[component] ?? component
}

export function skillRemoveConfirmKey(id: string): string {
  return `skill:${id}`
}

export function pluginRemoveConfirmKey(id: string): string {
  return `plug:${id}`
}

export function skillRemoveLabel(id: string, confirmKey: string): string {
  return confirmKey === skillRemoveConfirmKey(id) ? '确认移除' : '移除'
}

export function pluginRemoveLabel(id: string, confirmKey: string): string {
  return confirmKey === pluginRemoveConfirmKey(id) ? '确认卸载' : '卸载'
}

export interface PluginSourceForm {
  name: string
  url: string
  ref: string
}

/** 名称与地址必填（trim 后非空），分支可选；不合法返回 null 由调用方提示。 */
export function pluginSourceInput(form: PluginSourceForm): PluginSourceForm | null {
  const name = form.name.trim()
  const url = form.url.trim()
  if (!name || !url) return null
  return { name, url, ref: form.ref.trim() }
}
