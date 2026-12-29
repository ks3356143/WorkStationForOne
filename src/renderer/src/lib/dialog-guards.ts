/** 单次提交锁：防双击或退出动画期间重复触发副作用（如批量建任务）。 */
export function createOnceGuard() {
  let used = false
  return {
    tryRun(fn: () => void): boolean {
      if (used) return false
      used = true
      fn()
      return true
    },
    isUsed(): boolean {
      return used
    }
  }
}

/** 弹窗卸载（含退出动画结束）时是否归还焦点：仅当焦点仍在弹窗内、在 body 或已丢失时归还。 */
export function shouldRestoreDialogFocus(
  activeElement: Element | null,
  root: Element | null,
  body: Element | null
): boolean {
  if (!activeElement || activeElement === body) return true
  return Boolean(root?.contains(activeElement))
}
