export function hasReplacementNoteDetail(
  previous: Element | null,
  root: ParentNode = document
): boolean {
  if (!previous) return false
  return Array.from(root.querySelectorAll('.w1-notedetail')).some((node) => node !== previous)
}
