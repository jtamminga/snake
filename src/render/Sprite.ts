import type { Rgb } from './palette.js'


/**
 * A small height map with color. Normals are derived from the heights,
 * which is what allows lights to shade the sprite.
 */
export type Sprite = {
  readonly size: number
  readonly maxHeight: number
  /** height of each pixel, zero means there is nothing there */
  readonly height: Float32Array
  readonly color: Float32Array
  readonly normal: Float32Array
  readonly emissive: Float32Array
  readonly gloss: Float32Array
}


export type Texel = {
  height: number
  color: Rgb
  /** how much light the pixel gives off itself (0 to 1) */
  emissive?: number
  /** how shiny the pixel is (0 to 1) */
  gloss?: number
}


/**
 * @param size width and height in art pixels
 * @param texelAt gets called for each pixel, coordinates are relative to the center
 */
export function createSprite(size: number, texelAt: (x: number, y: number) => Texel | undefined): Sprite {
  const count = size * size
  const height = new Float32Array(count)
  const color = new Float32Array(count * 3)
  const normal = new Float32Array(count * 2)
  const emissive = new Float32Array(count)
  const gloss = new Float32Array(count)
  let maxHeight = 0

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const texel = texelAt(x + 0.5 - size / 2, y + 0.5 - size / 2)
      if (!texel || texel.height <= 0) {
        continue
      }
      const i = y * size + x
      height[i] = texel.height
      color.set(texel.color, i * 3)
      emissive[i] = texel.emissive ?? 0
      gloss[i] = texel.gloss ?? 0
      maxHeight = Math.max(maxHeight, texel.height)
    }
  }

  const heightAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= size || y >= size ? 0 : height[y * size + x]!
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [nx, ny] = slopeToNormal(
        (heightAt(x - 1, y) - heightAt(x + 1, y)) / 2,
        (heightAt(x, y - 1) - heightAt(x, y + 1)) / 2
      )
      normal[(y * size + x) * 2] = nx
      normal[(y * size + x) * 2 + 1] = ny
    }
  }

  return { size, maxHeight, height, color, normal, emissive, gloss }
}


export function slopeToNormal(dx: number, dy: number): [number, number] {
  const length = Math.sqrt(dx * dx + dy * dy + 1)
  return [dx / length, dy / length]
}
