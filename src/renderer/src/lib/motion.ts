export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

export const DURATION = {
  press: 0.12,
  fast: 0.16,
  reveal: 0.18,
  ui: 0.2,
  paletteBackdrop: 0.22,
  permissionIn: 0.22,
  base: 0.24,
  modalBackdrop: 0.25,
  view: 0.28,
  toast: 0.3,
  boot: 0.3,
  palette: 0.32,
  focusBackdrop: 0.35,
  modal: 0.38,
  focus: 0.5
} as const

export type MotionDirection = -1 | 0 | 1

export function directionFromIndex(previous: number, next: number): MotionDirection {
  if (next < previous) return -1
  if (next > previous) return 1
  return 0
}

export function directionX(direction: MotionDirection, distance = 36): number {
  return direction * distance
}

export function directionContentVariants(
  direction: MotionDirection,
  distance = 36
): {
  initial: { opacity: number; x: number }
  animate: { opacity: number; x: number }
  exit: { opacity: number; x: number }
} {
  const x = directionX(direction, distance)
  return {
    initial: { opacity: 0, x },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: x === 0 ? 0 : -x }
  }
}

export function motionDisabled(): boolean {
  if (typeof window === 'undefined') return false
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true
  return typeof document !== 'undefined' && document.querySelector('.w1.motion-off') !== null
}
