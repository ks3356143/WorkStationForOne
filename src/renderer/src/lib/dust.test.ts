import { describe, expect, it } from 'vitest'
import { dustFillStyle, seedParticles } from './dust'

describe('seedParticles', () => {
  it('生成指定数量粒子', () => {
    expect(seedParticles(50, 800, 600)).toHaveLength(50)
  })
  it('坐标在画布范围内、半径与透明度为正', () => {
    const particles = seedParticles(200, 800, 600)
    for (const p of particles) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(800)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(600)
      expect(p.r).toBeGreaterThan(0)
      expect(p.a).toBeGreaterThan(0)
      expect(p.a).toBeLessThanOrEqual(0.4)
    }
  })
  it('注入 random 可复现', () => {
    const a = seedParticles(5, 100, 100, () => 0.5)
    const b = seedParticles(5, 100, 100, () => 0.5)
    expect(a).toEqual(b)
  })
  it('数量夹住上限', () => {
    expect(seedParticles(9999, 100, 100).length).toBeLessThanOrEqual(120)
  })
})

describe('dustFillStyle', () => {
  it('解析 CSS 空格分隔 RGB 令牌并保留 alpha', () => {
    expect(dustFillStyle('180 200 255', 0.25)).toBe('rgba(180, 200, 255, 0.25)')
    expect(dustFillStyle('  10   20  30  ', 0.1)).toBe('rgba(10, 20, 30, 0.1)')
  })
  it('兼容逗号分隔与斜杠透明度后缀前的 RGB 值', () => {
    expect(dustFillStyle('180, 200, 255', 0.3)).toBe('rgba(180, 200, 255, 0.3)')
  })
  it('空值或非法值回退默认浮尘色', () => {
    for (const bad of ['', '   ', 'abc', '1 2', '1 2 3 4', '300 0 0', '0 -1 0']) {
      expect(dustFillStyle(bad, 0.2)).toBe('rgba(180, 200, 255, 0.2)')
    }
  })
})
