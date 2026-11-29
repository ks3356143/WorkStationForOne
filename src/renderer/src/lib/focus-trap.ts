/** 只拦截 Tab 首尾循环；中间位置返回 null，保留浏览器原生顺序与焦点可见性规则。 */
export function nextTabbable(
  nodes: readonly HTMLElement[],
  active: Element | null,
  shiftKey: boolean
): HTMLElement | null {
  if (nodes.length === 0) return null
  const activeIndex = active ? nodes.indexOf(active as HTMLElement) : -1
  if (activeIndex < 0) return shiftKey ? (nodes[nodes.length - 1] ?? null) : (nodes[0] ?? null)
  if (shiftKey && activeIndex === 0) return nodes[nodes.length - 1] ?? null
  if (!shiftKey && activeIndex === nodes.length - 1) return nodes[0] ?? null
  return null
}
