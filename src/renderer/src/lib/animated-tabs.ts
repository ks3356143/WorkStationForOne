export function nextTabIndex(
  current: number,
  count: number,
  key: string,
  disabled: boolean[]
): number {
  if (count <= 0) return 0
  if (key === 'Home') {
    const first = disabled.findIndex((item) => !item)
    return first === -1 ? current : first
  }
  if (key === 'End') {
    for (let index = count - 1; index >= 0; index -= 1) {
      if (!disabled[index]) return index
    }
    return current
  }
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  if (step === 0) return current
  for (let offset = 1; offset <= count; offset += 1) {
    const index = (current + step * offset + count * count) % count
    if (!disabled[index]) return index
  }
  return current
}
