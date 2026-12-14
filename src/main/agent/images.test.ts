import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  imageDataUrl,
  imagePath,
  pruneOrphanImages,
  readImageBase64,
  removeImage,
  saveImage
} from './images'

const dirs: string[] = []
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function dir(): string {
  const path = mkdtempSync(join(tmpdir(), 'wsfo-images-'))
  dirs.push(path)
  return path
}

afterEach(() => {
  for (const path of dirs.splice(0)) rmSync(path, { recursive: true, force: true })
})

describe('图片存储', () => {
  it('保存并读回图片', () => {
    const root = dir()
    const image = saveImage(root, { mime: 'image/png', data: PNG, name: '截图 1.png' })
    expect(image).toMatchObject({ name: '截图-1.png', mime: 'image/png', size: 70 })
    expect(existsSync(imagePath(root, image))).toBe(true)
    expect(readImageBase64(root, image)).toBe(PNG)
    expect(imageDataUrl(root, image).startsWith('data:image/png;base64,')).toBe(true)
    expect(imagePath(root, image)).not.toContain('..')
  })

  it('拒绝不支持的格式、伪造 id 与非法 base64', () => {
    const root = dir()
    expect(() => saveImage(root, { mime: 'image/svg+xml', data: PNG })).toThrow(TypeError)
    expect(() => saveImage(root, { mime: 'image/png', data: 'not base64!!' })).toThrow(TypeError)
    expect(() =>
      readImageBase64(root, { id: '../../etc/passwd', name: 'x', mime: 'image/png', size: 1 })
    ).toThrow(TypeError)
  })

  it('超限图片直接拒绝，不先解码或整读', () => {
    const root = dir()
    const oversized = 'A'.repeat(Math.ceil(((10 * 1024 * 1024 + 1024) * 4) / 3))
    expect(() => saveImage(root, { mime: 'image/png', data: oversized })).toThrow(/超过 10 MB/)

    const image = saveImage(root, { mime: 'image/png', data: PNG })
    writeFileSync(join(root, `${image.id}.png`), Buffer.alloc(10 * 1024 * 1024 + 1024))
    expect(() => readImageBase64(root, image)).toThrow(/超过 10 MB/)
  })

  it('删除图片文件，非法引用返回 false', () => {
    const root = dir()
    const image = saveImage(root, { mime: 'image/png', data: PNG })
    expect(removeImage(root, image)).toBe(true)
    expect(existsSync(join(root, `${image.id}.png`))).toBe(false)
    expect(removeImage(root, image)).toBe(false)
    expect(removeImage(root, { ...image, id: '../../etc/passwd' })).toBe(false)
  })

  it('文件存在但找不到图片时报错', () => {
    const root = dir()
    expect(() =>
      readImageBase64(root, {
        id: 'img-00000000-0000-0000-0000-000000000000',
        name: 'x.png',
        mime: 'image/png',
        size: 10
      })
    ).toThrow()
  })

  it('清理没有任何消息引用的孤儿图片，保留无关文件', () => {
    const root = dir()
    const kept = saveImage(root, { mime: 'image/png', data: PNG })
    const orphan = saveImage(root, { mime: 'image/png', data: PNG })
    writeFileSync(join(root, 'notes.txt'), 'not an image')

    expect(pruneOrphanImages(root, [kept])).toBe(1)
    expect(existsSync(join(root, `${kept.id}.png`))).toBe(true)
    expect(existsSync(join(root, `${orphan.id}.png`))).toBe(false)
    expect(existsSync(join(root, 'notes.txt'))).toBe(true)
  })
})
