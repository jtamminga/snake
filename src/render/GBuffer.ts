import type { Rgb } from './palette.js'
import type { Sprite } from './Sprite.js'


/**
 * Heights are stored in a byte, this many steps per art pixel (max height is ~32)
 */
export const HEIGHT_STEPS = 8

// ordered dithering, used instead of transparency
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)


/**
 * Low resolution buffer that holds what each pixel is made of (color, normal, height...)
 * and not what it ends up looking like, that's up to the lighting.
 */
export class GBuffer {

  public readonly width: number
  public readonly height: number

  /** rgb + emissive */
  public readonly color: Uint8ClampedArray<ArrayBuffer>
  /** normal x, normal y, height, gloss */
  public readonly surface: Uint8ClampedArray<ArrayBuffer>
  /** used to figure out which pixel is on top */
  public readonly depth: Float32Array

  public constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.color = new Uint8ClampedArray(width * height * 4)
    this.surface = new Uint8ClampedArray(width * height * 4)
    this.depth = new Float32Array(width * height)
  }

  public copyFrom(buffer: GBuffer): void {
    this.color.set(buffer.color)
    this.surface.set(buffer.surface)
    this.depth.set(buffer.depth)
  }

  /**
   * Check if something at the given height would be visible
   */
  public visible(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height
      && z > this.depth[y * this.width + x]!
  }

  /**
   * Set a pixel, does nothing if there is already something above it.
   * Coordinates need to be integers.
   */
  public plot(
    x: number, y: number, z: number,
    r: number, g: number, b: number,
    nx: number, ny: number,
    emissive: number, gloss: number,
    solid = true
  ): void {
    if (!this.visible(x, y, z)) {
      return
    }
    const index = y * this.width + x
    const i = index * 4
    this.depth[index] = z
    this.color[i] = r
    this.color[i + 1] = g
    this.color[i + 2] = b
    this.color[i + 3] = emissive * 255
    this.surface[i] = nx * 127 + 128
    this.surface[i + 1] = ny * 127 + 128
    this.surface[i + 3] = gloss * 255

    // things like smoke shouldn't cast shadows
    if (solid) {
      this.surface[i + 2] = z * HEIGHT_STEPS
    }
  }

  public stamp(sprite: Sprite, cx: number, cy: number, options: StampOptions = {}): void {
    const { scale = 1, stretchX = 1, lift = 0, glow = 0, alpha = 1, tint, tintAmount = 0 } = options
    const scaleX = scale * stretchX
    if (scale <= 0.02 || scaleX <= 0.02 || alpha <= 0) {
      return
    }

    const half = sprite.size / 2
    const x0 = Math.floor(cx - half * scaleX)
    const x1 = Math.ceil(cx + half * scaleX)
    const y0 = Math.floor(cy - half * scale)
    const y1 = Math.ceil(cy + half * scale)

    for (let y = y0; y < y1; y++) {
      const sy = Math.floor((y + 0.5 - cy) / scale + half)
      if (sy < 0 || sy >= sprite.size) {
        continue
      }
      for (let x = x0; x < x1; x++) {
        const sx = Math.floor((x + 0.5 - cx) / scaleX + half)
        if (sx < 0 || sx >= sprite.size) {
          continue
        }
        const s = sy * sprite.size + sx
        const height = sprite.height[s]!
        if (height <= 0 || (alpha < 1 && dithered(x, y, alpha))) {
          continue
        }
        let r = sprite.color[s * 3]!
        let g = sprite.color[s * 3 + 1]!
        let b = sprite.color[s * 3 + 2]!
        if (tint) {
          r += (tint[0] - r) * tintAmount
          g += (tint[1] - g) * tintAmount
          b += (tint[2] - b) * tintAmount
        }
        this.plot(
          x, y, height * scale + lift,
          r, g, b,
          sprite.normal[s * 2]!, sprite.normal[s * 2 + 1]!,
          sprite.emissive[s]! + glow, sprite.gloss[s]!
        )
      }
    }
  }

}


/**
 * Whether or not to skip the pixel to fake transparency
 */
export function dithered(x: number, y: number, alpha: number): boolean {
  return BAYER[(y & 3) * 4 + (x & 3)]! > alpha
}


export type StampOptions = {
  scale?: number
  /** extra horizontal scale */
  stretchX?: number
  /** raise or lower the sprite, anything that ends up below the ground is hidden */
  lift?: number
  /** extra emissive */
  glow?: number
  alpha?: number
  tint?: Rgb
  tintAmount?: number
}
