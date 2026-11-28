export const MAX_TOASTS = 3

export interface ToastEntry {
  id: number
  text: string
  duration: number
  action?: { label: string; run: () => void }
}

export function pushToast(items: ToastEntry[], entry: ToastEntry): ToastEntry[] {
  return [entry, ...items].slice(0, MAX_TOASTS)
}

export function removeToast(items: ToastEntry[], id: number): ToastEntry[] {
  return items.filter((item) => item.id !== id)
}
