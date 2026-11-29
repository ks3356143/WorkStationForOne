/** 跨列移动后按任务身份找回新挂载的按钮，而不是依赖原节点引用。 */
export function focusPlanningTask(root: ParentNode | null, taskId: string): boolean {
  if (!root || !taskId) return false
  const nodes = root.querySelectorAll<HTMLElement>('.w1-planrow[data-task-id]')
  for (const node of nodes) {
    if (node.dataset.taskId !== taskId) continue
    node.focus()
    return true
  }
  return false
}
