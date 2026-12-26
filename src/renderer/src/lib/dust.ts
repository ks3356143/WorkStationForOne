export interface DustParticle {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  a: number
}

const MAX_PARTICLES = 120
const DEFAULT_DUST_RGB = [180, 200, 255] as const

/** 把 `--dust-rgb`（空格或逗号分隔的 RGB 三值）转成 canvas 可用的 fillStyle；非法输入回退默认色。 */
export function dustFillStyle(rgbTriplet: string, alpha: number): string {
  const parts = rgbTriplet
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number)
  const valid = parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)
  const [r, g, b] = valid ? parts : DEFAULT_DUST_RGB
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 生成浮尘粒子（慢漂、低透明度）；数量夹住上限，random 可注入便于测试。 */
export function seedParticles(
  count: number,
  width: number,
  height: number,
  random: () => number = Math.random
): DustParticle[] {
  const n = Math.min(MAX_PARTICLES, Math.max(0, Math.trunc(count)))
  const particles: DustParticle[] = []
  for (let i = 0; i < n; i++) {
    particles.push({
      x: random() * width,
      y: random() * height,
      vx: (random() - 0.5) * 0.15,
      vy: (random() - 0.5) * 0.15 - 0.03,
      r: random() * 1.5 + 0.5,
      a: random() * 0.3 + 0.1
    })
  }
  return particles
}
